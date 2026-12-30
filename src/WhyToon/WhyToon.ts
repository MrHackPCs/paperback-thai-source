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
import { WHYTOON_DOMAIN, normalizeUrl } from './WhyToonHelper'
import { WhyToonParser } from './WhyToonParser'

// Ensure App.createCheerioAPI is always available if anything calls it
if (typeof App !== 'undefined' && !App.createCheerioAPI) {
    App.createCheerioAPI = (html: string) => cheerio.load(html)
}

export const WhyToonInfo: SourceInfo = {
    version: '1.1.2',
    name: 'WhyToon (.net)',
    icon: 'icon.png',
    author: 'Paperback Community',
    authorWebsite: 'https://github.com/MrHackPCs',
    description: 'Extension that pulls manga from whytoon.net (Thai translation & BL manhwa)',
    contentRating: ContentRating.EVERYONE,
    websiteBaseURL: WHYTOON_DOMAIN,
    sourceIntents:
        SourceIntents.MANGA_CHAPTERS |
        SourceIntents.HOMEPAGE_SECTIONS |
        SourceIntents.MANGA_SEARCH |
        SourceIntents.CLOUDFLARE_BYPASS_REQUIRED
}

export class WhyToon extends Source {
    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 20000
    })

    override getMangaShareUrl(mangaId: string): string {
        return `${WHYTOON_DOMAIN}/manga/${encodeURI(mangaId)}`
    }

    /**
     * Cloudflare Bypass Request
     */
    getCloudflareBypassRequest(): Request {
        return App.createRequest({
            url: WHYTOON_DOMAIN,
            method: 'GET',
            headers: {
                referer: `${WHYTOON_DOMAIN}/`,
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
            url: `${WHYTOON_DOMAIN}/manga/${encodeURI(mangaId)}`,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)

        return WhyToonParser.parseMangaDetails($, mangaId)
    }

    /**
     * Fetches all chapters available for a manga title
     */
    override async getChapters(mangaId: string): Promise<Chapter[]> {
        const request: Request = App.createRequest({
            url: `${WHYTOON_DOMAIN}/manga/${encodeURI(mangaId)}`,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)

        return WhyToonParser.parseChapterList($, mangaId)
    }

    /**
     * Fetches page images for a chapter
     */
    override async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const request: Request = App.createRequest({
            url: `${WHYTOON_DOMAIN}/manga/${encodeURI(mangaId)}/${chapterId}`,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)

        return WhyToonParser.parseChapterDetails($, mangaId, chapterId)
    }

    /**
     * Search manga titles
     */
    override async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1
        let url: string

        if (query.title && query.title.trim().length > 0) {
            url = `${WHYTOON_DOMAIN}/search/manga?keyword=${encodeURIComponent(query.title.trim())}`
            if (page > 1) {
                url += `&page=${page}`
            }
        } else {
            url = `${WHYTOON_DOMAIN}/?page=${page}`
        }

        const request: Request = App.createRequest({
            url,
            method: 'GET'
        })

        const response: Response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)
        const mangaTiles = WhyToonParser.parseMangaTiles($)

        const hasNextPage = mangaTiles.length >= 15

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

        const hotSection = App.createHomeSection({
            id: 'hot',
            title: 'ฮิตยอดนิยม (Hot / Popular)',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true
        })

        const topBlSection = App.createHomeSection({
            id: 'top_bl',
            title: 'ท็อป BL (Top Boys Love)',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: false
        })

        // Initial callback with empty items for UI responsiveness
        sectionCallback(latestSection)
        sectionCallback(hotSection)
        sectionCallback(topBlSection)

        // 1. Fetch Latest & Top BL from Homepage
        try {
            const homeReq = App.createRequest({
                url: `${WHYTOON_DOMAIN}/`,
                method: 'GET'
            })
            const homeRes = await this.requestManager.schedule(homeReq, 1)
            const $home = cheerio.load(homeRes.data)

            // Top BL slider items
            const sliderTiles: any[] = []
            $home('div[data-slider] a[href*="/manga/"]').each((_: any, el: any) => {
                const href = $home(el).attr('href') || ''
                const idMatch = href.match(/\/manga\/([^/?#]+)$/)
                const id = idMatch ? decodeURIComponent(idMatch[1]) : ''
                if (!id) return

                const imgTag = $home(el).find('img').first()
                const image = normalizeUrl(imgTag.attr('data-original') || imgTag.attr('src') || '')
                const title = $home(el).attr('title') || $home(el).find('p').first().text().trim() || id

                sliderTiles.push(
                    App.createMangaTile({
                        id,
                        image,
                        title: App.createIconText({ text: title })
                    })
                )
            })

            if (sliderTiles.length > 0) {
                topBlSection.items = sliderTiles
                sectionCallback(topBlSection)
            }

            // Latest updates from grid
            latestSection.items = WhyToonParser.parseMangaTiles($home).slice(0, 24)
            sectionCallback(latestSection)
        } catch (e) {}

        // 2. Fetch Hot Manga
        try {
            const hotReq = App.createRequest({
                url: `${WHYTOON_DOMAIN}/hot`,
                method: 'GET'
            })
            const hotRes = await this.requestManager.schedule(hotReq, 1)
            const $hot = cheerio.load(hotRes.data)
            hotSection.items = WhyToonParser.parseMangaTiles($hot).slice(0, 24)
            sectionCallback(hotSection)
        } catch (e) {}
    }

    /**
     * View more pagination for home sections
     */
    override async getViewMoreItems(homepageSectionId: string, metadata: any): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1
        let url = `${WHYTOON_DOMAIN}/?page=${page}`

        if (homepageSectionId === 'hot') {
            url = `${WHYTOON_DOMAIN}/hot?page=${page}`
        }

        const request = App.createRequest({
            url,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        const $ = cheerio.load(response.data)
        const mangaTiles = WhyToonParser.parseMangaTiles($)

        const hasNextPage = mangaTiles.length >= 15

        return App.createPagedResults({
            results: mangaTiles,
            metadata: hasNextPage ? { page: page + 1 } : undefined
        })
    }
}
