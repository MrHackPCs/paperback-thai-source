# PaperBack Thai Source 📱📖

Custom repository for the **[Paperback](https://paperback.moe)** iOS manga reader app containing high quality Thai manga sources.

[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-Active-brightgreen)](https://mrhackpcs.github.io/paperback-thai-source/)
[![Sources](https://img.shields.io/badge/Sources-8%20Active-blue)](https://mrhackpcs.github.io/paperback-thai-source/versioning.json)
[![Paperback Compatibility](https://img.shields.io/badge/Paperback-v0.8%20%7C%20v0.9-orange)](https://paperback.moe)

---

## 📚 Included Sources (8 Sources)

| Source | Website | Status | Description |
| :--- | :--- | :--- | :--- |
| **WhyToon (.com)** | `https://whytoon.com` | ✅ Active (New) | Online BL (Boys Love) manhwa & Thai translation webtoons (Next.js / tRPC) |
| **WhyToon (.net)** | `https://whytoon.net` | ✅ Active | Online BL (Boys Love) manhwa & Thai translation webtoons |
| **MangaBlackCat** | `https://mangablackcat.com` | ✅ Active | High-speed Thai manga & manhwa reader with full chapter archive |
| **Snap-Manga** | `https://www.snap-manga.com` | ✅ Active | Thai translation manga & manhwa |
| **Flash-Manga** | `https://www.flash-manga.net` | ✅ Active | Thai translation manga catalog |
| **MangaKimi** | `https://www.mangakimi.com` | ✅ Active | High speed Thai manga & manhwa |
| **NekoPost** | `https://www.nekopost.net/manga` | ✅ Active | Thai manga community & fan translations |
| **Chibi-Manga** | `https://chibi-manga.com` | ✅ Active | Thai translation & popular manhwa |

---

## 🚀 How to Add to Paperback on iPhone / iPad

1. Open the **Paperback** app on your iOS device.
2. Go to **Settings** (⚙️) > **External Repositories**.
3. Tap **Add Repository** and enter:
   ```text
   https://mrhackpcs.github.io/paperback-thai-source/
   ```
4. Tap **Save**.
5. Install your favorite sources and enjoy reading! 🎉

---

## ⚡ Key Features & Architecture

* **Universal Paperback Compatibility**: Full support for both Paperback **v0.8** and **v0.9** schemas in `versioning.json`.
* **Zero Runtime Dependencies**: `@paperback/types` and `cheerio` are bundled directly into standalone IIFE modules without requiring external polyfills on JavaScriptCore.
* **Cloudflare Bypass Support**: Embedded realistic mobile Safari user-agent and referer headers for protected endpoints.
* **Direct High-Res Images**: Resolves clean, uncompressed CDN images for smooth and reliable reading.

---

## 📝 Recent Updates & Changelog

### 2026-11-11
* 🆕 **Added WhyToon Source** (`v1.0.0`):
  - Full support for [whytoon.com](https://whytoon.com/) (and active mirror `whytoon.net`).
  - **Homepage Sections**: อัปเดตล่าสุด (Latest Updates), ฮิตยอดนิยม (Hot / Popular), & ท็อป BL (Top Boys Love slider).
  - **Search**: Fast keyword search via `/search/manga?keyword=...`.
  - **Chapter List & Reader**: Direct chapter parsing and clean high-resolution webp image reader extraction.
  - **Cloudflare Bypass**: Implemented mobile Safari request headers.
* 📦 Verified and rebuilt all 7 sources with sandboxed simulation tests in Node.js `vm.createContext`.

### 2026-09-28
* 🆕 **Added MangaBlackCat Source** (`v1.0.0`):
  - Full support for [mangablackcat.com](https://mangablackcat.com/).
  - **Homepage Sections**: อัปเดตล่าสุด (Latest Updates) & ยอดนิยม (Popular Manga).
  - **Search**: Integrated search by keyword and title query.
  - **Multi-page Chapters**: Automated chapter pagination crawling to fetch full chapter backlogs.
  - **CDN Reader**: Direct high-speed CDN image extraction.
* 📦 Verified and rebuilt all 6 sources with sandboxed simulation tests in Node.js `vm.createContext`.
* 🌐 Deployed updated bundles to GitHub Pages (`gh-pages`).
