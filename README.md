# PaperBack Thai Source 📱📖

Custom repository for the **[Paperback](https://paperback.moe)** iOS manga reader app containing Thai manga sources — supporting **both Paperback 0.9 and Paperback 0.8**.

[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-Active-brightgreen)](https://mrhackpcs.github.io/paperback-thai-source/)
[![Sources](https://img.shields.io/badge/Sources-8%20Active-blue)](https://mrhackpcs.github.io/paperback-thai-source/versioning.json)
[![Paperback Compatibility](https://img.shields.io/badge/Paperback-v0.8%20%7C%20v0.9-orange)](https://paperback.moe)

---

## 📚 Included Sources (8 Sources)

| Source | Website | Version | Description |
| :--- | :--- | :--- | :--- |
| **WhyToon (.com)** | `https://whytoon.com` | `1.1.0` | Online BL (Boys Love) manhwa & Thai translation webtoons (Next.js / tRPC) |
| **WhyToon (.net)** | `https://whytoon.net` | `1.1.0` | Online BL (Boys Love) manhwa & Thai translation webtoons |
| **MangaBlackCat** | `https://mangablackcat.com` | `1.1.0` | High-speed Thai manga & manhwa reader with full chapter archive |
| **Snap-Manga** | `https://www.snap-manga.com` | `1.1.0` | Thai translation manga & manhwa |
| **Flash-Manga** | `https://www.flash-manga.net` | `1.1.0` | Thai translation manga catalog |
| **MangaKimi** | `https://www.mangakimi.com` | `1.1.0` | High speed Thai manga & manhwa |
| **NekoPost** | `https://www.nekopost.net/manga` | `1.1.0` | Thai manga community & fan translations |
| **Chibi-Manga** | `https://chibi-manga.com` | `1.1.0` | Thai translation & popular manhwa |

---

## 🚀 How to Add to Paperback on iPhone / iPad

### Paperback 0.9 (Recommended / App Store latest)
1. Open **Paperback 0.9** on your iOS device.
2. Go to **Settings** (⚙️) > **Repositories** > **Add Repository**.
3. Enter either URL:
   ```text
   https://mrhackpcs.github.io/paperback-thai-source/
   ```
   or explicitly:
   ```text
   https://mrhackpcs.github.io/paperback-thai-source/0.9/
   ```
4. Save and install your sources!

### Paperback 0.8 (Legacy)
1. Open **Paperback 0.8** on your iOS device.
2. Go to **Settings** (⚙️) > **External Repositories** > **Add Repository**.
3. Enter:
   ```text
   https://mrhackpcs.github.io/paperback-thai-source/0.8/
   ```
4. Save and install your sources!

---

## ⚡ Architecture

* **Single Source of Truth, Dual Output (`0.8` + `0.9`)**:
  - `src/<SourceId>/` holds the shared scraping/parsing logic for all 8 sources.
  - `src/paperback09Adapter.ts` adapts every source natively to the Paperback 0.9 runtime (`Application`, `DiscoverSectionProviding`, `SearchResultsProviding`, `ChapterProviding`, `CloudflareBypassRequestProviding`, cookie storage, and `CloudflareError`).
  - `build.js` compiles:
    - **Paperback 0.9** (`@paperback/types` `1.0.0-alpha.95`, `index.js`, `info.json`, `static/icon.png`, `contentRating: "SAFE"`, `capabilities: [1, 4, 16, 64]`) into `public/` and `public/0.9/`.
    - **Paperback 0.8** (`@paperback/types` `0.8.7`, `source.js`, `icon.png`, `contentRating: "EVERYONE"`, `intents: 21`) into `public/0.8/`.
* **Build & Verify**:
  ```bash
  npm run build
  npm test
  ```

---

## 📝 Recent Updates & Changelog

### 2026-12-28
* 🚀 **Full Paperback 0.9 + 0.8 Dual Support (`v1.1.0` for all 8 sources)**:
  - Added native Paperback 0.9 (`1.0.0-alpha.95`) runtime adapter (`src/paperback09Adapter.ts`) supporting `Application.scheduleRequest`, `DiscoverSectionProviding`, `SearchResultsProviding`, `ChapterProviding`, persistent cookie store, and `CloudflareError` / `cloudflareBypassCompleted`.
  - Updated `build.js` to emit proper 0.9 bundles (`index.js`, `info.json`, `static/icon.png`, `versioning.json`) at `/` and `/0.9/`, and proper 0.8 bundles (`source.js`, `icon.png`, `versioning.json`) at `/0.8/`.
  - Updated `test_simulation.js` to validate both 0.8 (`App`) and 0.9 (`Application`) sandboxes across all 8 sources.
