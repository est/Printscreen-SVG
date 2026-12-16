export type Lang = 'en' | 'zh';

const en = {
  brand: 'Printscreen-SVG',
  tagline: 'Page → SVG archive',
  langButton: '中文',
  close: 'Close',

  heading: 'Archive this page',
  scope: 'Capture scope',
  scopePage: 'Whole page',
  scopeRegion: 'Region',
  images: 'Images',
  imagesInline: 'Inline',
  imagesLinked: 'Keep links',
  imagesInlineHint: 'Self-contained archive. Larger file.',
  imagesLinkedHint: 'Smaller file. Linked images break offline.',
  advanced: 'Advanced',
  floating: 'Fixed & sticky elements',
  floatingDesc: 'Keep them once at their first-screen position. Whole-page only.',
  floatingRegionDesc: 'Whole-page captures only.',
  lazy: 'Preload lazy content',
  lazyDesc: 'Scroll through the page first. Slow; may change page state.',
  lazyRegionDesc: 'Whole-page captures only.',
  background: 'Include page background',
  backgroundDesc: 'Keep the root canvas background. Turn off for transparency.',
  metadata: 'Embed source URL and time',
  metadataDesc: 'Writes the page URL and capture time into the SVG.',
  localOnly: 'Runs locally. Nothing is uploaded.',
  cancel: 'Cancel',
  capturePage: 'Capture page',
  selectRegion: 'Select region…',

  regionDrag: 'Drag to select a region',
  regionEsc: 'Esc to go back',
  regionConfirm: 'Capture {w} × {h} px',
  regionBack: 'Back',
  regionRedrawHint: 'Drag to redraw',

  busyPreparing: 'Preparing page…',
  busyLazy: 'Loading lazy content…',
  busyCapturing: 'Capturing DOM…',
  busyInlining: 'Embedding resources…',
  busyHint: 'Large pages can take a moment.',

  resultTitle: 'SVG archive ready',
  resultMeta: '{w} × {h} px · {size} · {time} s',
  previewAlt: 'SVG preview',
  previewUnavailable: 'Preview unavailable (blocked by page policy).',
  notes: 'Notes',
  warnUnresolved: 'Could not embed {n} resource(s); external URLs remain:',
  warnLinked: '{n} image(s) are kept as external links and will not render offline.',
  warnUnsupported: 'Not captured by dom-to-svg (may appear blank): {items}.',
  warnUnloaded: '{n} image(s) had not loaded or failed to load. Try “Preload lazy content”.',
  warnLargeFile: 'This SVG is very large ({size}); some editors may struggle to open it.',
  moreItems: '+{n} more',
  saveAs: 'Save as…',
  copySvg: 'Copy SVG',
  statusCopied: 'Copied SVG source to clipboard.',
  statusCopyFailed: 'Couldn’t access the clipboard. Use Save as instead.',
  statusSaved: 'Saved {name}',
  statusDownload: 'Download started: {name}',
  statusSaveFailed: 'Couldn’t save the file.',

  errorTitle: 'Capture failed',
  errorHint: 'The page may use unsupported features or blocked access. Try another region or reduce the scope.',
} as const;

export type MessageKey = keyof typeof en;

const zh: Record<MessageKey, string> = {
  brand: 'Printscreen-SVG',
  tagline: '页面 → SVG 归档',
  langButton: 'EN',
  close: '关闭',

  heading: '将当前页面归档为 SVG',
  scope: '捕获范围',
  scopePage: '整页',
  scopeRegion: '区域',
  images: '图片',
  imagesInline: '内嵌',
  imagesLinked: '保留链接',
  imagesInlineHint: '自包含归档，文件更大。',
  imagesLinkedHint: '文件更小，离线时图片会失效。',
  advanced: '高级',
  floating: '固定与吸顶元素',
  floatingDesc: '整页捕获时，仅在首屏位置保留一次。仅适用于整页。',
  floatingRegionDesc: '仅适用于整页捕获。',
  lazy: '预加载懒加载内容',
  lazyDesc: '先滚动整个页面。较慢，可能改变页面状态。',
  lazyRegionDesc: '仅适用于整页捕获。',
  background: '包含页面背景',
  backgroundDesc: '保留根画布背景；关闭则输出透明背景。',
  metadata: '写入来源网址与时间',
  metadataDesc: '将页面 URL 和捕获时间写入 SVG 元数据。',
  localOnly: '完全本地运行，不上传任何内容。',
  cancel: '取消',
  capturePage: '捕获整页',
  selectRegion: '选择区域…',

  regionDrag: '拖动鼠标选择区域',
  regionEsc: 'Esc 返回',
  regionConfirm: '捕获 {w} × {h} px',
  regionBack: '返回',
  regionRedrawHint: '拖动可重新框选',

  busyPreparing: '正在准备页面…',
  busyLazy: '正在加载懒加载内容…',
  busyCapturing: '正在捕获 DOM…',
  busyInlining: '正在内嵌资源…',
  busyHint: '较大的页面可能需要一会儿。',

  resultTitle: 'SVG 归档已生成',
  resultMeta: '{w} × {h} px · {size} · {time} 秒',
  previewAlt: 'SVG 预览',
  previewUnavailable: '无法预览（被页面策略阻止）。',
  notes: '提示',
  warnUnresolved: '有 {n} 个资源未能内嵌，仍指向外部网址：',
  warnLinked: '有 {n} 张图片保留为外部链接，离线时无法显示。',
  warnUnsupported: 'dom-to-svg 无法捕获（可能显示为空白）：{items}。',
  warnUnloaded: '有 {n} 张图片尚未加载或加载失败，可尝试“预加载懒加载内容”。',
  warnLargeFile: '这个 SVG 非常大（{size}），部分编辑器打开时可能卡顿。',
  moreItems: '另有 {n} 项',
  saveAs: '另存为…',
  copySvg: '复制 SVG',
  statusCopied: '已复制 SVG 源码到剪贴板。',
  statusCopyFailed: '无法访问剪贴板，请改用“另存为”。',
  statusSaved: '已保存 {name}',
  statusDownload: '已开始下载：{name}',
  statusSaveFailed: '保存文件失败。',

  errorTitle: '捕获失败',
  errorHint: '页面可能使用了不支持的特性，或阻止了资源访问。可以尝试框选其他区域，或缩小捕获范围。',
};

const dictionaries: Record<Lang, Record<MessageKey, string>> = { en, zh };

export function initialLang(): Lang {
  try {
    return (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

export function t(
  lang: Lang,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  let text = dictionaries[lang][key];
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}
