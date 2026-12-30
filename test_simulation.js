const assert = require('assert')
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const SOURCES = [
    'SnapManga',
    'FlashManga',
    'MangaKimi',
    'NekoPost',
    'ChibiManga',
    'MangaBlackCat',
    'WhyToon',
    'WhyToonCom'
]

function verifyVersioningFiles() {
    console.log('\n📋 Verifying versioning.json & static assets for 0.8 and 0.9...')

    const v8 = JSON.parse(fs.readFileSync(path.join(__dirname, 'public', '0.8', 'versioning.json'), 'utf8'))
    assert.strictEqual(v8.builtWith.types, '0.8.7', '0.8 versioning.json must use 0.8.7 types')
    assert.strictEqual(v8.sources.length, SOURCES.length, '0.8 source count mismatch')
    for (const s of v8.sources) {
        assert.strictEqual(s.contentRating, 'EVERYONE', `0.8 ${s.id} contentRating must be EVERYONE`)
        assert.strictEqual(typeof s.intents, 'number', `0.8 ${s.id} intents must be numeric bitmask`)
        assert.ok(fs.existsSync(path.join(__dirname, 'public', '0.8', s.id, 'source.js')), `0.8 ${s.id}/source.js missing`)
        assert.ok(fs.existsSync(path.join(__dirname, 'public', '0.8', s.id, 'icon.png')), `0.8 ${s.id}/icon.png missing`)
    }

    for (const dir of [path.join(__dirname, 'public', '0.9'), path.join(__dirname, 'public')]) {
        const v9 = JSON.parse(fs.readFileSync(path.join(dir, 'versioning.json'), 'utf8'))
        assert.ok(v9.builtWith.types.startsWith('1.0.0-alpha'), `${dir} versioning.json must target 0.9 types`)
        assert.strictEqual(v9.sources.length, SOURCES.length, `${dir} source count mismatch`)
        for (const s of v9.sources) {
            assert.ok(['SAFE', 'MATURE', 'ADULT'].includes(s.contentRating), `0.9 ${s.id} invalid contentRating: ${s.contentRating}`)
            assert.ok(Array.isArray(s.capabilities) && s.capabilities.includes(1) && s.capabilities.includes(4) && s.capabilities.includes(64), `0.9 ${s.id} invalid capabilities`)
            assert.ok(fs.existsSync(path.join(dir, s.id, 'index.js')), `0.9 ${s.id}/index.js missing`)
            assert.ok(fs.existsSync(path.join(dir, s.id, 'info.json')), `0.9 ${s.id}/info.json missing`)
            assert.ok(fs.existsSync(path.join(dir, s.id, 'static', 'icon.png')), `0.9 ${s.id}/static/icon.png missing`)
        }
    }

    console.log('  ✔ All 0.8 and 0.9 versioning.json, info.json, bundles, and icons verified')
}

async function testSource08(sourceId) {
    const bundlePath = path.join(__dirname, 'public', '0.8', sourceId, 'source.js')
    const bundleCode = fs.readFileSync(bundlePath, 'utf8')

    const sandbox = {
        console,
        setTimeout,
        clearTimeout,
        App: {
            createRequestManager: () => ({
                schedule: async () => ({ data: '<html><body></body></html>', status: 200 })
            }),
            createRequest: (o) => o,
            createSourceManga: (o) => o,
            createMangaInfo: (o) => o,
            createMangaTile: (o) => o,
            createIconText: (o) => o,
            createChapter: (o) => o,
            createChapterDetails: (o) => o,
            createTagSection: (o) => o,
            createTag: (o) => o,
            createHomeSection: (o) => o,
            createPagedResults: (o) => o
        },
        _Sources: {},
        Sources: {}
    }
    sandbox.globalThis = sandbox
    sandbox.window = sandbox

    vm.runInContext(bundleCode, vm.createContext(sandbox))

    const SourceClass = sandbox._Sources?.[sourceId] || sandbox.Sources?.[sourceId] || sandbox[sourceId]
    const SourceInfo = sandbox._Sources?.[`${sourceId}Info`] || sandbox.Sources?.[`${sourceId}Info`] || sandbox[`${sourceId}Info`]
    assert.ok(SourceClass, `[0.8] Source class ${sourceId} missing`)
    assert.ok(SourceInfo, `[0.8] SourceInfo ${sourceId}Info missing`)

    const instance = new SourceClass(sandbox.cheerio)
    for (const method of [
        'getMangaDetails',
        'getChapters',
        'getChapterDetails',
        'getHomePageSections',
        'getViewMoreItems',
        'getSearchResults',
        'getCloudflareBypassRequest',
        'getCloudflareBypassRequestAsync'
    ]) {
        assert.strictEqual(typeof instance[method], 'function', `[0.8] ${sourceId} missing ${method}`)
    }

    const bypassReq = instance.getCloudflareBypassRequest()
    assert.ok(bypassReq && bypassReq.url, `[0.8] ${sourceId} invalid bypass request`)
}

