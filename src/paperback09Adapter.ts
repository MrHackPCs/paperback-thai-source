/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Runtime adapter that wraps a Paperback 0.8 Source class so it runs natively
 * on Paperback 0.9 (@paperback/types 1.0.0-alpha.95) without duplicating source code.
 */

interface PB09Cookie {
    name: string
    value: string
    domain: string
    path?: string
    created?: Date
    expires?: Date
}

interface PB09Request {
    url: string
    method: string
    headers?: Record<string, string>
    body?: ArrayBuffer | object | string
    cookies?: Record<string, string>
}

interface PB09Response {
    readonly url: string
    readonly headers: Record<string, string>
    readonly status: number
    readonly mimeType?: string
    readonly cookies: PB09Cookie[]
}

interface PB09Application {
    registerInterceptor(id: string, reqSelector: any, resSelector: any): void
    unregisterInterceptor(id: string): void
    getDefaultUserAgent?: () => Promise<string>
    scheduleRequest(request: PB09Request): Promise<[PB09Response, ArrayBuffer]>
    arrayBufferToUTF8String(buffer: ArrayBuffer): string
    getState(key: string): any
    setState(value: any, key: string): void
    sleep(seconds: number): Promise<void>
    Selector(obj: object, symbol: string): any
}

declare const Application: PB09Application

const COOKIE_STATE_KEY = 'cookie_store_cookies'

async function getDefaultUserAgentSafe(): Promise<string | undefined> {
    try {
        if (typeof Application?.getDefaultUserAgent === 'function') {
            const ua = await Application.getDefaultUserAgent()
            if (ua) return ua
        }
    } catch {
        // Ignore if unavailable in older runtimes or test sandboxes
    }
    return undefined
}

function isCloudflareError(err: unknown): err is CloudflareError {
    return Boolean(
        err &&
            typeof err === 'object' &&
            (err as any).type === 'cloudflareError' &&
            (err as any).resolutionRequest
    )
}

export class CloudflareError extends Error {
    readonly type = 'cloudflareError'
    readonly resolutionRequest: PB09Request

    constructor(resolutionRequest: PB09Request, message = 'Cloudflare bypass is required') {
        super(message)
        this.resolutionRequest = resolutionRequest
    }
}

