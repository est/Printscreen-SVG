import { elementToSVG, inlineResources } from 'dom-to-svg';
import type {
  CaptureHooks,
  CaptureOptions,
  CaptureResult,
  CaptureWarning,
  SelectionRect,
} from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

type Cleanup = () => void;

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const nextFrame = () =>
  new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

function rectsOverlap(a: DOMRect, b: DOMRect): boolean {
  return (
    a.width > 0 &&
    a.height > 0 &&
    b.width > 0 &&
    b.height > 0 &&
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top
  );
}

function saveSelection(): Range[] {
  try {
    const selection = window.getSelection();
    if (!selection) return [];
    const ranges: Range[] = [];
    for (let i = 0; i < selection.rangeCount; i++) ranges.push(selection.getRangeAt(i).cloneRange());
    return ranges;
  } catch {
    return [];
  }
}

function restoreSelection(ranges: Range[]): void {
  try {
    const selection = window.getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    for (const range of ranges) {
      if (document.contains(range.commonAncestorContainer)) selection.addRange(range);
    }
  } catch {
    // Selection restoration is best-effort.
  }
}

async function waitForFonts(timeoutMs: number): Promise<void> {
  try {
    const fonts = document.fonts;
    if (!fonts?.ready) return;
    await Promise.race([fonts.ready.then(() => undefined), sleep(timeoutMs)]);
  } catch {
    // Ignore font loading failures.
  }
}

async function waitForImages(
  area: DOMRect | null,
  timeoutMs: number,
  includeLazy = false,
): Promise<void> {
  const start = performance.now();
  for (;;) {
    let pending = false;
    for (const img of Array.from(document.images)) {
      if (img.complete) continue;
      if (!includeLazy && img.loading === 'lazy') continue;
      if (!img.getAttribute('src') && !img.getAttribute('srcset')) continue;
      if (area) {
        const rect = img.getBoundingClientRect();
        if (!rectsOverlap(rect, area)) continue;
      }
      pending = true;
      break;
    }
    if (!pending || performance.now() - start >= timeoutMs) return;
    await sleep(60);
  }
}

async function preloadLazyContent(onProgress: () => void): Promise<void> {
  const root = document.documentElement;
  const step = Math.max(Math.floor(window.innerHeight * 0.85), 240);
  const started = performance.now();
  let y = 0;
  let iterations = 0;
  while (iterations++ < 400 && performance.now() - started < 20_000) {
    onProgress();
    window.scrollTo(0, y);
    await sleep(110);
    const total = Math.max(root.scrollHeight, document.body?.scrollHeight ?? 0);
    if (y + window.innerHeight >= total) break;
    y += step;
  }
  window.scrollTo(0, 0);
  await sleep(140);
}

function fullPageArea(): DOMRect {
  const root = document.documentElement;
  const body = document.body;
  const htmlRect = root.getBoundingClientRect();
  const width = Math.ceil(
    Math.max(htmlRect.width, root.clientWidth, root.scrollWidth, body?.scrollWidth ?? 0, 1),
  );
  const height = Math.ceil(
    Math.max(htmlRect.height, root.clientHeight, root.scrollHeight, body?.scrollHeight ?? 0, 1),
  );
  return new DOMRect(0, 0, width, height);
}

function isFullyTransparent(color: string | null | undefined): boolean {
  if (!color) return true;
  const value = color.trim();
  if (value === 'transparent') return true;
  const match = /^rgba?\(([^)]+)\)$/i.exec(value);
  if (match) {
    const parts = match[1]!.split(/[,/\s]+/).filter(Boolean);
    if (parts.length >= 4) {
      const alpha = parts[3]!;
      return alpha === '0' || parseFloat(alpha) === 0;
    }
    return false;
  }
  // Modern color syntax, e.g. `color(srgb 0 0 0 / 0)`.
  if (/\/\s*0(?:\.0+)?\s*\)$/.test(value)) return true;
  return false;
}

function effectiveCanvasColor(): string {
  for (const el of [document.documentElement, document.body]) {
    if (!el) continue;
    const bg = getComputedStyle(el).backgroundColor;
    if (!isFullyTransparent(bg)) return bg;
  }
  return '#ffffff';
}

function applyTransparentRoot(cleanup: Cleanup[]): void {
  for (const el of [document.documentElement, document.body]) {
    if (!el) continue;
    const previous = el.getAttribute('style');
    el.style.setProperty('background-color', 'transparent', 'important');
    el.style.setProperty('background-image', 'none', 'important');
    cleanup.push(() => {
      if (previous === null) el.removeAttribute('style');
      else el.setAttribute('style', previous);
    });
  }
}

function hideFloatingElements(cleanup: Cleanup[]): void {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
    const style = getComputedStyle(el);
    if (style.position !== 'fixed' && style.position !== 'sticky') continue;
    const previous = el.getAttribute('style');
    // Disable transitions first so the opacity change applies immediately.
    el.style.setProperty('transition', 'none', 'important');
    el.style.setProperty('opacity', '0', 'important');
    cleanup.push(() => {
      if (previous === null) el.removeAttribute('style');
      else el.setAttribute('style', previous);
    });
  }
}

