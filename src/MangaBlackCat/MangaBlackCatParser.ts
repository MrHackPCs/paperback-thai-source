import {
    Chapter,
    ChapterDetails,
    MangaTile,
    SourceManga,
    Tag,
    TagSection
} from '@paperback/types'
import { MANGA_BLACK_CAT_DOMAIN, normalizeUrl, parseDate } from './MangaBlackCatHelper'

export class MangaBlackCatParser {

    /**
     * Parses manga cards into MangaTiles
     */
    static parseMangaTiles($: any): MangaTile[] {
        const tiles: MangaTile[] = []
        const seen = new Set<string>()

        $('article.manga-card').each((_: any, element: any) => {
            const linkTag = $('a', element).first()
            const href = linkTag.attr('href') || ''
            const idMatch = href.match(/\/manga\/([^/?#]+)/)
            const id = idMatch ? decodeURIComponent(idMatch[1]) : ''

            if (!id || seen.has(id)) return
            seen.add(id)

            const imgTag = $('figure img, img', element).first()
            const image = imgTag.attr('data-src') || imgTag.attr('src') || ''

            // Extract title without 'UP' badge prefix
            const h3 = $('h3', element).clone()
            h3.find('span').remove()
            const title = h3.text().trim() || imgTag.attr('alt')?.trim() || linkTag.attr('title')?.trim() || id

            // Subtitle (e.g. '80 ตอน')
            const subtitle = $('figure span', element).first().text().trim() || undefined

            tiles.push(
                App.createMangaTile({
                    id,
                    image: normalizeUrl(image),
                    title: App.createIconText({ text: title }),
                    subtitleText: subtitle ? App.createIconText({ text: subtitle }) : undefined
                })
            )
        })

        // Fallback for search or other listings
        if (tiles.length === 0) {
            $('a[href*="/manga/"]').each((_: any, element: any) => {
                const href = $(element).attr('href') || ''
                const idMatch = href.match(/\/manga\/([^/?#]+)$/)
                const id = idMatch ? decodeURIComponent(idMatch[1]) : ''

                if (!id || seen.has(id)) return

                const imgTag = $('img', element).first()
                if (imgTag.length === 0) return

                seen.add(id)
                const image = imgTag.attr('data-src') || imgTag.attr('src') || ''
                const title = imgTag.attr('alt')?.trim() || $(element).text().trim() || id

                tiles.push(
                    App.createMangaTile({
                        id,
                        image: normalizeUrl(image),
                        title: App.createIconText({ text: title })
                    })
                )
            })
        }

        return tiles
    }

    /**
     * Parses the detailed info of a manga title
     */
    static parseMangaDetails($: any, mangaId: string): SourceManga {
        // Try JSON-LD first for clean metadata
        let ldJson: any = null
        $('script[type="application/ld+json"]').each((_: any, el: any) => {
            try {
                const parsed = JSON.parse($(el).html() || '{}')
                if (parsed['@type'] === 'ComicSeries' || parsed['@type'] === 'Book' || parsed.name) {
                    ldJson = parsed
                }
            } catch (e) {}
        })

        const title = $('h1').text().trim() || ldJson?.name || $('meta[property="og:title"]').attr('content') || mangaId

        const imgTag = $('img[src*="/storage/"], img.lazy-img, figure img').first()
        const image = imgTag.attr('src') || imgTag.attr('data-src') || ldJson?.image || $('meta[property="og:image"]').attr('content') || ''

        // Description
        const descEl = $('div.text-sm.leading-relaxed').first()
        let description = descEl.text().trim()
        if (!description) {
            description = ldJson?.description || $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || ''
        }
        // Clean synopsis prefix if any
        description = description.replace(/^.+?เรื่องย่อ:\s*/i, '').trim()

        // Status
        let status = 'Ongoing'
        const fullText = $('main, body').text()
        if (fullText.includes('จบแล้ว') || fullText.toLowerCase().includes('completed')) {
            status = 'Completed'
        }

        // Author
        let author = ldJson?.author?.name || undefined
        if (author === 'Unknown' || author === '') author = undefined

        // Genres & Tags
        const tags: Tag[] = []
        const seenTags = new Set<string>()

        $('a[href*="/genre/"], a[href*="/tag/"]').each((_: any, el: any) => {
            const label = $(el).text().trim()
            const href = $(el).attr('href') || ''
            const idMatch = href.match(/\/(genre|tag)\/([^/?#]+)/)
            const id = idMatch ? idMatch[2] : label.toLowerCase()

            if (label && !seenTags.has(id)) {
                seenTags.add(id)
                tags.push(App.createTag({ id, label }))
            }
        })

        if (tags.length === 0 && Array.isArray(ldJson?.genre)) {
            for (const g of ldJson.genre) {
                const label = String(g).trim()
                if (label && !seenTags.has(label)) {
                    seenTags.add(label)
                    tags.push(App.createTag({ id: label.toLowerCase(), label }))
                }
            }
        }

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
                image: normalizeUrl(image),
                status,
                author,
                desc: description,
                tags: tagSections
            })
        })
    }

    /**
     * Parses chapter list from a manga page
     */
    static parseChapterList($: any, mangaId: string): Chapter[] {
        const chapters: Chapter[] = []
        const seen = new Set<string>()

        $('a.chapter-card-link').each((_: any, element: any) => {
            const href = $(element).attr('href') || ''
            // Chapter URL format: /manga/<mangaId>/<chapterId>
            const match = href.match(/\/manga\/[^/]+\/([^/?#]+)$/)
            const chapterId = match ? match[1] : ''

            if (!chapterId || seen.has(chapterId)) return
            seen.add(chapterId)

            const nameEl = $('h4', element).first()
            const name = nameEl.text().trim() || `ตอนที่ ${chapterId}`

            // Parse chapter number
            let chapNum = 0
            const numMatch = name.match(/ตอนที่\s*([\d.]+)/i) || chapterId.match(/^([\d.]+)/)
            if (numMatch && numMatch[1]) {
                chapNum = parseFloat(numMatch[1])
            }

            // Parse relative date from <p>
            const dateStr = $('p', element).first().text().trim()
            const time = parseDate(dateStr)

            chapters.push(
                App.createChapter({
                    id: chapterId,
                    chapNum: isNaN(chapNum) ? 0 : chapNum,
                    name,
                    time,
                    langCode: '🇹🇭'
                })
            )
        })

        return chapters
    }

    /**
     * Extracts total pages from pagination nav in chapter list
     */
    static parseMaxChapterPage($: any): number {
        let maxPage = 1
        $('nav a[href*="page="]').each((_: any, el: any) => {
            const href = $(el).attr('href') || ''
            const m = href.match(/page=(\d+)/)
            if (m && m[1]) {
                const p = parseInt(m[1], 10)
                if (p > maxPage) maxPage = p
            }
        })
        return maxPage
    }

    /**
     * Parses pages / images of a chapter reader
     */
    static parseChapterDetails($: any, mangaId: string, chapterId: string): ChapterDetails {
        const pages: string[] = []
        const seen = new Set<string>()

        $('figure img, .lazy-wrap img, img[class*="w-full"]').each((_: any, element: any) => {
            const src = $(element).attr('src') || $(element).attr('data-src') || ''
            if (!src) return

            // Filter out icons, logos, avatars
            if (src.includes('logo') || src.includes('avatar') || src.includes('icon')) return

            const cleanImg = normalizeUrl(src)
            if (!seen.has(cleanImg)) {
                seen.add(cleanImg)
                pages.push(cleanImg)
            }
        })

        return App.createChapterDetails({
            id: chapterId,
            mangaId,
            pages
        })
    }
}
