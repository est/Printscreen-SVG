# PrtSvg

A bookmarklet that archives the current web page as a single, self-contained SVG.
Built for reading and keeping, not printing: layout stays vector, text stays real
`<text>`, and images are inlined as data URIs.

- Site & install: **https://est.github.io/PrtSvg/**
- Demo page: **https://est.github.io/PrtSvg/demo.html**
- 中文说明：[README.zh-CN.md](README.zh-CN.md)

## Features

- **Whole page or region** — capture the full scrollable document, or drag a rectangle inside the current viewport.
- **Self-contained output** — embedded images and CSS backgrounds, source URL/time metadata (optional), and a root background rect (optional). No server, upload, account, or telemetry.
- **Keep links mode** — smaller files when you do not need offline images.
- **Real text + vector layout** — powered by [`dom-to-svg`](https://github.com/felixfbecker/dom-to-svg). Fonts are not embedded; text keeps `font-family` and falls back on the viewing machine.
- **Compact single modal** — all options on one screen, with Advanced options visually grouped. English by default, 中文 switchable.
- **Honest notes** — lists unsupported elements, cross-origin resources that could not be embedded, unloaded images, and very large files.
- **Local-only by design** — everything runs in the browser.

## Install

### From the site

1. Open **https://est.github.io/PrtSvg/** in Chrome or Edge (desktop).
2. Drag the **PrtSvg** button to your bookmarks bar.
3. Open any regular page and click the bookmark.

The bookmarklet is a tiny loader that imports the latest single-file bundle:

```js
javascript:(()=>{import("https://est.github.io/PrtSvg/loader.js").then(m=>m.run()).catch(e=>alert("PrtSvg: "+(e&&e.message||e)))})()
```

It calls `run()` on every click: an ES module is evaluated once per page, so the
loader invokes `m.run()` each time. The modal can be invoked again safely; the
previous session is closed first.

### Console fallback

Pages with a strict `Content-Security-Policy` can block bookmarklets. Open
DevTools → Console on the page and run:

```js
import("https://est.github.io/PrtSvg/loader.js").then(m=>m.run())
```

## Usage

1. Click **PrtSvg** on the page you want to archive.
2. Pick **Whole page** or **Region** and adjust options.
3. Click **Capture page** / **Select region…**.
4. Save the result with **Save as…** (File System Access API where available, otherwise a normal download) or click **Copy SVG** to put the SVG source text on the clipboard.

### Options

| Section | Option | Default | Notes |
| --- | --- | --- | --- |
| Basic | Capture scope | Whole page | Region drags a rectangle within the current viewport. |
| Basic | Images | Inline | Inline embeds data URIs for a self-contained archive; Keep links keeps URLs (breaks offline). |
| Advanced | Fixed & sticky elements | On | Whole-page only. Kept once at their first-screen position; turn off to omit sticky headers, chat bubbles, etc. |
| Advanced | Preload lazy content | Off | Whole-page only. Scrolls through the page first to trigger lazy loading. Slower, may change page state. |
| Advanced | Include page background | On | Keeps the root canvas background; turn off for a transparent background. |
| Advanced | Embed source URL and time | On | Writes `<title>` and `<desc>` metadata (source URL, UTC capture time). |

## How it works

- `src/app.ts` — shadow-DOM modal UI, keyboard/focus trap, region overlay, busy/result/error states, save & clipboard actions, session lifecycle.
- `src/capture.ts` — capture pipeline:
  - waits for fonts and loaded images, optionally scrolls to trigger lazy content;
  - hides the modal host before the synchronous DOM read;
  - hides fixed/sticky elements and/or applies a transparent root when requested;
  - calls `elementToSVG(root, { captureArea, keepLinks: true })`;
  - strips generated `@font-face` styles and library comments, prunes zero-size images, inserts background rect and metadata;
  - temporarily attaches the SVG to an offscreen holder and calls `inlineResources()` (workaround for Chromium's `SVGImageElement.href` not reflecting unprefixed `xlink:href` on XML-document-created SVGs);
  - restores page scroll, inline styles, selection, and reports warnings.
- `src/i18n.ts` — English / 中文 modal strings.
- `scripts/build.mjs` — bundles `src/main.ts` to `dist/loader.js` with esbuild and copies `site/` into `dist/`.
- `site/` — GitHub Pages site (docs, install page, demo editorial page in EN/ZH).

The site's install page computes the bookmarklet URL at runtime from `location.href`, so local previews and the deployed GitHub Pages URL both work.

## Limits

- Requires a Chromium browser (Chrome or Edge on desktop) with ES module support.
- Layout is captured at the current viewport width.
- Strict CSP pages may block dynamic module imports; use the console fallback.
- Lazy or virtualized content only exists in the DOM after it has loaded; use **Preload lazy content** (accepting possible page state changes).
- `iframe`, closed Shadow DOM, `canvas`, `video`, `embed`, `object` are not captured and may appear blank; detected elements are listed in Notes.
- Cross-origin images need CORS headers; otherwise they remain external URLs and are reported.
- Complex CSS is approximated by `dom-to-svg`: filters, blend modes, backdrop effects, shadows, and some repeated or sized backgrounds may render differently or be missing.
- Fonts are not embedded; text depends on locally available fonts.
- Very long/image-heavy pages produce large files; region capture is lighter.

## Development

Requires Node.js 20+ (developed on Node 22).

```bash
npm install
npm run build      # builds dist/loader.js and copies site/ into dist/
npm run preview    # serves dist/ at http://127.0.0.1:4173/
npm run watch      # rebuild loader.js on changes
npm run typecheck  # tsc --noEmit
npm test           # build + Playwright end-to-end tests
```

Tests launch Microsoft Edge (`channel: 'msedge'`) locally and Playwright Chromium in
CI (`CI=true`). Override with `PRTSVG_CHANNEL` (for example `PRTSVG_CHANNEL=chrome`).

Project layout:

```
src/                 bookmarklet source (TypeScript)
site/                static GitHub Pages site (index, demo, assets)
scripts/             build and preview servers
tests/               Playwright e2e tests and fixtures
dist/                build output (gitignored)
.github/workflows/   GitHub Pages deployment
```

## Deployment

`.github/workflows/pages.yml` runs on pushes to `main` (and manually):

1. installs dependencies and Playwright Chromium;
2. runs the end-to-end tests (which also build `dist/`);
3. deploys `dist/` as a GitHub Pages artifact.

In the repository settings, set **Pages → Build and deployment → Source** to
**GitHub Actions** once. The expected site URL is
`https://est.github.io/PrtSvg/`; the loader is served at
`https://est.github.io/PrtSvg/loader.js`.

## License

MIT — see [LICENSE](LICENSE). Bundled third-party notices are in
[THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES).