function scanPageWarnings(area: DOMRect): CaptureWarning[] {
  const warnings: CaptureWarning[] = [];

  const unsupported = new Map<string, number>();
  for (const el of Array.from(
    document.querySelectorAll('canvas, video, iframe, embed, object'),
  )) {
    const rect = el.getBoundingClientRect();
    if (!rectsOverlap(rect, area)) continue;
    const tag = el.localName;
    unsupported.set(tag, (unsupported.get(tag) ?? 0) + 1);
  }
  if (unsupported.size > 0) {
    let count = 0;
    const items: string[] = [];
    for (const [tag, n] of unsupported) {
      count += n;
      items.push(`${tag} ×${n}`);
    }
    warnings.push({ code: 'unsupported', count, items });
  }

  let unloaded = 0;
  for (const img of Array.from(document.images)) {
    if (!img.getAttribute('src') && !img.getAttribute('srcset')) continue;
    if (img.complete && img.naturalWidth > 0) continue;
    const rect = img.getBoundingClientRect();
    if (!rectsOverlap(rect, area)) continue;
    unloaded++;
  }
  if (unloaded > 0) warnings.push({ code: 'unloadedImages', count: unloaded });

  return warnings;
}

function pruneInvisibleImages(svgRoot: Element): void {
  for (const image of Array.from(svgRoot.querySelectorAll('image'))) {
    const width = parseFloat(image.getAttribute('width') ?? '');
    const height = parseFloat(image.getAttribute('height') ?? '');
    if (width === 0 || height === 0) image.remove();
  }
}

function getImageHref(image: Element): string | null {
  return (
    image.getAttributeNS(XLINK_NS, 'href') ||
    image.getAttribute('xlink:href') ||
    image.getAttribute('href') ||
    null
  );
}

function clearImageHrefs(image: Element): void {
  image.removeAttributeNS(XLINK_NS, 'href');
  image.removeAttribute('xlink:href');
  image.removeAttribute('href');
}

/**
 * dom-to-svg writes `xlink:href` with setAttribute, which Chromium does not reflect through
 * SVGImageElement.href once the SVG was created in an XMLDocument. inlineResources() reads
 * element.href.baseVal, so expose the URL through a plain `href` during inlining.
 */
function prepareImageHrefsForInlining(svgRoot: Element): void {
  for (const image of Array.from(svgRoot.querySelectorAll('image'))) {
    const url = getImageHref(image);
    if (!url) continue;
    clearImageHrefs(image);
    image.setAttribute('href', url);
  }
}

function finalizeImageHrefs(svgRoot: Element): void {
  for (const image of Array.from(svgRoot.querySelectorAll('image'))) {
    const candidates = [
      image.getAttributeNS(XLINK_NS, 'href'),
      image.getAttribute('xlink:href'),
      image.getAttribute('href'),
    ].filter((value): value is string => !!value);
    const chosen = candidates.find(value => value.startsWith('data:')) ?? candidates[0];
    clearImageHrefs(image);
    if (chosen) image.setAttributeNS(XLINK_NS, 'xlink:href', chosen);
  }
}

function externalImageUrls(svgRoot: Element): string[] {
  const seen = new Set<string>();
  for (const image of Array.from(svgRoot.querySelectorAll('image'))) {
    const href = getImageHref(image);
    if (!href) continue;
    if (href.startsWith('data:')) continue;
    seen.add(href);
  }
  return [...seen];
}

function stripFontFaces(svgRoot: Element): void {
  // dom-to-svg only emits a root <style> for copied @font-face rules.
  // Fonts are intentionally not embedded, so drop the style block entirely.
  for (const child of Array.from(svgRoot.children)) {
    if (child.localName === 'style') child.remove();
  }
  for (const node of Array.from(svgRoot.childNodes)) {
    if (node.nodeType === Node.COMMENT_NODE) node.remove();
  }
}

function insertBackgroundAndMetadata(
  svgRoot: Element,
  area: DOMRect,
  options: CaptureOptions,
  capturedAt: Date,
): void {
  const doc = svgRoot.ownerDocument;
  if (!doc) return;

  if (options.includeMetadata) {
    const pageTitle = (document.title || '').replace(/\s+/g, ' ').trim() || location.hostname || 'Untitled';
    const title = doc.createElementNS(SVG_NS, 'title');
    title.textContent = pageTitle;
    const desc = doc.createElementNS(SVG_NS, 'desc');
    desc.textContent = `Source: ${location.href}\nCaptured: ${capturedAt.toISOString()}\nGenerator: Printscreen-SVG`;
    svgRoot.insertBefore(desc, svgRoot.firstChild);
    svgRoot.insertBefore(title, desc);
  }

  if (options.includeBackground) {
    const rect = doc.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', String(area.x));
    rect.setAttribute('y', String(area.y));
    rect.setAttribute('width', String(area.width));
    rect.setAttribute('height', String(area.height));
    rect.setAttribute('fill', effectiveCanvasColor());
    rect.setAttribute('data-printscreen-svg-background', 'true');
    const children = Array.from(svgRoot.childNodes);
    const firstPaintIndex = children.findIndex(
      node =>
        node.nodeType === Node.ELEMENT_NODE &&
        !['title', 'desc', 'metadata', 'style'].includes((node as Element).localName),
    );
    svgRoot.insertBefore(rect, firstPaintIndex >= 0 ? children[firstPaintIndex]! : null);
  }
}

