# Printscreen-SVG

把当前网页存成单个自包含 SVG 的书签工具。真实 `<text>`、矢量布局、内嵌图片，纯本地运行。

- 站点：**https://est.github.io/Printscreen-SVG/**
- 演示页：**https://est.github.io/Printscreen-SVG/demo.html**
- English: [README.md](README.md)

## 安装

用桌面版 Chrome 或 Edge 打开站点，把 **拖到书签栏** 按钮拖进书签栏，之后在任意页面点击该书签。

被 CSP 拦截时，在开发者工具 Console 中运行：

```js
import("https://est.github.io/Printscreen-SVG/loader.js").then(m=>m.run())
```

书签本身只是一个加载器，会导入最新的 `loader.js` 并调用 `run()`。

## 选项

| 分区 | 选项 | 默认值 | 说明 |
| --- | --- | --- | --- |
| 基础 | 捕获范围 | 整页 | 区域模式在当前视口内框选。 |
| 基础 | 图片 | 内嵌 | 内嵌以 data URI 嵌入；保留链接只留 URL（离线失效）。 |
| 高级 | 固定与吸顶元素 | 开启 | 仅整页。在首屏位置保留一次。 |
| 高级 | 预加载懒加载内容 | 关闭 | 仅整页。先滚动整页。 |
| 高级 | 包含页面背景 | 开启 | 关闭则透明背景。 |
| 高级 | 写入来源网址与时间 | 开启 | 写入 `<title>`/`<desc>` 元数据。 |

**另存为…** 打开文件选择器（不支持时退回下载）；**复制 SVG** 复制 SVG 源码文本。

## 开发

```bash
npm install
npm run build      # dist/loader.js + site → dist/
npm run preview    # http://127.0.0.1:4173/
npm run typecheck
npm test           # 构建 + Playwright e2e
```

需要 Node 20+。测试本地用 Edge，CI 用 Playwright Chromium（`CI=true`）；可用 `PRINTSCREEN_SVG_CHANNEL` 覆盖。

```
src/       书签源码（TypeScript）
site/      GitHub Pages 站点
scripts/   构建与预览脚本
tests/     Playwright e2e 测试与夹具
dist/      构建产物（已 gitignore）
```

推送到 `main` 会运行 `.github/workflows/pages.yml`：测试通过后把 `dist/` 部署到 Pages。仓库设置中 **Pages → Source** 选 **GitHub Actions**。

## 已知限制

- 布局按当前视口宽度捕获。
- 不内嵌字体，文字依赖查看端本机字体。
- `iframe`、closed Shadow DOM、`canvas`、`video`、`embed`、`object` 不捕获，会在提示中列出。
- 跨域资源需要 CORS，失败则保留外部 URL 并列出。
- 复杂 CSS 由 `dom-to-svg` 近似绘制。
- 大页面生成大文件。

## 许可

MIT —— 见 [LICENSE](LICENSE)。第三方声明见 [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES)。
