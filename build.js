const fs = require('fs')
const path = require('path')
const esbuild = require('esbuild')

const PB08_VERSION = '0.8.7'
const PB09_VERSION = '1.0.0-alpha.95'

// Paperback 0.9 SourceIntents:
// CHAPTER_PROVIDING (1), DISCOVER_SECTION_PROVIDING (4),
// CLOUDFLARE_BYPASS_PROVIDING (16), SEARCH_RESULT_PROVIDING (64)
const PB09_CAPABILITIES = [1, 4, 16, 64]
const PB08_INTENTS = 21 // MANGA_CHAPTERS (1) | HOMEPAGE_SECTIONS (4) | CLOUDFLARE_BYPASS_REQUIRED (16)

const SOURCES = [
    {
        id: 'SnapManga',
        name: 'Snap-Manga',
        description: 'Extension that pulls manga from snap-manga.com (Thai translation)',
        websiteBaseURL: 'https://www.snap-manga.com',
        version: '1.1.1',
        contentRating08: 'EVERYONE',
        contentRating09: 'SAFE',
        tags08: [{ text: 'Thai', type: 'default' }],
        badges09: [{ label: 'Thai', textColor: '#FFFFFF', backgroundColor: '#4A90E2' }]
    },
    {
        id: 'FlashManga',
        name: 'Flash-Manga',
        description: 'Extension that pulls manga from flash-manga.net (Thai translation)',
        websiteBaseURL: 'https://www.flash-manga.net',
        version: '1.1.1',
        contentRating08: 'EVERYONE',
        contentRating09: 'SAFE',
        tags08: [{ text: 'Thai', type: 'default' }],
        badges09: [{ label: 'Thai', textColor: '#FFFFFF', backgroundColor: '#4A90E2' }]
    },
    {
        id: 'MangaKimi',
        name: 'MangaKimi',
        description: 'Extension that pulls manga from mangakimi.com (Thai translation)',
        websiteBaseURL: 'https://www.mangakimi.com',
        version: '1.1.1',
        contentRating08: 'EVERYONE',
        contentRating09: 'SAFE',
        tags08: [{ text: 'Thai', type: 'default' }],
        badges09: [{ label: 'Thai', textColor: '#FFFFFF', backgroundColor: '#4A90E2' }]
    },
    {
        id: 'NekoPost',
        name: 'NekoPost',
        description: 'Extension that pulls manga from nekopost.net/manga (Thai translation & community)',
        websiteBaseURL: 'https://www.nekopost.net/manga',
        version: '1.1.1',
        contentRating08: 'EVERYONE',
        contentRating09: 'SAFE',
        tags08: [{ text: 'Thai', type: 'default' }],
        badges09: [{ label: 'Thai', textColor: '#FFFFFF', backgroundColor: '#4A90E2' }]
    },
    {
        id: 'ChibiManga',
        name: 'Chibi-Manga',
        description: 'Extension that pulls manga from chibi-manga.com (Thai translation)',
        websiteBaseURL: 'https://chibi-manga.com',
        version: '1.1.1',
        contentRating08: 'EVERYONE',
        contentRating09: 'SAFE',
        tags08: [{ text: 'Thai', type: 'default' }],
        badges09: [{ label: 'Thai', textColor: '#FFFFFF', backgroundColor: '#4A90E2' }]
    },
    {
        id: 'MangaBlackCat',
        name: 'MangaBlackCat',
        description: 'Extension that pulls manga from mangablackcat.com (Thai translation)',
        websiteBaseURL: 'https://mangablackcat.com',
        version: '1.1.1',
        contentRating08: 'EVERYONE',
        contentRating09: 'SAFE',
        tags08: [{ text: 'Thai', type: 'default' }],
        badges09: [{ label: 'Thai', textColor: '#FFFFFF', backgroundColor: '#4A90E2' }]
    },
    {
        id: 'WhyToon',
        name: 'WhyToon (.net)',
        description: 'Extension that pulls manga from whytoon.net (Thai translation & BL manhwa)',
        websiteBaseURL: 'https://whytoon.net',
        version: '1.1.1',
        contentRating08: 'EVERYONE',
        contentRating09: 'SAFE',
        tags08: [
            { text: 'Thai', type: 'default' },
            { text: 'BL', type: 'default' }
        ],
        badges09: [
            { label: 'Thai', textColor: '#FFFFFF', backgroundColor: '#4A90E2' },
            { label: 'BL', textColor: '#FFFFFF', backgroundColor: '#E91E63' }
        ]
    },
    {
        id: 'WhyToonCom',
        name: 'WhyToon (.com)',
        description: 'Extension that pulls manga from whytoon.com (Thai translation & BL manhwa)',
        websiteBaseURL: 'https://whytoon.com',
        version: '1.1.1',
        contentRating08: 'EVERYONE',
        contentRating09: 'SAFE',
        tags08: [
            { text: 'Thai', type: 'default' },
            { text: 'BL', type: 'default' }
        ],
        badges09: [
            { label: 'Thai', textColor: '#FFFFFF', backgroundColor: '#4A90E2' },
            { label: 'BL', textColor: '#FFFFFF', backgroundColor: '#E91E63' }
        ]
    }
]

