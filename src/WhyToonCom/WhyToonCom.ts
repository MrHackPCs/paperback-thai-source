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
import { WHYTOONCOM_DOMAIN } from './WhyToonComHelper'
import { WhyToonComParser } from './WhyToonComParser'

// Ensure App.createCheerioAPI is always available if anything calls it
if (typeof App !== 'undefined' && !App.createCheerioAPI) {
    App.createCheerioAPI = (html: string) => cheerio.load(html)
}

export const WhyToonComInfo: SourceInfo = {
    version: '1.1.1',
    name: 'WhyToon (.com)',
    icon: 'icon.png',
    author: 'Paperback Community',
    authorWebsite: 'https://github.com/MrHackPCs',
    description: 'Extension that pulls manga from whytoon.com (Thai translation & BL manhwa)',
    contentRating: ContentRating.EVERYONE,
    websiteBaseURL: WHYTOONCOM_DOMAIN,
    sourceIntents:
        SourceIntents.MANGA_CHAPTERS |
        SourceIntents.HOMEPAGE_SECTIONS |
        SourceIntents.MANGA_SEARCH |
        SourceIntents.CLOUDFLARE_BYPASS_REQUIRED
}

export class WhyToonCom extends Source {
    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 20000
    })

    override getMangaShareUrl(mangaId: string): string {
        return `${WHYTOONCOM_DOMAIN}/content/${encodeURI(mangaId)}`
    }

    /**
     * Cloudflare Bypass Request
     */
    getCloudflareBypassRequest(): Request {
        return App.createRequest({
            url: WHYTOONCOM_DOMAIN,
            method: 'GET',
            headers: {
                referer: `${WHYTOONCOM_DOMAIN}/`,
                'user-agent':
                    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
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
            url: `${WHYTOONCOM_DOMAIN}/content/${encodeURI(mangaId)}`,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const html = response.data || ''
        const $ = cheerio.load(html)

        return WhyToonComParser.parseMangaDetails($, mangaId)
    }

    /**
     * Fetches all chapters available for a manga title
     */
    override async getChapters(mangaId: string): Promise<Chapter[]> {
        const request: Request = App.createRequest({
            url: `${WHYTOONCOM_DOMAIN}/content/${encodeURI(mangaId)}`,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const html = response.data || ''
        const $ = cheerio.load(html)

        return WhyToonComParser.parseChapterList($, html, mangaId)
    }

    /**
     * Fetches page images for a chapter
     */
    override async getChapterDetails(
        mangaId: string,
        chapterId: string
    ): Promise<ChapterDetails> {
        const request: Request = App.createRequest({
            url: `${WHYTOONCOM_DOMAIN}/content/${encodeURI(mangaId)}/${encodeURI(chapterId)}`,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const html = response.data || ''
        const $ = cheerio.load(html)

        return WhyToonComParser.parseChapterDetails($, html, mangaId, chapterId)
    }

    /**
     * Search manga titles via whytoon.com tRPC API
     */
    override async getSearchResults(
        query: SearchRequest,
        metadata: any
    ): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1
        const input: Record<string, any> = {
            page,
            limit: 20
        }

        if (query.title && query.title.trim().length > 0) {
            input.q = query.title.trim()
        } else {
            input.sort = 'recent'
        }

        if (query.includedTags && query.includedTags.length > 0) {
            input.genres = query.includedTags.map((t) => t.id).join(',')
        }

        const url = `${WHYTOONCOM_DOMAIN}/api/trpc/content.search?input=${encodeURIComponent(JSON.stringify({ json: input }))}`

        const request: Request = App.createRequest({
            url,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const { tiles, hasNextPage } = WhyToonComParser.parseTrpcSearchResponse(
            response.data || ''
        )

        return App.createPagedResults({
            results: tiles,
            metadata: hasNextPage ? { page: page + 1 } : undefined
        })
    }

    /**
     * Home sections
     */
    override async getHomePageSections(
        sectionCallback: (section: HomeSection) => void
    ): Promise<void> {
        const trendingSection = App.createHomeSection({
            id: 'trending',
            title: 'ยอดนิยมวันนี้ (Trending Today)',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: false
        })

        const latestSection = App.createHomeSection({
            id: 'latest',
            title: 'อัปเดตล่าสุด (Latest Updates)',
            type: HomeSectionType.singleRowLarge,
            containsMoreItems: true
        })

        const popularSection = App.createHomeSection({
            id: 'popular',
            title: 'ยอดนิยม (Popular)',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true
        })

        sectionCallback(trendingSection)
        sectionCallback(latestSection)
        sectionCallback(popularSection)

        // 1. Parse Trending Today + Latest from homepage
        try {
            const homeReq = App.createRequest({
                url: `${WHYTOONCOM_DOMAIN}/`,
                method: 'GET'
            })
            const homeRes = await this.requestManager.schedule(homeReq, 1)
            const $home = cheerio.load(homeRes.data || '')

            $home('section').each((_: any, sec: any) => {
                const heading = $home(sec).find('h2').first().text().trim()
                if (heading.includes('ยอดนิยมวันนี้')) {
                    trendingSection.items =
                        WhyToonComParser.parseTilesFromContainer($home, sec)
                    sectionCallback(trendingSection)
                } else if (heading.includes('อัปเดตล่าสุด')) {
                    latestSection.items = WhyToonComParser.parseTilesFromContainer(
                        $home,
                        sec
                    ).slice(0, 24)
                    sectionCallback(latestSection)
                }
            })
        } catch (e) {}

        // 2. Fetch Popular via tRPC
        try {
            const popInput = { sort: 'popularity', page: 1, limit: 24 }
            const popReq = App.createRequest({
                url: `${WHYTOONCOM_DOMAIN}/api/trpc/content.search?input=${encodeURIComponent(JSON.stringify({ json: popInput }))}`,
                method: 'GET'
            })
            const popRes = await this.requestManager.schedule(popReq, 1)
            const { tiles } = WhyToonComParser.parseTrpcSearchResponse(
                popRes.data || ''
            )
            popularSection.items = tiles
            sectionCallback(popularSection)
        } catch (e) {}
    }

    /**
     * View more pagination for home sections
     */
    override async getViewMoreItems(
        homepageSectionId: string,
        metadata: any
    ): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1
        const sort = homepageSectionId === 'popular' ? 'popularity' : 'recent'
        const input = { sort, page, limit: 20 }

        const request = App.createRequest({
            url: `${WHYTOONCOM_DOMAIN}/api/trpc/content.search?input=${encodeURIComponent(JSON.stringify({ json: input }))}`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        const { tiles, hasNextPage } = WhyToonComParser.parseTrpcSearchResponse(
            response.data || ''
        )

        return App.createPagedResults({
            results: tiles,
            metadata: hasNextPage ? { page: page + 1 } : undefined
        })
    }
}
