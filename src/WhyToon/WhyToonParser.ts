import {
    Chapter,
    ChapterDetails,
    MangaTile,
    SourceManga,
    Tag,
    TagSection
} from '@paperback/types'
import { WHYTOON_DOMAIN, normalizeUrl, parseDate } from './WhyToonHelper'

export class WhyToonParser {

    /**
     * Parses manga cards into MangaTiles
     */
    static parseMangaTiles($: any): MangaTile[] {
        const tiles: MangaTile[] = []
        const seen = new Set<string>()

        // 1. Primary grid cards (.recentCard)
        $('.recentCard').each((_: any, element: any) => {
            const mainLink = $(element).find('a[href*="/manga/"]').first()
            const href = mainLink.attr('href') || ''
            const idMatch = href.match(/\/manga\/([^/?#]+)$/)
            const id = idMatch ? decodeURIComponent(idMatch[1]) : ''

            if (!id || seen.has(id)) return
            seen.add(id)

            const imgTag = $(element).find('img').first()
            const image = imgTag.attr('data-original') || imgTag.attr('src') || ''
            const title = mainLink.attr('title') || $(element).find('p.font-semibold, p.font-haffer').first().text().trim() || id
            const subtitle = $(element).find('a[href*="/chapter-"] p').first().text().trim() || undefined

            tiles.push(
                App.createMangaTile({
                    id,
                    image: normalizeUrl(image),
                    title: App.createIconText({ text: title }),
                    subtitleText: subtitle ? App.createIconText({ text: subtitle }) : undefined
                })
            )
        })

        // 2. Slider / other listing cards
        $('a[href*="/manga/"]').each((_: any, element: any) => {
            const href = $(element).attr('href') || ''
            if (href.includes('/chapter-')) return

            const idMatch = href.match(/\/manga\/([^/?#]+)$/)
            const id = idMatch ? decodeURIComponent(idMatch[1]) : ''

            if (!id || seen.has(id)) return

            const imgTag = $(element).find('img').first()
            if (imgTag.length === 0) return

            seen.add(id)
            const image = imgTag.attr('data-original') || imgTag.attr('src') || ''
            const title = $(element).attr('title') || imgTag.attr('alt')?.trim() || $(element).find('p').first().text().trim() || id

            tiles.push(
                App.createMangaTile({
                    id,
                    image: normalizeUrl(image),
                    title: App.createIconText({ text: title })
                })
            )
        })

        return tiles
    }

    /**
     * Parses the detailed info of a manga title
     */
    static parseMangaDetails($: any, mangaId: string): SourceManga {
        // Try JSON-LD first for structured metadata
        let ldJson: any = null
        $('script[type="application/ld+json"]').each((_: any, el: any) => {
            try {
                const parsed = JSON.parse($(el).html() || '{}')
                if (parsed['@type'] === 'ItemList' || parsed.name) {
                    ldJson = parsed
                }
            } catch (e) {}
        })

        const title = $('h1').first().text().trim() || $('meta[property="og:title"]').attr('content')?.replace(/ – whytoon$/i, '').trim() || mangaId

        const imgTag = $('img[src*="/covers/"], img[data-original*="/covers/"], .border.rounded-2xl, .shrink-0 img').first()
        const image = imgTag.attr('data-original') || imgTag.attr('src') || $('meta[property="og:image"]').attr('content') || ''

        let description = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || ''
        description = description.trim()

        // Status
        let status = 'Ongoing'
        const statusText = $('p:contains("สถานะ:"), span:contains("สถานะ:")').parent().text()
        if (statusText.includes('จบแล้ว') || statusText.includes('เสร็จสิ้น') || statusText.toLowerCase().includes('completed')) {
            status = 'Completed'
        }

        // Author
        let author: string | undefined = undefined
        const authorText = $('p:contains("ผู้แต่ง:"), span:contains("ผู้แต่ง:")').parent().text().replace(/ผู้แต่ง:\s*/, '').trim()
        if (authorText && !authorText.includes('กำลังอัปเดต') && !authorText.includes('ไม่ระบุ') && authorText.length > 0) {
            author = authorText
        }

        // Genres & Tags
        const tags: Tag[] = []
        const seenTags = new Set<string>()

        $('a[href*="/search/manga?genre="]').each((_: any, el: any) => {
            const label = $(el).text().trim()
            const href = $(el).attr('href') || ''
            const m = href.match(/genre=([^&]+)/)
            const id = m ? decodeURIComponent(m[1]) : label

            if (label && !seenTags.has(id)) {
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

        $('a[href*="/chapter-"]').each((_: any, element: any) => {
            const text = $(element).text().trim()
            // Ignore quick-navigation header buttons
            if (text.includes('อ่านตอนแรก') || text.includes('อ่านตอนล่าสุด')) {
                return
            }

            const href = $(element).attr('href') || ''
            // Chapter URL format: /manga/<mangaId>/<chapterId>
            const match = href.match(/\/manga\/[^/]+\/(chapter-[^/?#]+)$/)
            const chapterId = match ? match[1] : ''

            if (!chapterId || seen.has(chapterId)) return
            seen.add(chapterId)

            const nameEl = $(element).find('p.font-semibold').first()
            const name = nameEl.text().trim() || text || `ตอนที่ ${chapterId.replace('chapter-', '')}`

            // Parse chapter number
            let chapNum = 0
            const numMatch = name.match(/ตอนที่\s*([\d.]+)/i) || chapterId.match(/chapter-([\d.]+)/i)
            if (numMatch && numMatch[1]) {
                chapNum = parseFloat(numMatch[1])
            }

            // Parse relative date from text-lightgray
            const dateStr = $(element).find('p.text-lightgray').first().text().trim()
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
     * Parses pages / images of a chapter reader
     */
    static parseChapterDetails($: any, mangaId: string, chapterId: string): ChapterDetails {
        const pages: string[] = []
        const seen = new Set<string>()

        $('div.page-chapter img, img').each((_: any, element: any) => {
            const src = $(element).attr('src') || $(element).attr('data-original') || $(element).attr('data-src') || ''
            if (!src) return

            // Filter out icons, logos, error placeholders
            if (
                src.includes('logo') ||
                src.includes('avatar') ||
                src.includes('icon') ||
                src.includes('first.webp') ||
                src.includes('image-error')
            ) {
                return
            }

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
