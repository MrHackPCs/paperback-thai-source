export const MANGA_BLACK_CAT_DOMAIN = 'https://mangablackcat.com'

/**
 * Normalizes URL by prepending base domain if relative
 */
export function normalizeUrl(url: string | undefined): string {
    if (!url) return ''
    if (url.startsWith('//')) {
        return `https:${url}`
    }
    if (url.startsWith('/')) {
        return `${MANGA_BLACK_CAT_DOMAIN}${url}`
    }
    return url
}

/**
 * Parses relative or absolute date strings into a JavaScript Date object
 */
export function parseDate(dateStr: string | undefined): Date {
    if (!dateStr) return new Date()
    const clean = dateStr.trim().toLowerCase()

    const now = new Date()

    // English relative: 5s ago, 8m ago, 10mins ago, 2h ago, 1d ago, 2w ago, 9mos ago, 1y ago
    const relMatch = clean.match(/^(\d+)\s*([a-z]+)(\s*ago)?$/)
    if (relMatch && relMatch[1] && relMatch[2]) {
        const value = parseInt(relMatch[1], 10)
        const unit = relMatch[2]

        if (unit.startsWith('s')) {
            // seconds
            return new Date(now.getTime() - value * 1000)
        } else if (unit.startsWith('m') && !unit.startsWith('mo')) {
            // minutes
            return new Date(now.getTime() - value * 60 * 1000)
        } else if (unit.startsWith('h')) {
            // hours
            return new Date(now.getTime() - value * 60 * 60 * 1000)
        } else if (unit.startsWith('d')) {
            // days
            return new Date(now.getTime() - value * 24 * 60 * 60 * 1000)
        } else if (unit.startsWith('w')) {
            // weeks
            return new Date(now.getTime() - value * 7 * 24 * 60 * 60 * 1000)
        } else if (unit.startsWith('mo')) {
            // months
            const d = new Date(now)
            d.setMonth(d.getMonth() - value)
            return d
        } else if (unit.startsWith('y')) {
            // years
            const d = new Date(now)
            d.setFullYear(d.getFullYear() - value)
            return d
        }
    }

    // Thai relative: นาทีที่แล้ว, ชั่วโมงที่แล้ว, วันที่แล้ว, สัปดาห์ที่แล้ว, เดือนที่แล้ว
    const thaiMatch = clean.match(/^(\d+)\s*(วินาที|นาที|ชั่วโมง|วัน|สัปดาห์|เดือน|ปี)/)
    if (thaiMatch && thaiMatch[1] && thaiMatch[2]) {
        const value = parseInt(thaiMatch[1], 10)
        const unit = thaiMatch[2]

        if (unit.includes('วินาที')) {
            return new Date(now.getTime() - value * 1000)
        } else if (unit.includes('นาที')) {
            return new Date(now.getTime() - value * 60 * 1000)
        } else if (unit.includes('ชั่วโมง')) {
            return new Date(now.getTime() - value * 60 * 60 * 1000)
        } else if (unit.includes('วัน')) {
            return new Date(now.getTime() - value * 24 * 60 * 60 * 1000)
        } else if (unit.includes('สัปดาห์')) {
            return new Date(now.getTime() - value * 7 * 24 * 60 * 60 * 1000)
        } else if (unit.includes('เดือน')) {
            const d = new Date(now)
            d.setMonth(d.getMonth() - value)
            return d
        } else if (unit.includes('ปี')) {
            const d = new Date(now)
            d.setFullYear(d.getFullYear() - value)
            return d
        }
    }

    // Try standard Date parse
    const parsed = new Date(clean)
    if (!isNaN(parsed.getTime())) {
        return parsed
    }

    return now
}