async function attachAndInline(svgRoot: Element): Promise<void> {
  const holder = document.createElement('div');
  holder.setAttribute('data-printscreen-svg-holder', '');
  holder.style.cssText =
    'all:initial!important;position:fixed!important;left:-100000px!important;top:0!important;' +
    'width:0!important;height:0!important;overflow:hidden!important;pointer-events:none!important;' +
    'opacity:0!important;';
  (document.documentElement || document.body).appendChild(holder);
  holder.appendChild(svgRoot);
  try {
    await inlineResources(svgRoot);
  } catch (error) {
    console.warn('Printscreen-SVG: resource inlining failed', error);
  } finally {
    holder.remove();
  }
}

function sanitizeFilenamePart(value: string): string {
  const cleaned = value
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 60)
    .trim();
  return cleaned || 'page';
}

function timestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

function makeFilename(
  scope: CaptureOptions['scope'],
  width: number,
  height: number,
  date: Date,
): string {
  const base = sanitizeFilenamePart(document.title || location.hostname || 'page');
  const scopePart =
    scope === 'region'
      ? `region-${Math.round(width)}x${Math.round(height)}`
      : 'page';
  return `${base}-${scopePart}-${timestamp(date)}.svg`;
}

export async function captureSvg(
  options: CaptureOptions,
  selection: SelectionRect | null,
  hooks: CaptureHooks,
): Promise<CaptureResult> {
  const started = performance.now();
  const capturedAt = new Date();
  const root = document.documentElement;
  const savedSelection = saveSelection();
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;

  hooks.progress('preparing');
  await waitForFonts(1200);

  if (options.scope === 'page') {
    await waitForImages(null, 1200);
    if (options.preloadLazy) {
      hooks.progress('lazy');
      await preloadLazyContent(() => hooks.progress('lazy'));
      await waitForImages(null, 2500, true);
    }
  } else if (selection) {
    await waitForImages(new DOMRect(selection.x, selection.y, selection.width, selection.height), 1200);
  }

  hooks.progress('capturing');
  await hooks.detach();

  let svgRoot: Element | null = null;
  let area = new DOMRect(0, 0, 1, 1);
  const warnings: CaptureWarning[] = [];

  try {
    const cleanup: Cleanup[] = [];
    try {
      if (options.scope === 'page') {
        window.scrollTo(0, 0);
        cleanup.push(() => window.scrollTo(scrollX, scrollY));
      }
      await nextFrame();

      area =
        options.scope === 'page'
          ? fullPageArea()
          : new DOMRect(
              selection?.x ?? 0,
              selection?.y ?? 0,
              Math.max(1, selection?.width ?? 1),
              Math.max(1, selection?.height ?? 1),
            );

      warnings.push(...scanPageWarnings(area));

      if (!options.includeBackground) applyTransparentRoot(cleanup);
      if (options.scope === 'page' && !options.includeFloating) hideFloatingElements(cleanup);

      const svgDocument = elementToSVG(root, { captureArea: area, keepLinks: true });
      svgRoot = svgDocument.documentElement;
      stripFontFaces(svgRoot);
      insertBackgroundAndMetadata(svgRoot, area, options, capturedAt);
      pruneInvisibleImages(svgRoot);
    } finally {
      for (let i = cleanup.length - 1; i >= 0; i--) {
        try {
          cleanup[i]!();
        } catch {
          // Best-effort page restoration.
        }
      }
    }
  } catch (error) {
    restoreSelection(savedSelection);
    throw error;
  }

  if (!svgRoot) throw new Error('DOM conversion produced no SVG root.');

  hooks.attach();
  hooks.progress('inlining');

  if (options.inlineImages) {
    prepareImageHrefsForInlining(svgRoot);
    await attachAndInline(svgRoot);
  }
  finalizeImageHrefs(svgRoot);

  const externalUrls = externalImageUrls(svgRoot);
  if (options.inlineImages) {
    if (externalUrls.length > 0) {
      warnings.push({
        code: 'unresolvedImages',
        count: externalUrls.length,
        items: externalUrls.slice(0, 10),
      });
    }
  } else if (externalUrls.length > 0) {
    warnings.push({ code: 'linkedImages', count: externalUrls.length });
  }

  const svg = new XMLSerializer().serializeToString(svgRoot);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const width = Math.max(1, Math.round(area.width));
  const height = Math.max(1, Math.round(area.height));

  restoreSelection(savedSelection);

  return {
    svg,
    blob,
    width,
    height,
    bytes: blob.size,
    durationMs: performance.now() - started,
    warnings,
    filename: makeFilename(options.scope, width, height, capturedAt),
  };
}