function toSourceMeta09(s) {
    return {
        id: s.id,
        name: s.name,
        description: s.description,
        version: s.version,
        icon: 'icon.png',
        language: 'th',
        contentRating: s.contentRating09,
        badges: s.badges09,
        capabilities: PB09_CAPABILITIES,
        developers: [
            {
                name: 'Paperback Community',
                github: 'https://github.com/MrHackPCs'
            }
        ]
    }
}

function toSourceMeta08(s) {
    return {
        id: s.id,
        name: s.name,
        author: 'Paperback Community',
        desc: s.description,
        website: 'https://github.com/MrHackPCs',
        contentRating: s.contentRating08,
        version: s.version,
        icon: 'icon.png',
        tags: s.tags08,
        websiteBaseURL: s.websiteBaseURL,
        intents: PB08_INTENTS
    }
}

function renderHomepageHtml(mode) {
    const is09 = mode === '0.9'
    const iconExpr = is09
        ? '`${baseUrl}/${source.id}/static/${source.icon}`'
        : '`${baseUrl}/${source.id}/${source.icon}`'
    const descExpr = is09 ? 'source.description' : 'source.desc'
    const otherHref = is09 ? '../0.8/' : '../0.9/'
    const rootOtherHref = is09 ? './0.8/' : './0.9/'
    const switchLabel = is09 ? 'Switch to Paperback 0.8' : 'Switch to Paperback 0.9'
    const versionBadge = is09 ? 'Paperback 0.9' : 'Paperback 0.8'

    return `<!doctype html>
<html lang="en">
  <head>
    <meta name="robots" content="noindex" />
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" href="https://paperback.moe/pb-logo.svg" />
    <title>PaperBack Thai Source (${mode})</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
    <script src="https://unpkg.com/@tailwindcss/browser@4"></script>
    <script defer src="https://cdn.jsdelivr.net/npm/alpinejs@3.x.x/dist/cdn.min.js"></script>
  </head>
  <body class="bg-[#1b1b1f] text-gray-200 font-[Inter] p-4 md:p-8 lg:p-12 text-center" x-data="repositoryData()" x-init="await initialize()">
    <div class="container mx-auto max-w-7xl">
      <header class="flex flex-col items-center relative mt-4">
        <div class="relative z-10">
          <img class="md:max-h-28 max-h-20 rounded-lg" src="https://paperback.moe/pb-logo.svg" alt="Repository logo" />
        </div>
        <h1 x-show="repository" x-text="repository?.name" class="text-xl mt-4 md:text-3xl font-bold"></h1>
        <p x-show="repository" x-text="repository?.description" class="mt-2 text-center text-gray-400 max-w-2xl"></p>
        <div class="mt-4 flex flex-wrap justify-center gap-3" x-show="repository">
          <a class="inline-block leading-7 py-2 px-5 text-white bg-[#f64b4b] border-b border-red-700 rounded-full transition-colors duration-100 hover:bg-[#f46565] hover:cursor-pointer font-medium" @click="addToPaperback()">
            Add Repository to ${versionBadge}
          </a>
          <a :href="switchUrl" class="inline-block leading-7 py-2 px-5 text-gray-200 bg-zinc-800 border border-zinc-700 rounded-full transition-colors duration-100 hover:bg-zinc-700 font-medium">
            ${switchLabel}
          </a>
        </div>
      </header>

      <div class="mx-auto text-left">
        <div x-show="error" class="bg-red-500 text-white p-4 rounded-lg mt-6 text-center">
          <p class="font-bold">Error loading repository data</p>
          <p x-text="error" class="mt-2"></p>
          <button @click="initialize()" class="mt-2 bg-white text-red-500 px-4 py-1 rounded-lg">Retry</button>
        </div>

        <div class="mt-6 space-y-4" x-show="!error">
          <div x-show="repository" class="relative">
            <input type="text" x-model="searchTerm" placeholder="Search sources..." class="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#5478db]" />
          </div>

          <div x-show="repository" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <template x-for="source in filteredSources" :key="source.id">
              <div @click="toggleSource(source.id)" class="bg-zinc-800 rounded-lg shadow-lg overflow-hidden hover:cursor-pointer transition-all duration-200 p-4" :class="selectedSources.has(source.id) ? 'ring-2 ring-[#5478db]' : ''" tabindex="0">
                <div class="flex items-center justify-between">
                  <div class="flex items-center space-x-3">
                    <img :src="${iconExpr}" :alt="source.name + ' icon'" class="w-12 h-12 rounded-full" loading="lazy" onerror="this.src='https://paperback.moe/pb-placeholder.png';this.onerror=''" />
                    <div>
                      <h3 class="text-lg font-semibold text-gray-200" x-text="source.name"></h3>
                      <span class="text-sm text-gray-400" x-text="'v' + source.version"></span>
                    </div>
                  </div>
                  <span class="px-2 py-1 rounded text-xs font-semibold" :class="getContentRatingClass(source.contentRating)" x-text="source.contentRating"></span>
                </div>
                <p class="text-gray-300 text-sm mt-3 mb-3 line-clamp-2 min-h-[2.5rem]" x-text="${descExpr}"></p>
                <div class="flex flex-wrap gap-2">
                  <template x-for="badge in (source.badges || source.tags || [])" :key="badge.label || badge.text">
                    <span class="px-2 py-0.5 rounded text-xs font-medium bg-[#4A90E2] text-white" :style="badge.backgroundColor ? 'background-color:' + badge.backgroundColor + ';color:' + (badge.textColor || '#fff') : ''" x-text="badge.label || badge.text"></span>
                  </template>
                </div>
                <span x-show="selectedSources.has(source.id)" class="text-[#5478db] text-xs block mt-2">• Selected</span>
              </div>
            </template>
          </div>
        </div>
      </div>
    </div>

    <footer class="mt-8 text-center text-sm text-gray-400" x-show="buildInfo?.builtWith">
      <p>Paperback Toolchain: <span x-text="buildInfo?.builtWith?.toolchain"></span> · Types: <span x-text="buildInfo?.builtWith?.types"></span></p>
      <p class="mt-1">Build Time: <span x-text="buildInfo?.buildTime ? new Date(buildInfo.buildTime).toLocaleString() : ''"></span></p>
    </footer>

    <div x-show="selectedSources.size > 0" class="fixed bottom-6 right-6 z-50">
      <button @click="installSelectedSources()" class="py-3 px-6 bg-[#f64b4b] text-white rounded-full hover:bg-[#f46565] shadow-lg hover:cursor-pointer flex items-center space-x-2">
        <span>Install</span>
        <span class="bg-white/25 px-2 py-0.5 rounded-full text-sm" x-text="selectedSources.size"></span>
      </button>
    </div>
  </body>
  <script>
    document.addEventListener('alpine:init', () => {
      Alpine.data('repositoryData', () => ({
        baseUrl: window.location.toString().replace(/index\\.html$/, '').replace(/\\/$/, ''),
        switchUrl: /\\/(0\\.8|0\\.9)(\\/|$)/.test(window.location.pathname) ? '${otherHref}' : '${rootOtherHref}',
        repository: null,
        sources: [],
        selectedSources: new Set(),
        buildInfo: null,
        searchTerm: '',
        error: null,
        get filteredSources() {
          const q = this.searchTerm.toLowerCase()
          return this.sources.filter((s) =>
            (s.name || '').toLowerCase().includes(q) ||
            (s.description || s.desc || '').toLowerCase().includes(q)
          )
        },
        async initialize() {
          try {
            this.error = null
            const res = await fetch(this.baseUrl + '/versioning.json')
            if (!res.ok) throw new Error('Failed to load repository data (' + res.status + ')')
            const json = await res.json()
            this.repository = json.repository || { name: 'PaperBack Thai Source (${mode})', description: 'Thai manga sources for Paperback ${mode}' }
            this.sources = json.sources || []
            this.buildInfo = { buildTime: json.buildTime, builtWith: json.builtWith }
            document.title = this.repository.name
          } catch (err) {
            this.error = err.message || 'Failed to load repository data'
          }
        },
        getContentRatingClass(rating) {
          const r = (rating || '').toUpperCase()
          if (r === 'MATURE') return 'bg-yellow-500 text-yellow-900'
          if (r === 'ADULT') return 'bg-red-500 text-red-100'
          return 'bg-green-500 text-green-100'
        },
        toggleSource(id) {
          if (this.selectedSources.has(id)) this.selectedSources.delete(id)
          else this.selectedSources.add(id)
        },
        installSelectedSources() {
          const list = Array.from(this.selectedSources).map((id) => [id, this.baseUrl])
          window.location.href = 'paperback://installExtensions?data=' + btoa(JSON.stringify(list))
        },
        addToPaperback() {
          window.location.href = 'paperback://addRepo?displayName=' + encodeURIComponent(this.repository.name) + '&url=' + encodeURIComponent(this.baseUrl)
        }
      }))
    })
  </script>
</html>`
}

