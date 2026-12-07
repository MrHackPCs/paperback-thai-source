import {
    Chapter,
    ChapterDetails,
    MangaTile,
    SourceManga,
    Tag,
    TagSection
} from '@paperback/types'
import {
    extractNextFJsonArray,
    normalizeImageUrl,
    parseWhyToonComDate
} from './WhyToonComHelper'

export class WhyToonComParser {
    /**
     * Parses manga cards from a cheerio container or full document
     */
    static parseTilesFromContainer($: any, container?: any): MangaTile[] {
        const tiles: MangaTile[] = []
        const seen = new Set<string>()
        const scope = container ? $(container) : $

        const links = container
            ? scope.find('a[href^="/content/"]')
            : scope('a[href^="/content/"]')

        links.each((_: any, element: any) => {
            const href = $(element).attr('href') || ''
            // Match /content/<slug> only (exclude /content/<slug>/<chapter>)
            const match = href.match(/^\/content\/([^/?#]+)$/)
            const id = match ? decodeURIComponent(match[1]) : ''

            if (!id || seen.has(id)) return

            let image = ''
            $(element)
                .find('img')
                .each((_: any, imgEl: any) => {
                    if (image) return
                    const candidate =
                        $(imgEl).attr('src') ||
                        $(imgEl).attr('data-src') ||
                        ''
                    const normalized = normalizeImageUrl(candidate)
                    if (normalized) {
                        image = normalized
                    }
                })

            if (!image) return
            seen.add(id)

            const title =
                $(element).find('h3').first().text().trim() ||
                $(element).find('img').first().attr('alt')?.trim() ||
                id

            const epText = $(element)
                .find('.content-card-episode span')
                .first()
                .text()
                .replace(/\s+/g, ' ')
                .trim()
            const subtitle = epText || undefined

            tiles.push(
                App.createMangaTile({
                    id,
                    image,
                    title: App.createIconText({ text: title }),
                    subtitleText: subtitle
                        ? App.createIconText({ text: subtitle })
                        : undefined
                })
            )
        })

        return tiles
    }

    /**
     * Parses `/api/trpc/content.search` JSON response into MangaTiles + pagination flag
     */
    static parseTrpcSearchResponse(rawData: string): {
        tiles: MangaTile[]
        hasNextPage: boolean
    } {
        try {
            const parsed = JSON.parse(rawData)
            const payload = parsed?.result?.data?.json
            const items: any[] = Array.isArray(payload?.data) ? payload.data : []

            const tiles: MangaTile[] = []
            const seen = new Set<string>()

            for (const item of items) {
                const id = item?.slug ? String(item.slug) : ''
                if (!id || seen.has(id)) continue
                seen.add(id)

                const image = normalizeImageUrl(
                    item.thumbnailImage || item.coverImage || ''
                )
                const title = item.name ? String(item.name).trim() : id
                const latestEp =
                    Array.isArray(item.episodes) && item.episodes.length > 0
                        ? item.episodes[0]
                        : null
                const subtitle =
                    latestEp && latestEp.no !== undefined && latestEp.no !== null
                        ? `ตอนที่ ${latestEp.no}`
                        : undefined

                tiles.push(
                    App.createMangaTile({
                        id,
                        image,
                        title: App.createIconText({ text: title }),
                        subtitleText: subtitle
                            ? App.createIconText({ text: subtitle })
                            : undefined
                    })
                )
            }

            const pagination = payload?.pagination
            const hasNextPage =
                pagination &&
                typeof pagination.page === 'number' &&
                typeof pagination.totalPages === 'number'
                    ? pagination.page < pagination.totalPages
                    : tiles.length >= 20

            return { tiles, hasNextPage }
        } catch (e) {
            return { tiles: [], hasNextPage: false }
        }
    }

    /**
     * Parses manga detail metadata from `/content/<slug>`
     */
    static parseMangaDetails($: any, mangaId: string): SourceManga {
        const title =
            $('h1').first().text().trim() ||
            $('meta[property="og:title"]')
                .attr('content')
                ?.replace(/\s*-\s*WhyToon.*$/i, '')
                .trim() ||
            mangaId

        let image = normalizeImageUrl(
            $('meta[property="og:image"]').attr('content')
        )
        if (!image) {
            $('img[src*="storage.whytoon.com"]').each((_: any, el: any) => {
                if (image) return
                image = normalizeImageUrl($(el).attr('src'))
            })
        }

        let description =
            $('meta[name="description"]').attr('content') ||
            $('meta[property="og:description"]').attr('content') ||
            ''
        description = description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

        let status = 'Ongoing'
        const statusContainer = $('span:contains("สถานะ:")').first().parent().text()
        if (
            statusContainer.includes('จบแล้ว') ||
            statusContainer.includes('เสร็จสิ้น') ||
            statusContainer.toLowerCase().includes('completed')
        ) {
            status = 'Completed'
        }

        const tags: Tag[] = []
        const seenTags = new Set<string>()
        $('a[href^="/browse/"]').each((_: any, el: any) => {
            const href = $(el).attr('href') || ''
            const m = href.match(/^\/browse\/([^/?#]+)/)
            const id = m ? decodeURIComponent(m[1]) : ''
            const label = $(el).text().trim()

            if (id && label && !seenTags.has(id)) {
                seenTags.add(id)
                tags.push(App.createTag({ id, label }))
            }
        })

        const tagSections: TagSection[] = [
            App.createTagSection({
                id: 'genres',
                label: 'Genres',
                tags
            })
        ]

        return App.createSourceManga({
            id: mangaId,
            mangaInfo: App.createMangaInfo({
                titles: [title],
                image,
                status,
                desc: description,
                tags: tagSections
            })
        })
    }

    /**
     * Parses full chapter list from RSC `episodes` payload (with HTML fallback)
     */
    static parseChapterList($: any, html: string, mangaId: string): Chapter[] {
        const chapters: Chapter[] = []
        const seen = new Set<string>()

        const episodes = extractNextFJsonArray(html, 'episodes')
        if (episodes && episodes.length > 0) {
            for (const ep of episodes) {
                if (ep?.no === undefined || ep?.no === null) continue
                const chapterId = String(ep.no)
                if (seen.has(chapterId)) continue
                seen.add(chapterId)

                const chapNum = Number(ep.no)
                const epTitle = ep.name ? String(ep.name).trim() : ''
                const name = epTitle
                    ? `ตอนที่ ${chapterId} - ${epTitle}`
                    : `ตอนที่ ${chapterId}`

                chapters.push(
                    App.createChapter({
                        id: chapterId,
                        chapNum: isNaN(chapNum) ? 0 : chapNum,
                        name,
                        time: parseWhyToonComDate(ep.publishedAt || ep.updatedAt),
                        langCode: '🇹🇭'
                    })
                )
            }

            // Sort newest chapter first
            chapters.sort((a, b) => b.chapNum - a.chapNum)
            return chapters
        }

        // HTML fallback (if RSC payload format changes)
        const escapedId = mangaId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const linkRegex = new RegExp(`^\\/content\\/${escapedId}\\/([^/?#]+)$`)

        $(`a[href^="/content/${mangaId}/"]`).each((_: any, element: any) => {
            const text = $(element).text().trim()
            if (text.includes('ตอนแรก') || text.includes('ตอนล่าสุด')) return

            const href = $(element).attr('href') || ''
            const match = href.match(linkRegex)
            const chapterId = match ? decodeURIComponent(match[1]) : ''
            if (!chapterId || seen.has(chapterId)) return
            seen.add(chapterId)

            const chapNum = parseFloat(chapterId)
            chapters.push(
                App.createChapter({
                    id: chapterId,
                    chapNum: isNaN(chapNum) ? 0 : chapNum,
                    name: text.replace(/\s+/g, ' ') || `ตอนที่ ${chapterId}`,
                    time: parseWhyToonComDate(text),
                    langCode: '🇹🇭'
                })
            )
        })

        chapters.sort((a, b) => b.chapNum - a.chapNum)
        return chapters
    }

    /**
     * Parses chapter reader images from RSC `images` payload (with HTML fallback)
     */
    static parseChapterDetails(
        $: any,
        html: string,
        mangaId: string,
        chapterId: string
    ): ChapterDetails {
        const pages: string[] = []
        const seen = new Set<string>()

        const images = extractNextFJsonArray(html, 'images')
        if (images && images.length > 0) {
            for (const rawImg of images) {
                if (typeof rawImg !== 'string') continue
                const cleanImg = normalizeImageUrl(rawImg)
                if (cleanImg && !seen.has(cleanImg)) {
                    seen.add(cleanImg)
                    pages.push(cleanImg)
                }
            }
        }

        if (pages.length === 0) {
            $('main img').each((_: any, element: any) => {
                const src =
                    $(element).attr('src') || $(element).attr('data-src') || ''
                if (
                    !src ||
                    src.includes('logo') ||
                    src.includes('avatar') ||
                    src.includes('icon')
                ) {
                    return
                }
                const cleanImg = normalizeImageUrl(src)
                if (cleanImg && !seen.has(cleanImg)) {
                    seen.add(cleanImg)
                    pages.push(cleanImg)
                }
            })
        }

        return App.createChapterDetails({
            id: chapterId,
            mangaId,
            pages
        })
    }
}