function parseUrlParts(url: string): { hostname: string; pathname: string } | null {
    const match = url.match(/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\/([^/?#]+)([^?#]*)/)
    if (!match) return null
    const hostPort = match[1].includes('@') ? match[1].split('@').pop() || '' : match[1]
    const hostname = hostPort.replace(/:\d+$/, '').toLowerCase()
    const pathname = match[2] ? (match[2].startsWith('/') ? match[2] : `/${match[2]}`) : '/'
    return hostname ? { hostname, pathname } : null
}

function convert08RequestTo09(request: any, stripUserAgent = false): PB09Request {
    let url = String(request?.url ?? '')
    if (request?.param) {
        url += String(request.param)
    }

    const headers: Record<string, string> = {}
    if (request?.headers && typeof request.headers === 'object') {
        for (const [k, v] of Object.entries(request.headers)) {
            if (stripUserAgent && k.toLowerCase() === 'user-agent') continue
            if (v !== undefined && v !== null) headers[k] = String(v)
        }
    }

    const cookies: Record<string, string> = {}
    if (Array.isArray(request?.cookies)) {
        for (const c of request.cookies) {
            if (c?.name) cookies[c.name] = String(c.value ?? '')
        }
    } else if (request?.cookies && typeof request.cookies === 'object') {
        for (const [k, v] of Object.entries(request.cookies)) {
            cookies[k] = String(v ?? '')
        }
    }

    const out: PB09Request = {
        url,
        method: request?.method || 'GET'
    }
    if (Object.keys(headers).length > 0) out.headers = headers
    if (request?.data !== undefined) out.body = request.data
    if (Object.keys(cookies).length > 0) out.cookies = cookies
    return out
}

class PB09CookieStore {
    private store: Record<string, PB09Cookie> = {}

    register(): void {
        this.load()
        Application.registerInterceptor(
            'cookie_store',
            Application.Selector(this, 'interceptRequest'),
            Application.Selector(this, 'interceptResponse')
        )
    }

    setCookie(cookie: PB09Cookie): void {
        const key = this.cookieKey(cookie)
        if (this.isExpired(cookie)) {
            delete this.store[key]
        } else {
            this.store[key] = cookie
        }
        this.save()
    }

    async interceptRequest(request: PB09Request): Promise<PB09Request> {
        const matched = this.cookiesForUrl(request.url)
        if (matched.length > 0) {
            const merged: Record<string, string> = {}
            for (const c of matched) merged[c.name] = c.value
            request.cookies = { ...merged, ...(request.cookies ?? {}) }
        }
        return request
    }

    async interceptResponse(_request: PB09Request, response: PB09Response, data: ArrayBuffer): Promise<ArrayBuffer> {
        if (Array.isArray(response.cookies) && response.cookies.length > 0) {
            for (const c of response.cookies) {
                const key = this.cookieKey(c)
                if (this.isExpired(c)) {
                    delete this.store[key]
                } else {
                    this.store[key] = c
                }
            }
            this.save()
        }
        return data
    }

    hasCfCookieForUrl(url: string): boolean {
        return this.cookiesForUrl(url).some((c) => this.isCfCookieName(c.name))
    }

    clearCfCookiesForHost(hostname: string): void {
        const target = this.cleanDomain(hostname)
        let dirty = false
        for (const [key, c] of Object.entries(this.store)) {
            if (!this.isCfCookieName(c.name)) continue
            const cDomain = this.cleanDomain(c.domain)
            if (cDomain === target || target.endsWith(`.${cDomain}`)) {
                delete this.store[key]
                dirty = true
            }
        }
        if (dirty) this.save()
    }

    private cookiesForUrl(url: string): PB09Cookie[] {
        const parsed = parseUrlParts(url)
        if (!parsed) return []

        const hostParts = parsed.hostname.split('.')
        const matched: Record<string, { cookie: PB09Cookie; pathLen: number }> = {}
        let dirty = false

        for (const [key, raw] of Object.entries(this.store)) {
            const cookie: PB09Cookie = {
                ...raw,
                expires: raw.expires ? new Date(raw.expires) : undefined
            }
            if (this.isExpired(cookie)) {
                delete this.store[key]
                dirty = true
                continue
            }

            const domainParts = this.cleanDomain(cookie.domain).split('.').filter(Boolean)
            if (domainParts.length === 0 || hostParts.length < domainParts.length) continue

            let domainOk = true
            for (let i = 0; i < domainParts.length; i++) {
                if (domainParts[domainParts.length - 1 - i] !== hostParts[hostParts.length - 1 - i]) {
                    domainOk = false
                    break
                }
            }
            if (!domainOk) continue

            const cPath = this.cleanPath(cookie.path)
            const pathOk =
                parsed.pathname === cPath ||
                (parsed.pathname.startsWith(cPath) &&
                    (cPath.endsWith('/') || parsed.pathname[cPath.length] === '/'))
            if (!pathOk) continue

            const prev = matched[cookie.name]
            if (!prev || cPath.length > prev.pathLen) {
                matched[cookie.name] = { cookie, pathLen: cPath.length }
            }
        }

        if (dirty) this.save()
        return Object.values(matched).map((x) => x.cookie)
    }

    private cookieKey(c: PB09Cookie): string {
        return `${c.name}-${this.cleanDomain(c.domain)}-${this.cleanPath(c.path)}`
    }

    private cleanDomain(domain: string): string {
        return String(domain || '').replace(/^\.?(www\.)?/i, '').toLowerCase()
    }

    private isCfCookieName(name: string): boolean {
        const lower = String(name || '').toLowerCase()
        return lower.startsWith('cf') || lower.startsWith('_cf') || lower.startsWith('__cf')
    }

    private cleanPath(p?: string): string {
        if (!p) return '/'
        return p.startsWith('/') ? p : `/${p}`
    }

    private isExpired(c: PB09Cookie): boolean {
        if (!c.expires) return false
        const t = c.expires instanceof Date ? c.expires.getTime() : new Date(c.expires).getTime()
        return !isNaN(t) && t <= Date.now()
    }

    private load(): void {
        try {
            const saved = Application.getState(COOKIE_STATE_KEY)
            if (!Array.isArray(saved)) return
            for (const c of saved) {
                if (c?.name && !this.isExpired(c)) {
                    this.store[this.cookieKey(c)] = c
                }
            }
        } catch {
            // Ignore state load failures in restricted environments
        }
    }

    private save(): void {
        try {
            const persistable = Object.values(this.store).filter(
                (c) => (c.expires || this.isCfCookieName(c.name)) && !this.isExpired(c)
            )
            Application.setState(persistable, COOKIE_STATE_KEY)
        } catch {
            // Ignore state save failures
        }
    }
}

class PB09CloudflareInterceptor {
    private getBypassRequest: () => Promise<PB09Request>
    private getDefaultReferer: () => string
    private onCloudflareError?: (err: CloudflareError) => void

    constructor(
        getBypassRequest: () => Promise<PB09Request>,
        getDefaultReferer: () => string,
        onCloudflareError?: (err: CloudflareError) => void
    ) {
        this.getBypassRequest = getBypassRequest
        this.getDefaultReferer = getDefaultReferer
        this.onCloudflareError = onCloudflareError
    }

    register(): void {
        Application.registerInterceptor(
            'cloudflare_interceptor',
            Application.Selector(this, 'interceptRequest'),
            Application.Selector(this, 'interceptResponse')
        )
    }

    async interceptRequest(request: PB09Request): Promise<PB09Request> {
        const ua = await getDefaultUserAgentSafe()
        const headers: Record<string, string> = { ...(request.headers ?? {}) }

        if (ua) {
            for (const k of Object.keys(headers)) {
                if (k.toLowerCase() === 'user-agent') {
                    delete headers[k]
                }
            }
            headers['user-agent'] = ua
        }

        const hasReferer = Object.keys(headers).some((k) => k.toLowerCase() === 'referer')
        if (!hasReferer) {
            const referer = this.getDefaultReferer()
            if (referer) {
                headers['referer'] = referer
            }
        }

        if (Object.keys(headers).length > 0) {
            request.headers = headers
        }
        return request
    }

    async interceptResponse(request: PB09Request, response: PB09Response, data: ArrayBuffer): Promise<ArrayBuffer> {
        const headers = response.headers || {}
        let cfMitigated = ''
        let contentType = ''
        for (const [k, v] of Object.entries(headers)) {
            const lk = k.toLowerCase()
            if (lk === 'cf-mitigated') cfMitigated = String(v).toLowerCase()
            if (lk === 'content-type') contentType = String(v).toLowerCase()
        }

        let isChallenge = cfMitigated === 'challenge'
        if (
            !isChallenge &&
            (response.status === 403 || response.status === 503 || response.status === 429) &&
            !contentType.startsWith('image/')
        ) {
            const snippet = Application.arrayBufferToUTF8String(data).slice(0, 4096)
            isChallenge =
                snippet.includes('Just a moment') ||
                snippet.includes('cf-browser-verification') ||
                snippet.includes('challenge-platform') ||
                snippet.includes('_cf_chl_opt') ||
                snippet.includes('Attention Required! | Cloudflare') ||
                snippet.includes('Enable JavaScript and cookies to continue')
        }

        if (isChallenge) {
            const bypassReq = await this.getBypassRequest()
            const ua = await getDefaultUserAgentSafe()
            const method = String(request?.method || 'GET').toUpperCase()
            const useRequestUrl =
                method === 'GET' &&
                Boolean(request?.url) &&
                !String(request.url).includes('/api/') &&
                !String(request.url).includes('/ajax/')

            const resolutionHeaders: Record<string, string> = { ...(bypassReq.headers ?? {}) }
            if (ua) {
                for (const k of Object.keys(resolutionHeaders)) {
                    if (k.toLowerCase() === 'user-agent') {
                        delete resolutionHeaders[k]
                    }
                }
                resolutionHeaders['user-agent'] = ua
            }

            const resolutionRequest: PB09Request = {
                url: useRequestUrl ? request.url : bypassReq.url,
                method: 'GET',
                ...(Object.keys(resolutionHeaders).length > 0 ? { headers: resolutionHeaders } : {})
            }

            const cfError = new CloudflareError(resolutionRequest)
            this.onCloudflareError?.(cfError)
            throw cfError
        }
        return data
    }
}

function installAppShim(): void {
    const g = globalThis as any
    if (g.App) return

    const appCompat: Record<string, any> = {
        createRequestManager(info: any = {}) {
            return {
                requestsPerSecond: info.requestsPerSecond ?? 4,
                requestTimeout: info.requestTimeout ?? 20000,
                async schedule(request: any) {
                    const req09 = convert08RequestTo09(request)
                    const [response, buffer] = await Application.scheduleRequest(req09)
                    return {
                        request,
                        headers: response.headers || {},
                        status: response.status,
                        data: Application.arrayBufferToUTF8String(buffer),
                        get rawData() {
                            return new Uint8Array(buffer)
                        }
                    }
                }
            }
        }
    }

    g.App = new Proxy(appCompat, {
        get(target, prop) {
            if (prop in target) return target[prop as string]
            if (typeof prop === 'string' && prop.startsWith('create')) {
                return (props: any) => props
            }
            return undefined
        },
        set(target, prop, value) {
            target[prop as string] = value
            return true
        }
    })
}

// Install 0.8 App shim before importing any 0.8 source module (no Application.* calls here)
installAppShim()

function extractText(value: any): string {
    if (typeof value === 'string') return value
    if (value && typeof value.text === 'string') return value.text
    return ''
}

function mapContentRating(rating: any): 'SAFE' | 'MATURE' | 'ADULT' {
    const upper = String(rating || '').toUpperCase()
    if (upper === 'ADULT') return 'ADULT'
    if (upper === 'MATURE') return 'MATURE'
    return 'SAFE'
}

function mapSectionType(type: any): number {
    if (type === 'featured') return 0 // DiscoverSectionType.featured
    if (type === 'singleRowLarge') return 2 // DiscoverSectionType.prominentCarousel
    return 1 // DiscoverSectionType.simpleCarousel
}

function normalizeLangCode(code: any): string {
    const s = String(code || '').trim()
    if (!s || s === '🇹🇭' || s.toLowerCase() === 'thai') return 'th'
    return s
}

function normalizeRating(rating: any): number | undefined {
    if (typeof rating !== 'number' || isNaN(rating) || rating < 0) return undefined
    if (rating <= 1) return rating
    if (rating <= 5) return Math.min(1, rating / 5)
    return Math.min(1, rating / 10)
}

function mapTileToDiscoverItem(tile: any, sectionType: number, contentRating: 'SAFE' | 'MATURE' | 'ADULT'): any | null {
    const mangaId = String(tile?.mangaId ?? tile?.id ?? '').trim()
    const title = extractText(tile?.title).trim()
    if (!mangaId || !title) return null

    const imageUrl = String(tile?.image ?? '')
    const subtitle = extractText(tile?.subtitleText ?? tile?.subtitle).trim() || undefined

    if (sectionType === 0) {
        return {
            type: 'featuredCarouselItem',
            mangaId,
            imageUrl,
            title,
            supertitle: subtitle,
            contentRating
        }
    }
    if (sectionType === 2) {
        return {
            type: 'prominentCarouselItem',
            mangaId,
            imageUrl,
            title,
            subtitle,
            contentRating
        }
    }
    return {
        type: 'simpleCarouselItem',
        mangaId,
        imageUrl,
        title,
        subtitle,
        contentRating
    }
}

function mapTileToSearchItem(tile: any, contentRating: 'SAFE' | 'MATURE' | 'ADULT'): any | null {
    const mangaId = String(tile?.mangaId ?? tile?.id ?? '').trim()
    const title = extractText(tile?.title).trim()
    if (!mangaId || !title) return null

    const imageUrl = String(tile?.image ?? '')
    const subtitle = extractText(tile?.subtitleText ?? tile?.subtitle).trim() || undefined

    return {
        mangaId,
        imageUrl,
        title,
        subtitle,
        contentRating
    }
}

export class Paperback09Adapter {
    private SourceCtor: new (cheerio?: any) => any
    private sourceInfo: any
    private legacySource: any = null
    private cookieStore = new PB09CookieStore()
    private cloudflareInterceptor: PB09CloudflareInterceptor | null = null
    private pendingCloudflareError: CloudflareError | null = null
    private verifiedImageHosts = new Set<string>()
    private sectionItemsCache = new Map<string, any[]>()
    private sectionContainsMore = new Map<string, boolean>()

    constructor(SourceCtor: new (cheerio?: any) => any, sourceInfo: any) {
        this.SourceCtor = SourceCtor
        this.sourceInfo = sourceInfo
    }

    private ensureLegacy(): any {
        if (!this.legacySource) {
            installAppShim()
            this.legacySource = new this.SourceCtor(undefined)
        }
        return this.legacySource
    }

    private consumePendingCloudflareError(): CloudflareError | null {
        const err = this.pendingCloudflareError
        this.pendingCloudflareError = null
        return err
    }

    private getDefaultReferer(): string {
        const base = String(this.sourceInfo?.websiteBaseURL || '').trim()
        if (!base) return ''
        return base.endsWith('/') ? base : `${base}/`
    }

    async initialise(): Promise<void> {
        const legacy = this.ensureLegacy()
        this.cookieStore.register()

        this.cloudflareInterceptor = new PB09CloudflareInterceptor(
            async () => {
                if (typeof legacy.getCloudflareBypassRequestAsync === 'function') {
                    const req = await legacy.getCloudflareBypassRequestAsync()
                    return convert08RequestTo09(req, true)
                }
                if (typeof legacy.getCloudflareBypassRequest === 'function') {
                    const req = legacy.getCloudflareBypassRequest()
                    return convert08RequestTo09(req, true)
                }
                return {
                    url: this.sourceInfo?.websiteBaseURL || '',
                    method: 'GET'
                }
            },
            () => this.getDefaultReferer(),
            (err) => {
                this.pendingCloudflareError = err
                const parts = parseUrlParts(err.resolutionRequest?.url || '')
                if (parts?.hostname) {
                    this.verifiedImageHosts.delete(parts.hostname)
                    this.cookieStore.clearCfCookiesForHost(parts.hostname)
                }
            }
        )
        this.cloudflareInterceptor.register()
    }

    getMangaShareUrl(mangaId: string): string {
        const legacy = this.ensureLegacy()
        if (typeof legacy.getMangaShareUrl === 'function') {
            return legacy.getMangaShareUrl(mangaId)
        }
        return `${this.sourceInfo?.websiteBaseURL || ''}/manga/${mangaId}`
    }

    async getDiscoverSections(): Promise<any[]> {
        const legacy = this.ensureLegacy()
        const order: string[] = []
        const byId = new Map<string, any>()
        this.pendingCloudflareError = null

        await legacy.getHomePageSections?.((section: any) => {
            if (!section?.id) return
            if (!byId.has(section.id)) {
                order.push(section.id)
            }
            byId.set(section.id, section)
            this.sectionContainsMore.set(section.id, section.containsMoreItems !== false)
            if (Array.isArray(section.items) && section.items.length > 0) {
                this.sectionItemsCache.set(section.id, section.items)
            }
        })

        // If any items loaded, clear stale CF error; otherwise retain it so getDiscoverSectionItems
        // immediately propagates CloudflareError to trigger Paperback 0.9's verification banner.
        if (this.sectionItemsCache.size > 0) {
            this.pendingCloudflareError = null
        }

        return order.map((id) => {
            const sec = byId.get(id)
            return {
                id: sec.id,
                title: sec.title,
                type: mapSectionType(sec.type)
            }
        })
    }

    async getDiscoverSectionItems(section: any, metadata?: any): Promise<{ items: any[]; metadata?: any }> {
        const legacy = this.ensureLegacy()
        const contentRating = mapContentRating(this.sourceInfo?.contentRating)
        const sectionType = typeof section?.type === 'number' ? section.type : 1
        const containsMore = this.sectionContainsMore.get(section.id)

        if (!metadata) {
            let cached = this.sectionItemsCache.get(section.id)
            if (cached && cached.length > 0) {
                const items = cached
                    .map((t) => mapTileToDiscoverItem(t, sectionType, contentRating))
                    .filter(Boolean)
                // Clear cache after serving page 1 so pull-to-refresh fetches fresh data
                this.sectionItemsCache.delete(section.id)
                return {
                    items,
                    metadata: containsMore === false ? undefined : { page: 2 }
                }
            }

            // Propagate CloudflareError swallowed by legacy getHomePageSections try/catch blocks
            const pendingCf = this.consumePendingCloudflareError()
            if (pendingCf) {
                throw pendingCf
            }

            if (containsMore === false) {
                await this.getDiscoverSections()
                cached = this.sectionItemsCache.get(section.id)
                if (cached && cached.length > 0) {
                    const items = cached
                        .map((t) => mapTileToDiscoverItem(t, sectionType, contentRating))
                        .filter(Boolean)
                    this.sectionItemsCache.delete(section.id)
                    return { items, metadata: undefined }
                }
                const retryCf = this.consumePendingCloudflareError()
                if (retryCf) {
                    throw retryCf
                }
            }
        }

        if (containsMore === false) {
            return { items: [], metadata: undefined }
        }

        this.pendingCloudflareError = null
        try {
            const paged = await legacy.getViewMoreItems?.(section.id, metadata)
            const rawResults = Array.isArray(paged?.results) ? paged.results : []
            if (rawResults.length === 0) {
                const swallowedCf = this.consumePendingCloudflareError()
                if (swallowedCf) throw swallowedCf
            } else {
                this.pendingCloudflareError = null
            }
            const items = rawResults
                .map((t: any) => mapTileToDiscoverItem(t, sectionType, contentRating))
                .filter(Boolean)

            return {
                items,
                metadata: paged?.metadata
            }
        } catch (err) {
            const pendingCf = this.consumePendingCloudflareError()
            if (isCloudflareError(err)) throw err
            if (pendingCf) throw pendingCf
            throw err
        }
    }

    async getMangaDetails(mangaId: string): Promise<any> {
        const legacy = this.ensureLegacy()
        this.pendingCloudflareError = null
        let raw: any
        try {
            raw = await legacy.getMangaDetails(mangaId)
        } catch (err) {
            const pendingCf = this.consumePendingCloudflareError()
            if (isCloudflareError(err)) throw err
            if (pendingCf) throw pendingCf
            throw err
        }
        const swallowedCf = this.consumePendingCloudflareError()
        if (swallowedCf && !raw?.mangaInfo?.titles?.length) {
            throw swallowedCf
        }
        const info = raw?.mangaInfo || {}
        const titles: string[] = Array.isArray(info.titles) ? info.titles.filter(Boolean) : []
        const primaryTitle = titles[0] || mangaId
        const secondaryTitles = titles.slice(1)

        const tagGroups = Array.isArray(info.tags)
            ? info.tags
                  .map((group: any) => ({
                      id: String(group?.id ?? 'genres'),
                      title: String(group?.label ?? group?.title ?? 'Genres'),
                      tags: Array.isArray(group?.tags)
                          ? group.tags
                                .map((t: any) => ({
                                    id: String(t?.id ?? ''),
                                    title: String(t?.label ?? t?.title ?? '')
                                }))
                                .filter((t: any) => t.id && t.title)
                          : []
                  }))
                  .filter((g: any) => g.tags.length > 0)
            : undefined

        const shareUrl = this.getMangaShareUrl(mangaId)

        return {
            mangaId: String(raw?.id ?? mangaId),
            mangaInfo: {
                primaryTitle,
                secondaryTitles,
                thumbnailUrl: String(info.image ?? ''),
                synopsis: String(info.desc ?? ''),
                contentRating: mapContentRating(this.sourceInfo?.contentRating),
                status: info.status || undefined,
                author: info.author || undefined,
                artist: info.artist || undefined,
                rating: normalizeRating(info.rating),
                tagGroups: tagGroups && tagGroups.length > 0 ? tagGroups : undefined,
                shareUrl: shareUrl || undefined
            }
        }
    }

    async getChapters(sourceManga: any): Promise<any[]> {
        const legacy = this.ensureLegacy()
        const mangaId = typeof sourceManga === 'string' ? sourceManga : sourceManga?.mangaId
        this.pendingCloudflareError = null
        let rawChapters: any
        try {
            rawChapters = await legacy.getChapters(mangaId)
        } catch (err) {
            const pendingCf = this.consumePendingCloudflareError()
            if (isCloudflareError(err)) throw err
            if (pendingCf) throw pendingCf
            throw err
        }
        if (!Array.isArray(rawChapters) || rawChapters.length === 0) {
            const swallowedCf = this.consumePendingCloudflareError()
            if (swallowedCf) throw swallowedCf
            if (!Array.isArray(rawChapters)) return []
        } else {
            this.pendingCloudflareError = null
        }

        return rawChapters.map((ch: any, idx: number) => {
            const publishDate =
                ch?.time instanceof Date && !isNaN(ch.time.getTime()) ? ch.time : undefined
            const chapNum = typeof ch?.chapNum === 'number' && !isNaN(ch.chapNum) ? ch.chapNum : 0

            return {
                chapterId: String(ch?.id ?? ''),
                sourceManga,
                langCode: normalizeLangCode(ch?.langCode),
                chapNum,
                title: ch?.name || undefined,
                version: ch?.group || undefined,
                volume: typeof ch?.volume === 'number' && !isNaN(ch.volume) ? ch.volume : undefined,
                publishDate,
                sortingIndex: typeof ch?.sortingIndex === 'number' ? ch.sortingIndex : rawChapters.length - idx
            }
        })
    }

    async getChapterDetails(chapter: any): Promise<any> {
        const legacy = this.ensureLegacy()
        const mangaId = chapter?.sourceManga?.mangaId ?? chapter?.mangaId ?? ''
        const chapterId = chapter?.chapterId ?? chapter?.id ?? ''
        this.pendingCloudflareError = null
        let details: any
        try {
            details = await legacy.getChapterDetails(mangaId, chapterId)
        } catch (err) {
            const pendingCf = this.consumePendingCloudflareError()
            if (isCloudflareError(err)) throw err
            if (pendingCf) throw pendingCf
            throw err
        }
        const pages = Array.isArray(details?.pages) ? details.pages : []
        if (pages.length === 0) {
            const swallowedCf = this.consumePendingCloudflareError()
            if (swallowedCf) throw swallowedCf
        } else {
            this.pendingCloudflareError = null
            await this.ensureImageHostReady(pages)
        }

        return {
            id: String(details?.id ?? chapterId),
            mangaId: String(details?.mangaId ?? mangaId),
            pages
        }
    }

    private async ensureImageHostReady(pages: string[]): Promise<void> {
        const firstImage = pages.find((u) => typeof u === 'string' && /^https?:\/\//i.test(u))
        if (!firstImage) return

        const imgParts = parseUrlParts(firstImage)
        if (!imgParts) return

        const siteParts = parseUrlParts(String(this.sourceInfo?.websiteBaseURL || ''))
        const imgRoot = imgParts.hostname.replace(/^www\./i, '')
        const siteRoot = siteParts ? siteParts.hostname.replace(/^www\./i, '') : ''

        // Only probe external image CDN hosts (e.g. imgez.org) that differ from the main source domain.
        // If an external image host is gated by Cloudflare, throwing CloudflareError here lets Paperback 0.9
        // display its native verification banner instead of failing inside Alamofire's image loader.
        if (siteRoot && (imgRoot === siteRoot || imgRoot.endsWith(`.${siteRoot}`))) {
            return
        }

        if (this.verifiedImageHosts.has(imgParts.hostname) || this.cookieStore.hasCfCookieForUrl(firstImage)) {
            return
        }

        this.pendingCloudflareError = null
        try {
            const [res] = await Application.scheduleRequest({
                url: firstImage,
                method: 'GET',
                headers: {
                    range: 'bytes=0-0'
                }
            })
            if (res.status >= 200 && res.status < 400) {
                this.verifiedImageHosts.add(imgParts.hostname)
            }
        } catch (err) {
            const pendingCf = this.consumePendingCloudflareError()
            if (isCloudflareError(err)) throw err
            if (pendingCf) throw pendingCf
            // Ignore non-Cloudflare probe errors so normal image loading can still proceed
        }
    }

    async getSearchResults(query: any, metadata?: any, _sortingOption?: any): Promise<{ items: any[]; metadata?: any }> {
        const legacy = this.ensureLegacy()
        const contentRating = mapContentRating(this.sourceInfo?.contentRating)

        const legacyQuery = {
            title: typeof query?.title === 'string' ? query.title : '',
            includedTags: [],
            excludedTags: [],
            parameters: {}
        }

        this.pendingCloudflareError = null
        let paged: any
        try {
            paged = await legacy.getSearchResults(legacyQuery, metadata)
        } catch (err) {
            const pendingCf = this.consumePendingCloudflareError()
            if (isCloudflareError(err)) throw err
            if (pendingCf) throw pendingCf
            throw err
        }
        const rawResults = Array.isArray(paged?.results) ? paged.results : []
        if (rawResults.length === 0) {
            const swallowedCf = this.consumePendingCloudflareError()
            if (swallowedCf) throw swallowedCf
        } else {
            this.pendingCloudflareError = null
        }
        const items = rawResults
            .map((t: any) => mapTileToSearchItem(t, contentRating))
            .filter(Boolean)

        return {
            items,
            metadata: paged?.metadata
        }
    }

    async cloudflareBypassCompleted(
        _request: PB09Request,
        cookies: PB09Cookie[],
        _localStorage?: Record<string, string>
    ): Promise<void> {
        this.pendingCloudflareError = null
        if (Array.isArray(cookies)) {
            for (const c of cookies) {
                this.cookieStore.setCookie(c)
            }
        }
    }

    async saveCloudflareBypassCookies(cookies: PB09Cookie[]): Promise<void> {
        this.pendingCloudflareError = null
        if (Array.isArray(cookies)) {
            for (const c of cookies) {
                this.cookieStore.setCookie(c)
            }
        }
    }
}

export function createPaperback09Extension(
    SourceCtor: new (cheerio?: any) => any,
    sourceInfo: any
): Paperback09Adapter {
    return new Paperback09Adapter(SourceCtor, sourceInfo)
}