async function buildSource08(source, v8SourceDir) {
    const footerCode = `
this.Sources = _Sources;
if (typeof exports === 'object' && typeof module !== 'undefined') {
    module.exports.Sources = this.Sources;
    module.exports.${source.id} = _Sources.${source.id};
    module.exports.${source.id}Info = _Sources.${source.id}Info;
}
if (typeof globalThis !== 'undefined') {
    globalThis.Sources = _Sources;
    globalThis.${source.id} = _Sources.${source.id};
    globalThis.${source.id}Info = _Sources.${source.id}Info;
}
`
    await esbuild.build({
        entryPoints: [path.join(__dirname, 'src', source.id, `${source.id}.ts`)],
        bundle: true,
        outfile: path.join(v8SourceDir, 'source.js'),
        format: 'iife',
        globalName: '_Sources',
        platform: 'browser',
        target: 'es2020',
        sourcemap: false,
        footer: { js: footerCode }
    })

    fs.copyFileSync(path.join(v8SourceDir, 'source.js'), path.join(v8SourceDir, 'index.js'))
}

async function buildSource09(source, outDirs) {
    // Import adapter FIRST so globalThis.App shim is installed before the 0.8 source module runs.
    const entryContents = `
import { createPaperback09Extension, Paperback09Adapter } from './src/paperback09Adapter'
import { ${source.id} as LegacySource, ${source.id}Info as LegacyInfo } from './src/${source.id}/${source.id}'

export const ${source.id} = createPaperback09Extension(LegacySource, LegacyInfo)
export const ${source.id}Extension = Paperback09Adapter
`
    const primaryOut = path.join(outDirs[0], 'index.js')
    await esbuild.build({
        stdin: {
            contents: entryContents,
            resolveDir: __dirname,
            loader: 'ts',
            sourcefile: `${source.id}.09.entry.ts`
        },
        bundle: true,
        minify: true,
        outfile: primaryOut,
        format: 'iife',
        globalName: 'source',
        platform: 'browser',
        target: 'es2020',
        sourcemap: false
    })

    const infoJson = JSON.stringify(toSourceMeta09(source))
    for (let i = 0; i < outDirs.length; i++) {
        const dir = outDirs[i]
        if (i > 0) {
            fs.copyFileSync(primaryOut, path.join(dir, 'index.js'))
        }
        fs.writeFileSync(path.join(dir, 'info.json'), infoJson)
    }
}

