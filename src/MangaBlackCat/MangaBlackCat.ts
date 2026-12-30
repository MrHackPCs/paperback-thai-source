import {
    Chapter,
    ChapterDetails,
    ContentRating,
    HomeSection,
    HomeSectionType,
    PagedResults,
    Request,
    Response,
    SearchRequest,
    Source,
    SourceInfo,
    SourceIntents,
    SourceManga
} from '@paperback/types'
import * as cheerio from 'cheerio'
import { MANGA_BLACK_CAT_DOMAIN } from './MangaBlackCatHelper'
import { MangaBlackCatParser } from './MangaBlackCatParser'

// Ensure App.createCheerioAPI is always available if anything calls it
if (typeof App !== 'undefined' && !App.createCheerioAPI) {
    App.createCheerioAPI = (html: string) => cheerio.load(html)
}

export const MangaBlackCatInfo: SourceInfo = {
    version: '1.1.1',
    name: 'MangaBlackCat',
    icon: 'icon.png',
    author: 'Paperback Community',
    authorWebsite: 'https://github.com/MrHackPCs',
    description: 'Extension that pulls manga from mangablackcat.com (Thai translation)',
    contentRating: ContentRating.EVERYONE,
    websiteBaseURL: MANGA_BLACK_CAT_DOMAIN,
    sourceIntents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS | SourceIntents.MANGA_SEARCH | SourceIntents.CLOUDFLARE_BYPASS_REQUIRED
}

export class MangaBlackCat extends Source {
    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 20000
    })

    override getMangaShareUrl(mangaId: string): string {
        return `${MANGA_BLACK_CAT_DOMAIN}/manga/${encodeURI(mangaId)}`
    }

    /**
     * Cloudflare Bypass Request
     */
    getCloudflareBypassRequest(): Request {
        return App.createRequest({
            url: MANGA_BLACK_CAT_DOMAIN,
            method: 'GET',
            headers: {
                referer: `${MANGA_BLACK_CAT_DOMAIN}/`,
                'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
            }
        })
    }

    async getCloudflareBypassRequestAsync(): Promise<Request> {
        return this.getCloudflareBypassRequest()
    }

    /**
     * Fetches metadata and details for a manga title
     */
    override async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const request: Request = App.createRequest({
            url: `${MANGA_BLACK_CAT_DOMAIN}/manga/${encodeURI(mangaId)}`,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)

        return MangaBlackCatParser.parseMangaDetails($, mangaId)
    }

    /**
     * Fetches all chapters available for a manga title across paginated pages
     */
    override async getChapters(mangaId: string): Promise<Chapter[]> {
        const request: Request = App.createRequest({
            url: `${MANGA_BLACK_CAT_DOMAIN}/manga/${encodeURI(mangaId)}`,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)

        const allChapters: Chapter[] = MangaBlackCatParser.parseChapterList($, mangaId)
        const maxPage = MangaBlackCatParser.parseMaxChapterPage($)

        // Fetch additional chapter pages if paginated (up to 15 pages safe ceiling)
        if (maxPage > 1) {
            const extraPagesToFetch = Math.min(maxPage, 15)
            const promises: Promise<Response>[] = []

            for (let page = 2; page <= extraPagesToFetch; page++) {
                const pageReq = App.createRequest({
                    url: `${MANGA_BLACK_CAT_DOMAIN}/manga/${encodeURI(mangaId)}?page=${page}`,
                    method: 'GET'
                })
                promises.push(this.requestManager.schedule(pageReq, 1))
            }

            const responses = await Promise.all(promises)
            for (const res of responses) {
                const $page = cheerio.load(res.data)
                const pageChapters = MangaBlackCatParser.parseChapterList($page, mangaId)
                allChapters.push(...pageChapters)
            }
        }

        // Deduplicate chapters by ID
        const seen = new Set<string>()
        const uniqueChapters = allChapters.filter(ch => {
            if (seen.has(ch.id)) return false
            seen.add(ch.id)
            return true
        })

        return uniqueChapters
    }

    /**
     * Fetches page images for a chapter
     */
    override async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const request: Request = App.createRequest({
            url: `${MANGA_BLACK_CAT_DOMAIN}/manga/${encodeURI(mangaId)}/${chapterId}`,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)

        return MangaBlackCatParser.parseChapterDetails($, mangaId, chapterId)
    }

    /**
     * Search manga titles
     */
    override async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1
        let url: string

        if (query.title && query.title.trim().length > 0) {
            url = `${MANGA_BLACK_CAT_DOMAIN}/search?q=${encodeURIComponent(query.title.trim())}&page=${page}`
        } else {
            url = `${MANGA_BLACK_CAT_DOMAIN}/manga?page=${page}`
        }

        const request: Request = App.createRequest({
            url,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)
        const mangaTiles = MangaBlackCatParser.parseMangaTiles($)

        // If returned items, next page is available
        const hasNextPage = mangaTiles.length >= 20

        return App.createPagedResults({
            results: mangaTiles,
            metadata: hasNextPage ? { page: page + 1 } : undefined
        })
    }

    /**
     * Home sections
     */
    override async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const latestSection = App.createHomeSection({
            id: 'latest',
            title: 'อัปเดตล่าสุด (Latest Updates)',
            type: HomeSectionType.singleRowLarge,
            containsMoreItems: true
        })

        const popularSection = App.createHomeSection({
            id: 'popular',
            title: 'ยอดนิยม (Popular Manga)',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true
        })

        // Initial callback with empty items for UI responsiveness
        sectionCallback(latestSection)
        sectionCallback(popularSection)

        // 1. Fetch Latest
        try {
            const latestReq = App.createRequest({
                url: `${MANGA_BLACK_CAT_DOMAIN}/latest`,
                method: 'GET'
            })
            const latestRes = await this.requestManager.schedule(latestReq, 1)
            const $latest = cheerio.load(latestRes.data)
            latestSection.items = MangaBlackCatParser.parseMangaTiles($latest).slice(0, 20)
            sectionCallback(latestSection)
        } catch (e) {}

        // 2. Fetch Popular
        try {
            const popReq = App.createRequest({
                url: `${MANGA_BLACK_CAT_DOMAIN}/manga?sort=popular`,
                method: 'GET'
            })
            const popRes = await this.requestManager.schedule(popReq, 1)
            const $pop = cheerio.load(popRes.data)
            popularSection.items = MangaBlackCatParser.parseMangaTiles($pop).slice(0, 20)
            sectionCallback(popularSection)
        } catch (e) {}
    }

    /**
     * View more pagination for home sections
     */
    override async getViewMoreItems(homepageSectionId: string, metadata: any): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1
        let url = `${MANGA_BLACK_CAT_DOMAIN}/latest?page=${page}`

        if (homepageSectionId === 'popular') {
            url = `${MANGA_BLACK_CAT_DOMAIN}/manga?sort=popular&page=${page}`
        }

        const request = App.createRequest({
            url,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)
        const mangaTiles = MangaBlackCatParser.parseMangaTiles($)

        const hasNextPage = mangaTiles.length >= 20

        return App.createPagedResults({
            results: mangaTiles,
            metadata: hasNextPage ? { page: page + 1 } : undefined
        })
    }
}
