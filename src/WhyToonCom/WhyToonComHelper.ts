export const WHYTOONCOM_DOMAIN = 'https://whytoon.com'
export const WHYTOONCOM_CDN = 'https://storage.whytoon.com'

/**
 * Normalizes cover and chapter image URLs for whytoon.com
 */
export function normalizeImageUrl(url: string | undefined): string {
    if (!url) return ''
    const trimmed = url.trim()
    if (!trimmed || trimmed.startsWith('data:')) {
        return ''
    }
    if (trimmed.startsWith('//')) {
        return `https:${trimmed}`
    }
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        return trimmed
    }
    if (trimmed.startsWith('/_mi/') || trimmed.startsWith('/logo')) {
        return `${WHYTOONCOM_DOMAIN}${trimmed}`
    }
    return `${WHYTOONCOM_CDN}/${trimmed.replace(/^\/+/, '')}`
}

/**
 * Extracts a JSON array associated with `key` from Next.js App Router RSC payload (`self.__next_f`)
 * or raw JSON in HTML without truncating on nested brackets or quoted characters.
 */
export function extractNextFJsonArray(html: string, key: string): any[] | null {
    const escapedMarker = `\\"${key}\\":[`
    const plainMarker = `"${key}":[`

    let isEscaped = true
    let idx = html.indexOf(escapedMarker)
    let startBracket = idx !== -1 ? idx + escapedMarker.length - 1 : -1

    if (idx === -1) {
        isEscaped = false
        idx = html.indexOf(plainMarker)
        startBracket = idx !== -1 ? idx + plainMarker.length - 1 : -1
    }

    if (startBracket === -1) {
        return null
    }

    // Balance brackets while respecting strings and escape sequences
    let depth = 0
    let inString = false
    let endBracket = -1

    if (isEscaped) {
        for (let i = startBracket; i < html.length; i++) {
            const ch = html[i]
            if (ch === '\\') {
                const next = html[i + 1]
                if (next === '"') {
                    inString = !inString
                    i++
                    continue
                }
                // Skip escaped backslash or control escape (\\, \n, \uXXXX, etc.)
                i++
                continue
            }
            if (!inString) {
                if (ch === '[') depth++
                else if (ch === ']') {
                    depth--
                    if (depth === 0) {
                        endBracket = i
                        break
                    }
                }
            }
        }
    } else {
        for (let i = startBracket; i < html.length; i++) {
            const ch = html[i]
            if (ch === '\\') {
                i++
                continue
            }
            if (ch === '"') {
                inString = !inString
                continue
            }
            if (!inString) {
                if (ch === '[') depth++
                else if (ch === ']') {
                    depth--
                    if (depth === 0) {
                        endBracket = i
                        break
                    }
                }
            }
        }
    }

    if (endBracket === -1) {
        return null
    }

    const rawSlice = html.slice(startBracket, endBracket + 1)
    try {
        if (isEscaped) {
            const decoded = JSON.parse(`"${rawSlice}"`)
            const parsed = JSON.parse(decoded)
            return Array.isArray(parsed) ? parsed : null
        }
        const parsed = JSON.parse(rawSlice)
        return Array.isArray(parsed) ? parsed : null
    } catch (e) {
        return null
    }
}

/**
 * Parses Next.js RSC dates (`$D2025-12-04T19:09:49.000Z`), ISO dates, or Thai relative strings
 */
export function parseWhyToonComDate(dateStr: string | undefined): Date {
    if (!dateStr) return new Date()
    let clean = dateStr.trim()
    if (clean.startsWith('$D')) {
        clean = clean.slice(2)
    }

    const parsed = new Date(clean)
    if (!isNaN(parsed.getTime())) {
        return parsed
    }

    const now = new Date()
    const thaiMatch = clean.match(/(\d+)\s*(วินาที|นาที|ชั่วโมง|วัน|สัปดาห์|เดือน|ปี)/)
    if (thaiMatch && thaiMatch[1] && thaiMatch[2]) {
        const value = parseInt(thaiMatch[1], 10)
        const unit = thaiMatch[2]
        if (unit.includes('วินาที')) return new Date(now.getTime() - value * 1000)
        if (unit.includes('นาที')) return new Date(now.getTime() - value * 60 * 1000)
        if (unit.includes('ชั่วโมง')) return new Date(now.getTime() - value * 60 * 60 * 1000)
        if (unit.includes('วัน')) return new Date(now.getTime() - value * 24 * 60 * 60 * 1000)
        if (unit.includes('สัปดาห์')) return new Date(now.getTime() - value * 7 * 24 * 60 * 60 * 1000)
        if (unit.includes('เดือน')) {
            const d = new Date(now)
            d.setMonth(d.getMonth() - value)
            return d
        }
        if (unit.includes('ปี')) {
            const d = new Date(now)
            d.setFullYear(d.getFullYear() - value)
            return d
        }
    }

    return now
}
