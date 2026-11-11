export const WHYTOON_DOMAIN = 'https://whytoon.net'
export const WHYTOON_ALT_DOMAIN = 'https://whytoon.com'

/**
 * Normalizes URL by prepending base domain if relative
 */
export function normalizeUrl(url: string | undefined): string {
    if (!url) return ''
    if (url.startsWith('//')) {
        return `https:${url}`
    }
    if (url.startsWith('/')) {
        return `${WHYTOON_DOMAIN}${url}`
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

    // English relative: 1 weeks, 3 weeks, 2 days ago, 1 month, etc.
    const engMatch = clean.match(/^(\d+)\s*([a-z]+)/)
    if (engMatch && engMatch[1] && engMatch[2]) {
        const value = parseInt(engMatch[1], 10)
        const unit = engMatch[2]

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

    // Thai relative: วินาที, นาที, ชั่วโมง, วัน, สัปดาห์, เดือน, ปี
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
