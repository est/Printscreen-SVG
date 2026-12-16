# Printscreen-SVG

Bookmarklet that saves the current page as one self-contained SVG. Real `<text>`, vector layout, inlined images. Runs locally.

- Site: **https://est.github.io/Printscreen-SVG/**
- Demo: **https://est.github.io/Printscreen-SVG/demo.html**
- 中文: [README.zh-CN.md](README.zh-CN.md)

## Install

Open the site in desktop Chrome or Edge and drag **Drag to bookmarks** to the bookmarks bar. Click it on any page.

Blocked by CSP? Run in DevTools console:

```js
import("https://est.github.io/Printscreen-SVG/loader.js").then(m=>m.run())
```

The bookmarklet is a loader that imports the latest `loader.js` and calls `run()`.

## Options

| Section | Option | Default | Notes |
| --- | --- | --- | --- |
| Basic | Capture scope | Whole page | Region drags a rectangle in the current viewport. |
| Basic | Images | Inline | Inline embeds data URIs; Keep links keeps URLs (breaks offline). |
| Advanced | Fixed & sticky elements | On | Whole-page only. Kept once at first-screen position. |
| Advanced | Preload lazy content | Off | Whole-page only. Scrolls through the page first. |
| Advanced | Include page background | On | Off gives a transparent background. |
| Advanced | Embed source URL and time | On | Writes `<title>`/`<desc>` metadata. |

Save as… opens the file picker (download fallback); Copy SVG copies the SVG source text.

## Development

```bash
npm install
npm run build      # dist/loader.js + site → dist/
npm run preview    # http://127.0.0.1:4173/
npm run typecheck
npm test           # build + Playwright e2e
```

Requires Node 20+. Tests use Edge locally, Playwright Chromium in CI (`CI=true`); override with `PRINTSCREEN_SVG_CHANNEL`.

```
src/       bookmarklet source (TypeScript)
site/      GitHub Pages site
scripts/   build and preview servers
tests/     Playwright e2e tests and fixtures
dist/      build output (gitignored)
```

Push to `main` runs `.github/workflows/pages.yml`: test, then deploy `dist/` to Pages. Repo setting: **Pages → Source = GitHub Actions**.

## Limits

- Layout is captured at the current viewport width.
- No embedded fonts; text uses `font-family` names and local fallbacks.
- `iframe`, closed Shadow DOM, `canvas`, `video`, `embed`, `object` are skipped and listed in Notes.
- Cross-origin resources need CORS; failures stay external and are listed.
- Complex CSS is approximated by `dom-to-svg`.
- Large pages make large files.

## License

MIT — see [LICENSE](LICENSE). Third-party notices in [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES).
