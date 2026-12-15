# PrtSvg

一个把当前网页归档为单个自包含 SVG 的书签工具。
面向保存与阅读，而不是打印：布局保持矢量，文字保持真实的 `<text>`，图片以内嵌 data URI 的方式随文件带走。

- 站点与安装：**https://est.github.io/PrtSvg/**
- 演示页：**https://est.github.io/PrtSvg/demo.html**
- English: [README.md](README.md)

## 特性

- **整页或区域** —— 可捕获整个可滚动文档，也可在当前视口内拖拽框选矩形。
- **自包含输出** —— 内嵌图片与 CSS 背景，可选写入来源网址/时间元数据与根背景矩形。无服务端、不上传、不需要账号、无遥测。
- **保留链接模式** —— 不需要离线图片时生成更小的文件。
- **真实文字 + 矢量布局** —— 基于 [`dom-to-svg`](https://github.com/felixfbecker/dom-to-svg)。不内嵌字体；文本保留 `font-family`，由查看端本机字体回退渲染。
- **紧凑的单面板界面** —— 所有选项在同一屏展示，高级选项用单独边框区域区分。默认英文，可切换中文。
- **如实提示** —— 列出不支持的嵌入元素、无法内嵌的跨域资源、尚未加载的图片以及过大的文件。
- **设计上纯本地** —— 所有处理都在浏览器中完成。

## 安装

### 通过站点安装

1. 在桌面版 **Chrome** 或 **Edge** 中打开 **https://est.github.io/PrtSvg/**。
2. 把 **PrtSvg** 按钮拖到书签栏。
3. 打开任意普通网页，点击该书签。

书签本身只是一小段加载器，会导入最新的单文件脚本：

```js
javascript:(()=>{import("https://est.github.io/PrtSvg/loader.js").then(m=>m.run()).catch(e=>alert("PrtSvg: "+(e&&e.message||e)))})()
```

每次点击都会显式调用 `run()`：ES 模块在每个页面只会求值一次，因此加载器每次都会调用 `m.run()`。重复点击可安全重新打开面板，旧会话会先被关闭。

### 控制台备用方式

启用了严格 `Content-Security-Policy` 的站点可能拦截书签。此时可在目标页面打开开发者工具 → Console，运行：

```js
import("https://est.github.io/PrtSvg/loader.js").then(m=>m.run())
```

## 使用

1. 在要归档的页面上点击 **PrtSvg**。
2. 选择 **整页** 或 **区域**，按需调整选项。
3. 点击 **捕获整页** / **选择区域…**。
4. 用 **另存为…** 保存结果（支持时使用 File System Access API，否则退回普通下载），或点击 **复制 SVG** 把 SVG 源码文本写入剪贴板。

### 选项

| 分区 | 选项 | 默认值 | 说明 |
| --- | --- | --- | --- |
| 基础 | 捕获范围 | 整页 | 区域模式在当前视口内拖拽框选矩形。 |
| 基础 | 图片 | 内嵌 | 内嵌以 data URI 嵌入图片形成自包含归档；保留链接只保留 URL（离线会失效）。 |
| 高级 | 固定与吸顶元素 | 开启 | 仅整页。捕获时在首屏位置保留一次；关闭可去除吸顶导航、悬浮按钮等。 |
| 高级 | 预加载懒加载内容 | 关闭 | 仅整页。捕获前先滚动整页以触发懒加载。较慢，且可能改变页面状态。 |
| 高级 | 包含页面背景 | 开启 | 保留根画布背景色；关闭则输出透明背景。 |
| 高级 | 写入来源网址与时间 | 开启 | 写入 `<title>` 与 `<desc>` 元数据（来源 URL、UTC 捕获时间）。 |

## 工作原理

- `src/app.ts` —— Shadow DOM 面板 UI、焦点循环与键盘拦截、区域框选覆盖层、忙碌/结果/错误状态、保存与复制、会话生命周期。
- `src/capture.ts` —— 捕获流程：
  - 等待字体与图片加载，可选先滚动触发懒加载内容；
  - 在同步读取 DOM 前暂时移除面板宿主；
  - 按需隐藏固定/吸顶元素、把根背景设为透明；
  - 调用 `elementToSVG(root, { captureArea, keepLinks: true })`；
  - 移除生成的 `@font-face` 样式与库注释，裁掉零尺寸图片，插入背景矩形和元数据；
  - 把 SVG 临时挂到离屏容器中并调用 `inlineResources()`（规避 Chromium 中 XML 文档创建的 `SVGImageElement.href` 不反映无前缀 `xlink:href` 的问题）；
  - 恢复页面滚动位置、内联样式与选区，并汇总提示。
- `src/i18n.ts` —— 面板的中英文文案。
- `scripts/build.mjs` —— 用 esbuild 把 `src/main.ts` 打包为 `dist/loader.js`，并把 `site/` 复制到 `dist/`。
- `site/` —— GitHub Pages 站点（说明与安装页、中英双语可切换的演示文章页）。

站点安装页会在运行时根据 `location.href` 计算书签 URL，因此本地预览与部署后的 GitHub Pages 地址都能直接使用。

## 已知限制

- 需要支持 ES 模块的 Chromium 桌面浏览器（Chrome 或 Edge）。
- 布局按当前视口宽度捕获。
- 严格的 CSP 页面可能拦截动态模块导入；请使用控制台备用代码。
- 懒加载或虚拟滚动内容只有在加载后才存在于 DOM 中；可开启 **预加载懒加载内容**（需接受页面状态可能改变）。
- `iframe`、closed Shadow DOM、`canvas`、`video`、`embed`、`object` 不会被捕获，可能显示为空白；检测到的元素会列在提示中。
- 跨域图片需要 CORS 响应头；否则会保留为外部 URL 并在提示中列出。
- 复杂 CSS 由 `dom-to-svg` 近似绘制：滤镜、混合模式、背景模糊、阴影以及部分重复或指定尺寸的背景可能显示不同或缺失。
- 不内嵌字体；文字显示依赖查看端本机已安装字体。
- 很长或图片密集的页面会生成较大文件；区域捕获通常更轻量。

## 开发

需要 Node.js 20+（开发环境为 Node 22）。

```bash
npm install
npm run build      # 构建 dist/loader.js 并复制 site/ 到 dist/
npm run preview    # 在 http://127.0.0.1:4173/ 预览 dist/
npm run watch      # 监听源码变化重新打包 loader.js
npm run typecheck  # tsc --noEmit
npm test           # 构建 + Playwright 端到端测试
```

端到端测试在本地使用 Microsoft Edge（`channel: 'msedge'`），在 CI 中使用 Playwright Chromium（`CI=true`）。可用 `PRTSVG_CHANNEL` 覆盖（例如 `PRTSVG_CHANNEL=chrome`）。

目录结构：

```
src/                 书签源码（TypeScript）
site/                静态 GitHub Pages 站点（说明页、演示页、资源）
scripts/             构建与本地预览脚本
tests/               Playwright 端到端测试与测试夹具
dist/                构建产物（已 gitignore）
.github/workflows/   GitHub Pages 部署工作流
```

## 部署

`.github/workflows/pages.yml` 在推送到 `main`（或手动触发）时运行：

1. 安装依赖与 Playwright Chromium；
2. 运行端到端测试（同时完成 `dist/` 构建）；
3. 把 `dist/` 作为 GitHub Pages 产物部署。

仓库设置中需要把 **Pages → Build and deployment → Source** 设为 **GitHub Actions**。预期站点地址为 `https://est.github.io/PrtSvg/`，加载器地址为 `https://est.github.io/PrtSvg/loader.js`。

## 许可

MIT —— 见 [LICENSE](LICENSE)。打包的第三方依赖声明见 [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES)。
