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
import { FLASH_MANGA_DOMAIN } from './FlashMangaHelper'
import { FlashMangaParser } from './FlashMangaParser'

// Ensure App.createCheerioAPI is always available if anything calls it
if (typeof App !== 'undefined' && !App.createCheerioAPI) {
    App.createCheerioAPI = (html: string) => cheerio.load(html)
}

export const FlashMangaInfo: SourceInfo = {
    version: '1.1.2',
    name: 'Flash-Manga',
    icon: 'icon.png',
    author: 'Paperback Community',
    authorWebsite: 'https://github.com',
    description: 'Extension that scrapes manga from flash-manga.net (Thai translation)',
    contentRating: ContentRating.EVERYONE,
    websiteBaseURL: FLASH_MANGA_DOMAIN,
    sourceIntents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS | SourceIntents.MANGA_SEARCH | SourceIntents.CLOUDFLARE_BYPASS_REQUIRED
}

export class FlashManga extends Source {
    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 20000
    })

    override getMangaShareUrl(mangaId: string): string {
        return `${FLASH_MANGA_DOMAIN}/manga/${mangaId}/`
    }

    /**
     * Cloudflare Bypass Request
     */
    getCloudflareBypassRequest(): Request {
        return App.createRequest({
            url: FLASH_MANGA_DOMAIN,
            method: 'GET',
            headers: {
                referer: `${FLASH_MANGA_DOMAIN}/`,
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
            url: `${FLASH_MANGA_DOMAIN}/manga/${mangaId}/`,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)

        return FlashMangaParser.parseMangaDetails($, mangaId)
    }

    /**
     * Fetches all chapters available for a manga title
     */
    override async getChapters(mangaId: string): Promise<Chapter[]> {
        const request: Request = App.createRequest({
            url: `${FLASH_MANGA_DOMAIN}/manga/${mangaId}/`,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)

        return FlashMangaParser.parseChapterList($, mangaId)
    }

    /**
     * Fetches page images for a chapter
     */
    override async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const encodedChapter = encodeURIComponent(chapterId)
        let request: Request = App.createRequest({
            url: `${FLASH_MANGA_DOMAIN}/${encodedChapter}/`,
            method: 'GET'
        })

        let response: Response
        try {
            response = await this.requestManager.schedule(request, 1)
        } catch (err) {
            // Fallback for nested chapter URL structure if applicable
            request = App.createRequest({
                url: `${FLASH_MANGA_DOMAIN}/manga/${mangaId}/${encodedChapter}/`,
                method: 'GET'
            })
            response = await this.requestManager.schedule(request, 1)
        }

        const html = response.data
        const $ = cheerio.load(html)

        return FlashMangaParser.parseChapterDetails(html, mangaId, chapterId, $)
    }

    /**
     * Generates sections shown on the Paperback home discovery screen
     */
    override async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        // 1. Popular Section
        const popularSection = App.createHomeSection({
            id: 'popular',
            title: 'อันดับยอดฮิต (Top Popular)',
            containsMoreItems: true,
            type: HomeSectionType.singleRowNormal
        })

        // 2. Latest Updates Section
        const latestSection = App.createHomeSection({
            id: 'latest',
            title: 'มังงะอัพเดทล่าสุด (Latest Updates)',
            containsMoreItems: true,
            type: HomeSectionType.singleRowNormal
        })

        // 3. All Manga Section
        const allMangaSection = App.createHomeSection({
            id: 'all',
            title: 'มังงะทั้งหมด (All Manga)',
            containsMoreItems: true,
            type: HomeSectionType.singleRowNormal
        })

        sectionCallback(popularSection)
        sectionCallback(latestSection)
        sectionCallback(allMangaSection)

        try {
            // 1. Fetch Popular items (from homepage top10 or /manga/?order=popular)
            try {
                const hpReq: Request = App.createRequest({
                    url: FLASH_MANGA_DOMAIN,
                    method: 'GET'
                })
                const hpRes: Response = await this.requestManager.schedule(hpReq, 1)
                const hp$ = cheerio.load(hpRes.data)
                
                // Popular
                let popTiles = FlashMangaParser.parseMangaTiles(hp$('.top10content li, .top10content .bsx'))
                if (popTiles.length === 0) {
                    const popReq: Request = App.createRequest({
                        url: `${FLASH_MANGA_DOMAIN}/manga/?order=popular`,
                        method: 'GET'
                    })
                    const popRes: Response = await this.requestManager.schedule(popReq, 1)
                    const pop$ = cheerio.load(popRes.data)
                    popTiles = FlashMangaParser.parseMangaTiles(pop$)
                }

                if (popTiles.length > 0) {
                    popularSection.items = popTiles
                    sectionCallback(popularSection)
                }

                // 2. Latest items from homepage
                const latestTiles = FlashMangaParser.parseMangaTiles(hp$('.postbody .bixbox:not(.hothome) .bsx, .bs .bsx'))
                if (latestTiles.length > 0) {
                    latestSection.items = latestTiles
                    sectionCallback(latestSection)
                }
            } catch (e) {
                console.log('Error parsing homepage sections:', e)
            }

            // 3. Fetch All Manga
            try {
                const allRequest: Request = App.createRequest({
                    url: `${FLASH_MANGA_DOMAIN}/manga/?order=latest`,
                    method: 'GET'
                })
                const allResponse: Response = await this.requestManager.schedule(allRequest, 1)
                const all$ = cheerio.load(allResponse.data)
                const allTiles = FlashMangaParser.parseMangaTiles(all$)
                if (allTiles.length > 0) {
                    allMangaSection.items = allTiles
                    sectionCallback(allMangaSection)
                }
            } catch (e) {
                console.log('Error parsing all manga section:', e)
            }
        } catch (err) {
            console.log('Error loading homepage sections:', err)
        }
    }

    /**
     * Handles clicking "View More" on any home section
     */
    override async getViewMoreItems(homepageSectionId: string, metadata: any): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        let url = ''

        switch (homepageSectionId) {
            case 'popular':
                url = page > 1
                    ? `${FLASH_MANGA_DOMAIN}/manga/?page=${page}&order=popular`
                    : `${FLASH_MANGA_DOMAIN}/manga/?order=popular`
                break
            case 'latest':
                url = page > 1
                    ? `${FLASH_MANGA_DOMAIN}/manga/?page=${page}&order=update`
                    : `${FLASH_MANGA_DOMAIN}/manga/?order=update`
                break
            case 'all':
            default:
                url = page > 1
                    ? `${FLASH_MANGA_DOMAIN}/manga/?page=${page}&order=latest`
                    : `${FLASH_MANGA_DOMAIN}/manga/?order=latest`
                break
        }

        const request: Request = App.createRequest({
            url,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)
        const items = FlashMangaParser.parseMangaTiles($)

        return App.createPagedResults({
            results: items,
            metadata: FlashMangaParser.hasNextPage($) ? { page: page + 1 } : undefined
        })
    }

    /**
     * Handles search queries from the user
     */
    override async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        let url = ''

        if (query.title) {
            url = page > 1
                ? `${FLASH_MANGA_DOMAIN}/page/${page}/?s=${encodeURIComponent(query.title)}`
                : `${FLASH_MANGA_DOMAIN}/?s=${encodeURIComponent(query.title)}`
        } else {
            url = page > 1
                ? `${FLASH_MANGA_DOMAIN}/manga/?page=${page}&order=latest`
                : `${FLASH_MANGA_DOMAIN}/manga/?order=latest`
        }

        const request: Request = App.createRequest({
            url,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)
        const items = FlashMangaParser.parseMangaTiles($)

        return App.createPagedResults({
            results: items,
            metadata: FlashMangaParser.hasNextPage($) ? { page: page + 1 } : undefined
        })
    }
}