async function testSource09(sourceId) {
    const bundlePath = path.join(__dirname, 'public', '0.9', sourceId, 'index.js')
    const bundleCode = fs.readFileSync(bundlePath, 'utf8')

    const state = new Map()
    const selectors = new Map()
    const interceptors = new Map()
    let nextSelectorId = 1
    let forceCloudflare = false
    let forceNonCf403 = false
    let forceImageCdnChallenge = false
    let mockChapterImageUrl = null

    const MOCK_UA =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
    let lastRequest = null

    const Application = {
        isResourceLimited: false,
        filterAdultTitles: false,
        filterMatureTitles: false,
        getState: (k) => state.get(k),
        setState: (v, k) => state.set(k, v),
        getDefaultUserAgent: async () => MOCK_UA,
        sleep: async () => {},
        Selector(obj, sym) {
            const id = `sel_${nextSelectorId++}`
            selectors.set(id, (...args) => obj[sym](...args))
            return id
        },
        registerInterceptor(id, reqSel, resSel) {
            interceptors.set(id, { reqSel, resSel })
        },
        unregisterInterceptor(id) {
            interceptors.delete(id)
        },
        arrayBufferToUTF8String(buf) {
            return Buffer.from(buf).toString('utf8')
        },
        async scheduleRequest(req) {
            let currentReq = { ...req }
            for (const { reqSel } of interceptors.values()) {
                currentReq = await selectors.get(reqSel)(currentReq)
            }
            lastRequest = currentReq

            let response
            let bodyBuf
            if (forceImageCdnChallenge && currentReq.url.includes('imgez.org')) {
                response = {
                    url: currentReq.url,
                    status: 403,
                    headers: { Server: 'cloudflare', 'cf-mitigated': 'challenge', 'content-type': 'text/html' },
                    cookies: []
                }
                bodyBuf = Uint8Array.from(Buffer.from('<html><title>Just a moment...</title></html>')).buffer
            } else if (forceNonCf403) {
                response = {
                    url: currentReq.url,
                    status: 403,
                    headers: { Server: 'cloudflare', 'content-type': 'text/plain' },
                    cookies: []
                }
                bodyBuf = Uint8Array.from(Buffer.from('403 Forbidden - Hotlink denied')).buffer
            } else if (forceCloudflare) {
                response = {
                    url: currentReq.url,
                    status: 403,
                    headers: { Server: 'cloudflare', 'cf-mitigated': 'challenge', 'content-type': 'text/html' },
                    cookies: []
                }
                bodyBuf = Uint8Array.from(Buffer.from('<html><title>Just a moment...</title></html>')).buffer
            } else {
                const payload = currentReq.url.includes('/api/')
                    ? JSON.stringify({
                          listProject: [{ pid: 1, projectName: 'Test Manga', noChapter: 5 }],
                          listChapter: [{ pid: 1, projectName: 'Test Manga', chapterNo: 5 }],
                          projectInfo: {
                              Project: { projectName: 'Test Manga', info: 'Desc', status: 1 },
                              ListCate: [{ cateId: 1, cateName: 'Action' }],
                              ListChapter: [{ ChapterID: 10, ChapterNo: '1', ChapterName: 'Ch 1' }]
                          },
                          result: { data: { json: { data: [], pagination: { page: 1, totalPages: 1 } } } }
                      })
                    : mockChapterImageUrl
                      ? `<html><body><div id="readerarea"><img src="${mockChapterImageUrl}" /></div></body></html>`
                      : '<html><body><h1>Test Manga</h1></body></html>'
                response = {
                    url: currentReq.url,
                    status: 200,
                    headers: { 'content-type': 'text/html' },
                    cookies: []
                }
                bodyBuf = Uint8Array.from(Buffer.from(payload)).buffer
            }

            let data = bodyBuf
            for (const { resSel } of interceptors.values()) {
                data = await selectors.get(resSel)(currentReq, response, data)
            }
            return [response, data]
        }
    }

    // Strict Paperback 0.9 JSC-like sandbox: NO global App, NO require, NO window
    const sandbox = {
        console,
        setTimeout,
        clearTimeout,
        ArrayBuffer,
        Uint8Array,
        DataView,
        Date,
        Error,
        RegExp,
        Map,
        Set,
        Promise,
        Proxy,
        Reflect,
        JSON,
        Math,
        URL,
        crypto: crypto.webcrypto,
        Application
    }
    sandbox.globalThis = sandbox

    const ctx = vm.createContext(sandbox)
    vm.runInContext(bundleCode, ctx)

    assert.ok(sandbox.source, `[0.9] ${sourceId} did not define global 'source'`)
    const ext = sandbox.source[sourceId]
    assert.ok(ext && typeof ext === 'object', `[0.9] source.${sourceId} instance missing`)

    for (const method of [
        'initialise',
        'getDiscoverSections',
        'getDiscoverSectionItems',
        'getMangaDetails',
        'getChapters',
        'getChapterDetails',
        'getSearchResults',
        'getMangaShareUrl',
        'cloudflareBypassCompleted'
    ]) {
        assert.strictEqual(typeof ext[method], 'function', `[0.9] ${sourceId} missing ${method}`)
    }

    // Ensure zero interceptors registered prior to initialise()
    assert.strictEqual(interceptors.size, 0, `[0.9] ${sourceId} registered interceptors before initialise()`)

    await ext.initialise()
    assert.ok(interceptors.has('cookie_store'), `[0.9] ${sourceId} did not register cookie_store interceptor`)
    assert.ok(interceptors.has('cloudflare_interceptor'), `[0.9] ${sourceId} did not register cloudflare_interceptor`)

    const sections = await ext.getDiscoverSections()
    assert.ok(Array.isArray(sections) && sections.length > 0, `[0.9] ${sourceId} returned no discover sections`)
    for (const sec of sections) {
        assert.ok(sec.id && sec.title && typeof sec.type === 'number', `[0.9] ${sourceId} invalid discover section`)
    }

    const sectionItems = await ext.getDiscoverSectionItems(sections[0], undefined)
    assert.ok(Array.isArray(sectionItems.items), `[0.9] ${sourceId} getDiscoverSectionItems must return items[]`)

    const searchRes = await ext.getSearchResults({ title: 'test' }, undefined)
    assert.ok(Array.isArray(searchRes.items), `[0.9] ${sourceId} getSearchResults must return items[]`)

    const manga = await ext.getMangaDetails('1')
    assert.strictEqual(manga.mangaId, '1', `[0.9] ${sourceId} getMangaDetails mangaId mismatch`)
    assert.ok(manga.mangaInfo && typeof manga.mangaInfo.primaryTitle === 'string', `[0.9] ${sourceId} invalid mangaInfo`)
    assert.ok(['SAFE', 'MATURE', 'ADULT'].includes(manga.mangaInfo.contentRating), `[0.9] ${sourceId} invalid contentRating`)

    const chapters = await ext.getChapters(manga)
    assert.ok(Array.isArray(chapters), `[0.9] ${sourceId} getChapters must return array`)

    const details = await ext.getChapterDetails({ chapterId: '10', sourceManga: manga, langCode: 'th', chapNum: 1 })
    assert.ok(Array.isArray(details.pages), `[0.9] ${sourceId} getChapterDetails must return pages[]`)

    const shareUrl = ext.getMangaShareUrl('1')
    assert.ok(typeof shareUrl === 'string' && shareUrl.startsWith('http'), `[0.9] ${sourceId} invalid shareUrl`)

    // Verify default User-Agent is applied to outgoing requests
    assert.strictEqual(
        lastRequest?.headers?.['user-agent'],
        MOCK_UA,
        `[0.9] ${sourceId} did not apply Application.getDefaultUserAgent() to outgoing requests`
    )

    // Verify CloudflareError propagation on Discover (even though 0.8 getHomePageSections wraps in try/catch)
    forceCloudflare = true
    const cfSections = await ext.getDiscoverSections()
    assert.ok(cfSections.length > 0, `[0.9] ${sourceId} should still return discover sections on Cloudflare`)
    let discoverCfErr = null
    try {
        await ext.getDiscoverSectionItems(cfSections[0], undefined)
    } catch (err) {
        discoverCfErr = err
    }
    assert.ok(
        discoverCfErr && discoverCfErr.type === 'cloudflareError' && discoverCfErr.resolutionRequest?.url,
        `[0.9] ${sourceId} failed to propagate CloudflareError from getDiscoverSectionItems`
    )
    assert.strictEqual(
        discoverCfErr.resolutionRequest.headers?.['user-agent'],
        MOCK_UA,
        `[0.9] ${sourceId} CloudflareError.resolutionRequest missing matching default user-agent`
    )

    // Verify Cloudflare bypass cookie storage & forwarding on subsequent requests
    const host = new URL(shareUrl).hostname
    await ext.cloudflareBypassCompleted(
        { url: shareUrl, method: 'GET' },
        [{ name: 'cf_clearance', value: 'test_token', domain: `.${host}`, path: '/' }],
        {}
    )

    forceCloudflare = false
    await ext.getMangaDetails('1')
    assert.strictEqual(
        lastRequest?.cookies?.cf_clearance,
        'test_token',
        `[0.9] ${sourceId} did not attach saved cf_clearance cookie to subsequent requests`
    )

    // Verify non-challenge 403 with Server: cloudflare does NOT falsely throw CloudflareError
    forceCloudflare = false
    forceNonCf403 = true
    let falsePositiveCf = false
    try {
        await ext.getMangaDetails('1')
    } catch (err) {
        if (err && err.type === 'cloudflareError') {
            falsePositiveCf = true
        }
    }
    forceNonCf403 = false
    assert.strictEqual(
        falsePositiveCf,
        false,
        `[0.9] ${sourceId} falsely threw CloudflareError on plain non-challenge 403`
    )

    // Verify external image CDN Cloudflare challenge triggers CloudflareError from getChapterDetails (ChibiManga)
    if (sourceId === 'ChibiManga') {
        mockChapterImageUrl = 'https://imgez.org/2026/07/test_000.jpg'
        forceImageCdnChallenge = true
        let imgCfErr = null
        try {
            await ext.getChapterDetails({ chapterId: '10', sourceManga: manga, langCode: 'th', chapNum: 1 })
        } catch (err) {
            imgCfErr = err
        }
        assert.ok(
            imgCfErr &&
                imgCfErr.type === 'cloudflareError' &&
                imgCfErr.resolutionRequest?.url === mockChapterImageUrl,
            `[0.9] ${sourceId} failed to propagate CloudflareError for gated external image host`
        )

        // After user completes verification for imgez.org, getChapterDetails succeeds without re-probing
        await ext.cloudflareBypassCompleted(
            { url: mockChapterImageUrl, method: 'GET' },
            [{ name: 'cf_clearance', value: 'img_token', domain: '.imgez.org', path: '/' }],
            {}
        )
        const resolvedChapter = await ext.getChapterDetails({
            chapterId: '10',
            sourceManga: manga,
            langCode: 'th',
            chapNum: 1
        })
        assert.deepStrictEqual(Array.from(resolvedChapter.pages), [mockChapterImageUrl])
        forceImageCdnChallenge = false
        mockChapterImageUrl = null
    }

    // Verify CloudflareError throwing on getMangaDetails
    forceCloudflare = true
    let cfThrown = false
    try {
        await ext.getMangaDetails('1')
    } catch (err) {
        if (err && err.type === 'cloudflareError' && err.resolutionRequest?.url) {
            cfThrown = true
        }
    }
    assert.ok(cfThrown, `[0.9] ${sourceId} failed to throw CloudflareError on 403 Cloudflare response`)
}

async function runAll() {
    verifyVersioningFiles()

    for (const s of SOURCES) {
        await testSource08(s)
        await testSource09(s)
        console.log(`✅ ${s} passed BOTH 0.8 and 0.9 sandbox simulation tests!`)
    }

    console.log(`\n🎉 ALL ${SOURCES.length} SOURCES PASSED 0.8 + 0.9 SIMULATION TESTS!`)
}

runAll().catch((err) => {
    console.error('❌ Simulation Test Failed:', err)
    process.exit(1)
})