async function build() {
    console.log(`🚀 Building ${SOURCES.length}-Source Paperback Repository (v0.8 + v0.9)...`)

    const distDir = path.join(__dirname, 'public')
    const v9Dir = path.join(distDir, '0.9')
    const v8Dir = path.join(distDir, '0.8')

    if (fs.existsSync(distDir)) {
        fs.rmSync(distDir, { recursive: true, force: true })
    }
    fs.mkdirSync(distDir, { recursive: true })
    fs.mkdirSync(v9Dir, { recursive: true })
    fs.mkdirSync(v8Dir, { recursive: true })

    for (const dir of [distDir, v9Dir, v8Dir]) {
        fs.writeFileSync(path.join(dir, '.nojekyll'), '')
    }

    const repoIcon = path.join(__dirname, 'src', 'SnapManga', 'icon.png')
    if (fs.existsSync(repoIcon)) {
        for (const dir of [distDir, v9Dir, v8Dir]) {
            fs.copyFileSync(repoIcon, path.join(dir, 'icon.png'))
        }
    }

    for (const source of SOURCES) {
        console.log(`\n📦 Bundling ${source.name} (v${source.version})...`)
        const rootSourceDir = path.join(distDir, source.id)
        const v9SourceDir = path.join(v9Dir, source.id)
        const v8SourceDir = path.join(v8Dir, source.id)

        fs.mkdirSync(path.join(rootSourceDir, 'static'), { recursive: true })
        fs.mkdirSync(path.join(v9SourceDir, 'static'), { recursive: true })
        fs.mkdirSync(v8SourceDir, { recursive: true })

        await buildSource08(source, v8SourceDir)
        await buildSource09(source, [v9SourceDir, rootSourceDir])

        const iconSrc = path.join(__dirname, 'src', source.id, 'icon.png')
        if (fs.existsSync(iconSrc)) {
            fs.copyFileSync(iconSrc, path.join(v8SourceDir, 'icon.png'))
            fs.copyFileSync(iconSrc, path.join(v9SourceDir, 'icon.png'))
            fs.copyFileSync(iconSrc, path.join(v9SourceDir, 'static', 'icon.png'))
            fs.copyFileSync(iconSrc, path.join(rootSourceDir, 'icon.png'))
            fs.copyFileSync(iconSrc, path.join(rootSourceDir, 'static', 'icon.png'))
        }
        console.log(`✔ Bundled ${source.name} for 0.8 and 0.9`)
    }

    const buildTime = new Date().toISOString()

    // Paperback 0.9 versioning.json (hosted at / and /0.9/)
    const versioning09 = {
        buildTime,
        builtWith: {
            toolchain: PB09_VERSION,
            types: PB09_VERSION
        },
        repository: {
            name: 'PaperBack Thai Source (0.9)',
            description: 'PaperBack Thai Source — Paperback 0.9 extensions for Thai manga (Snap-Manga, Flash-Manga, MangaKimi, NekoPost, Chibi-Manga, MangaBlackCat, WhyToon .net & WhyToon .com)!'
        },
        sources: SOURCES.map(toSourceMeta09)
    }

    // Paperback 0.8 versioning.json (hosted at /0.8/)
    const versioning08 = {
        buildTime,
        builtWith: {
            toolchain: PB08_VERSION,
            types: PB08_VERSION
        },
        repository: {
            name: 'PaperBack Thai Source (0.8)',
            description: 'PaperBack Thai Source — Paperback 0.8 extensions for Thai manga (8 sources)'
        },
        sources: SOURCES.map(toSourceMeta08)
    }

    const json09 = JSON.stringify(versioning09, null, 2)
    const json08 = JSON.stringify(versioning08, null, 2)

    fs.writeFileSync(path.join(distDir, 'versioning.json'), json09)
    fs.writeFileSync(path.join(v9Dir, 'versioning.json'), json09)
    fs.writeFileSync(path.join(v8Dir, 'versioning.json'), json08)

    const html09 = renderHomepageHtml('0.9')
    const html08 = renderHomepageHtml('0.8')

    fs.writeFileSync(path.join(distDir, 'index.html'), html09)
    fs.writeFileSync(path.join(v9Dir, 'index.html'), html09)
    fs.writeFileSync(path.join(v8Dir, 'index.html'), html08)

    console.log(`\n✔ Generated 0.9 versioning.json (${PB09_VERSION}) at / and /0.9/`)
    console.log(`✔ Generated 0.8 versioning.json (${PB08_VERSION}) at /0.8/`)
    console.log(`\n🎉 ${SOURCES.length}-Source dual-version (0.8 + 0.9) build complete!`)
}

build().catch((err) => {
    console.error(err)
    process.exit(1)
})
