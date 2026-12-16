import { captureSvg } from './capture';
import { initialLang, t, type Lang, type MessageKey } from './i18n';
import type {
  CaptureOptions,
  CapturePhase,
  CaptureResult,
  CaptureWarning,
  Scope,
  SelectionRect,
} from './types';

const DEFAULT_OPTIONS: CaptureOptions = {
  scope: 'page',
  inlineImages: true,
  includeFloating: true,
  preloadLazy: false,
  includeBackground: true,
  includeMetadata: true,
};

const LARGE_FILE_BYTES = 25 * 1024 * 1024;

type SessionState = 'options' | 'region' | 'busy' | 'result' | 'error';

interface Status {
  kind: 'ok' | 'err';
  key: MessageKey;
  params?: Record<string, string | number>;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: Array<{ description?: string; accept: Record<string, string[]> }>;
}
interface FileSystemWritable {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}
interface FileSystemHandle {
  createWritable(): Promise<FileSystemWritable>;
}
type SaveFilePicker = (options?: SaveFilePickerOptions) => Promise<FileSystemHandle>;

const CSS = `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }

.backdrop {
  --bg: #ffffff;
  --fg: #111827;
  --muted: #6b7280;
  --border: #e5e7eb;
  --divider: #eef0f3;
  --hover: #f3f4f6;
  --seg-bg: #f3f4f6;
  --seg-active: #ffffff;
  --seg-active-fg: #111827;
  --adv-bg: #fafafa;
  --footer-bg: #fafafa;
  --btn-bg: #ffffff;
  --switch-off: #cbd5e1;
  --accent: #2563eb;
  --accent-hover: #1d4ed8;
  --accent-fg: #ffffff;
  --ok: #15803d;
  --err: #b91c1c;
  --warn-bg: #fffbeb;
  --warn-fg: #92400e;
  --preview-bg: #f8fafc;
  position: fixed; inset: 0; z-index: 2147483647;
  display: flex; align-items: center; justify-content: center; padding: 12px;
  background: rgba(10, 14, 22, 0.42);
  font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 12px; line-height: 1.45; color: var(--fg);
  -webkit-font-smoothing: antialiased;
}
@media (prefers-color-scheme: dark) {
  .backdrop {
    --bg: #171b22;
    --fg: #e5e7eb;
    --muted: #9ca3af;
    --border: #2c3440;
    --divider: #252c36;
    --hover: #232a34;
    --seg-bg: #1e242d;
    --seg-active: #2d3643;
    --seg-active-fg: #f9fafb;
    --adv-bg: #1b2028;
    --footer-bg: #1b2028;
    --btn-bg: #202630;
    --switch-off: #3d4756;
    --accent: #4f8ff7;
    --accent-hover: #6a9ffb;
    --accent-fg: #ffffff;
    --ok: #4ade80;
    --err: #f87171;
    --warn-bg: #2a2314;
    --warn-fg: #fbbf24;
    --preview-bg: #11151b;
  }
}

.panel {
  width: 432px; max-width: 100%; max-height: calc(100vh - 24px);
  display: flex; flex-direction: column;
  background: var(--bg); border: 1px solid var(--border); border-radius: 12px;
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.26), 0 2px 8px rgba(0, 0, 0, 0.08);
  overflow: hidden; outline: none;
}
.panel.result { width: 560px; }
.panel.busy { width: 264px; }
.panel.error { width: 420px; }

.header {
  display: flex; align-items: center; gap: 6px; flex: none;
  padding: 10px 12px 9px 14px; border-bottom: 1px solid var(--border);
  min-height: 40px;
}
.logo { width: 16px; height: 16px; color: var(--accent); flex: none; }
.brand { font-weight: 650; font-size: 13px; letter-spacing: -0.01em; white-space: nowrap; }
.tagline { color: var(--muted); font-size: 11px; white-space: nowrap; margin-left: 2px; overflow: hidden; text-overflow: ellipsis; }
.spacer { flex: 1; min-width: 4px; }
.ghost {
  appearance: none; -webkit-appearance: none; background: transparent; border: 1px solid transparent;
  color: var(--muted); cursor: pointer; padding: 2px 6px; border-radius: 5px;
  font: inherit; font-size: 11px; line-height: 1.3; white-space: nowrap;
}
.ghost:hover { background: var(--hover); color: var(--fg); }
.ghost:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ghost.lang { border-color: var(--border); color: var(--fg); }
.icon-btn {
  appearance: none; -webkit-appearance: none; background: transparent; border: none; color: var(--muted);
  width: 22px; height: 22px; padding: 0; border-radius: 5px; cursor: pointer;
  font: inherit; font-size: 17px; line-height: 1; display: inline-flex; align-items: center; justify-content: center;
}
.icon-btn:hover { background: var(--hover); color: var(--fg); }
.icon-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }

.body { padding: 12px 14px 13px; overflow: auto; display: flex; flex-direction: column; gap: 11px; }
.field-label { font-size: 11px; font-weight: 600; color: var(--muted); margin-bottom: 5px; }
.seg { display: inline-flex; padding: 2px; background: var(--seg-bg); border: 1px solid var(--border); border-radius: 7px; gap: 2px; max-width: 100%; }
.seg label { position: relative; cursor: pointer; }
.seg input { position: absolute; opacity: 0; width: 1px; height: 1px; pointer-events: none; margin: 0; }
.seg span {
  display: inline-block; padding: 3px 10px; border-radius: 5px; font-size: 12px; font-weight: 500;
  color: var(--muted); white-space: nowrap;
}
.seg input:checked + span { background: var(--seg-active); color: var(--seg-active-fg); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.09); }
.seg input:focus-visible + span { outline: 2px solid var(--accent); outline-offset: 1px; }
.hint { color: var(--muted); font-size: 11px; margin-top: 4px; line-height: 1.35; }

.advanced {
  border: 1px solid var(--border); border-radius: 8px; padding: 2px 10px 6px; margin: 0;
  background: var(--adv-bg); min-width: 0;
}
.advanced legend {
  font-size: 10px; font-weight: 700; color: var(--muted); padding: 0 5px; margin-left: -2px;
  letter-spacing: 0.07em; text-transform: uppercase;
}
.row { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-bottom: 1px dashed var(--divider); }
.row:last-child { border-bottom: none; padding-bottom: 2px; }
.row.disabled { opacity: 0.55; }
.row-text { flex: 1; min-width: 0; }
.row-label { font-weight: 550; font-size: 12px; color: var(--fg); }
.row-desc { color: var(--muted); font-size: 11px; margin-top: 1px; line-height: 1.35; }

.switch {
  appearance: none; -webkit-appearance: none; flex: none; width: 26px; height: 15px; border-radius: 999px;
  background: var(--switch-off); position: relative; cursor: pointer; margin: 0; border: none; padding: 0;
  transition: background 0.12s ease;
}
.switch::after {
  content: ''; position: absolute; top: 2px; left: 2px; width: 11px; height: 11px; border-radius: 50%;
  background: #ffffff; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3); transition: transform 0.12s ease;
}
.switch:checked { background: var(--accent); }
.switch:checked::after { transform: translateX(11px); }
.switch:disabled { cursor: not-allowed; }
.switch:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

.footer {
  display: flex; align-items: center; gap: 8px; flex: none;
  padding: 9px 12px 9px 14px; border-top: 1px solid var(--border); background: var(--footer-bg);
  min-height: 44px;
}
.local-note { color: var(--muted); font-size: 10.5px; margin-right: auto; min-width: 0; }
.buttons { display: flex; gap: 6px; margin-left: auto; flex: none; }
.btn {
  appearance: none; -webkit-appearance: none; font: inherit; font-weight: 550; font-size: 12px; line-height: 1.2;
  padding: 5px 10px; border-radius: 6px; border: 1px solid var(--border);
  background: var(--btn-bg); color: var(--fg); cursor: pointer; white-space: nowrap;
}
.btn:hover { background: var(--hover); }
.btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
.btn.primary:hover { background: var(--accent-hover); border-color: var(--accent-hover); }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }

.status { font-size: 11px; color: var(--muted); min-width: 0; flex: 1 1 100px; overflow-wrap: anywhere; line-height: 1.3; }
.status.ok { color: var(--ok); }
.status.err { color: var(--err); }

.overlay {
  position: fixed; inset: 0; z-index: 2147483647; cursor: crosshair;
  background: rgba(10, 14, 22, 0.24); touch-action: none; user-select: none; -webkit-user-select: none;
  outline: none;
  font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 12px; line-height: 1.4;
}
.region-box {
  position: fixed; border: 1.5px solid var(--accent, #2563eb); background: rgba(37, 99, 235, 0.13);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.55) inset; pointer-events: none; border-radius: 1px;
}
.region-bar {
  position: fixed; top: 14px; left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; flex-wrap: wrap; justify-content: center; gap: 6px 8px;
  padding: 6px 8px 6px 11px; max-width: calc(100vw - 20px);
  background: #ffffff; color: #111827; border: 1px solid #e5e7eb; border-radius: 9px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.24); pointer-events: auto; white-space: nowrap;
}
@media (prefers-color-scheme: dark) {
  .region-bar { background: #171b22; color: #e5e7eb; border-color: #2c3440; }
}
.region-bar .btn { background: #ffffff; color: #111827; border-color: #e5e7eb; }
@media (prefers-color-scheme: dark) {
  .region-bar .btn { background: #202630; color: #e5e7eb; border-color: #2c3440; }
}
.region-bar .btn.primary { background: #2563eb; border-color: #2563eb; color: #ffffff; }
.region-bar .btn.primary:hover { background: #1d4ed8; border-color: #1d4ed8; }
.region-text { font-weight: 600; font-variant-numeric: tabular-nums; }
.region-sub { color: #6b7280; font-size: 11px; }
@media (prefers-color-scheme: dark) { .region-sub { color: #9ca3af; } }
.region-bar .buttons { margin-left: 2px; }

.busy-body { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 20px 18px 17px; gap: 8px; }
.spinner {
  width: 22px; height: 22px; border-radius: 50%; border: 2.5px solid var(--border); border-top-color: var(--accent);
  animation: printscreen-svg-spin 0.7s linear infinite;
}
@keyframes printscreen-svg-spin { to { transform: rotate(360deg); } }
.busy-title { font-weight: 600; font-size: 13px; }
.busy-hint { color: var(--muted); font-size: 11px; }

.result-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.result-title { font-size: 13px; font-weight: 650; }
.result-meta { color: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.preview {
  border: 1px solid var(--border); border-radius: 7px; background: var(--preview-bg);
  max-height: 220px; overflow: auto; padding: 0; display: block; min-height: 44px;
}
.preview img { display: block; max-width: 100%; height: auto; margin: 0 auto; }
.preview-fallback { display: none; padding: 16px 12px; text-align: center; color: var(--muted); font-size: 11px; }
.warnings {
  border: 1px solid var(--border); border-radius: 7px; padding: 7px 9px; background: var(--warn-bg);
  display: flex; flex-direction: column; gap: 5px; flex: none;
}
.warn-title { font-weight: 700; font-size: 10px; color: var(--warn-fg); text-transform: uppercase; letter-spacing: 0.06em; }
.warn-item { color: var(--fg); font-size: 11px; line-height: 1.4; }
.warn-urls {
  margin: 3px 0 0 14px; padding: 0; color: var(--muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px;
  display: flex; flex-direction: column; gap: 1px;
}
.warn-urls li { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.warn-more { color: var(--muted); font-style: italic; }
.warn-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }

.error-body { padding: 14px 14px 12px; display: flex; flex-direction: column; gap: 8px; }
.error-title { font-size: 13px; font-weight: 650; }
.error-hint { color: var(--muted); font-size: 11px; line-height: 1.45; }
.error-detail {
  margin: 0; padding: 7px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--adv-bg);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px;
  color: var(--fg); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 110px; overflow: auto;
}
`;

const LOGO_SVG =
  '<svg class="logo" viewBox="0 0 20 20" fill="none" aria-hidden="true">' +
  '<rect x="3.2" y="2.4" width="11.6" height="15.2" rx="2" stroke="currentColor" stroke-width="1.5"/>' +
  '<path d="M6.3 7h5.5M6.3 10h5.5M6.3 13h3.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
  '<path d="M14.8 12.2l2.7 2.7m0 0v-2.2m0 2.2h-2.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
  '</svg>';

function esc(value: unknown): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 100 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

class Session {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private view: HTMLDivElement;
  private lang: Lang = initialLang();
  private options: CaptureOptions = { ...DEFAULT_OPTIONS };
  private state: SessionState = 'options';
  private busyPhase: CapturePhase = 'preparing';
  private selection: SelectionRect | null = null;
  private dragStart: { x: number; y: number } | null = null;
  private result: CaptureResult | null = null;
  private previewUrl: string | null = null;
  private errorMessage = '';
  private status: Status | null = null;
  private destroyed = false;
  private previousFocus: Element | null = null;
  private active = false;

  constructor() {
    this.host = document.createElement('div');
    this.host.setAttribute('data-printscreen-svg-root', '');
    this.host.style.cssText =
      'all:initial;position:fixed!important;inset:0!important;z-index:2147483647!important;' +
      'pointer-events:auto!important;display:block!important;';
    this.shadow = this.host.attachShadow({ mode: 'open' });
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      this.shadow.adoptedStyleSheets = [sheet];
    } catch {
      const style = document.createElement('style');
      style.textContent = CSS;
      this.shadow.appendChild(style);
    }
    this.view = document.createElement('div');
    this.shadow.appendChild(this.view);

    this.shadow.addEventListener('click', this.onClick);
    this.shadow.addEventListener('change', this.onChange);
    this.shadow.addEventListener('pointerdown', this.onPointerDown as EventListener);
    this.shadow.addEventListener('pointermove', this.onPointerMove as EventListener);
    this.shadow.addEventListener('pointerup', this.onPointerUp as EventListener);
    this.shadow.addEventListener('pointercancel', this.onPointerUp as EventListener);
    window.addEventListener('keydown', this.onWindowKey, true);
    window.addEventListener('keyup', this.onWindowKey, true);
    window.addEventListener('keypress', this.onWindowKey, true);
  }

  open(): void {
    if (!this.active) {
      this.active = true;
      this.previousFocus = document.activeElement instanceof Element ? document.activeElement : null;
    }
    this.attach();
    this.render();
  }

  private attach(): void {
    if (this.destroyed) return;
    if (!this.host.isConnected) (document.documentElement || document.body).appendChild(this.host);
  }

  private detach(): void {
    this.host.remove();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('keydown', this.onWindowKey, true);
    window.removeEventListener('keyup', this.onWindowKey, true);
    window.removeEventListener('keypress', this.onWindowKey, true);
    this.host.remove();
    if (this.previewUrl) {
      URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = null;
    }
    if (activeSession === this) activeSession = null;
    const focus = this.previousFocus;
    this.previousFocus = null;
    if (focus instanceof HTMLElement && focus.isConnected) {
      try {
        focus.focus({ preventScroll: true });
      } catch {
        // Ignore focus restoration failures.
      }
    }
  }

  private onWindowKey = (event: KeyboardEvent): void => {
    if (this.destroyed) return;
    if (event.type === 'keydown') this.handleKey(event);
    event.stopImmediatePropagation();
    event.stopPropagation();
  };

  private handleKey(event: KeyboardEvent): void {
    if (this.state === 'busy') {
      if (event.key === 'Tab') event.preventDefault();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.onEscape();
      return;
    }
    if (event.key === 'Enter' && this.state === 'region') {
      const active = this.shadow.activeElement;
      const isButton = active instanceof HTMLElement && active.tagName === 'BUTTON';
      if (!isButton && this.selection && this.selection.width >= 4 && this.selection.height >= 4) {
        event.preventDefault();
        void this.startCapture('region');
      }
      return;
    }
    if (event.key === 'Tab') {
      const focusables = this.getFocusables();
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const current = this.shadow.activeElement;
      const index = current instanceof HTMLElement ? focusables.indexOf(current) : -1;
      let next: number;
      if (index === -1) next = event.shiftKey ? focusables.length - 1 : 0;
      else next = (index + (event.shiftKey ? -1 : 1) + focusables.length) % focusables.length;
      event.preventDefault();
      focusables[next]!.focus({ preventScroll: true });
    }
  }

  private getFocusables(): HTMLElement[] {
    const nodes = Array.from(
      this.view.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      ),
    );
    return nodes.filter(node => {
      if (node instanceof HTMLInputElement && node.type === 'radio' && !node.checked) return false;
      if (node.hidden) return false;
      return true;
    });
  }

  private onEscape(): void {
    if (this.state === 'region') {
      this.state = 'options';
      this.selection = null;
      this.dragStart = null;
      this.render();
      return;
    }
    this.destroy();
  }

  private onClick = (event: Event): void => {
    const target = event.target instanceof Element ? event.target : null;
    const actionEl = target?.closest<HTMLElement>('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    switch (action) {
      case 'cancel':
      case 'close':
        event.preventDefault();
        this.destroy();
        break;
      case 'lang':
        event.preventDefault();
        this.lang = this.lang === 'en' ? 'zh' : 'en';
        this.render();
        break;
      case 'primary':
        event.preventDefault();
        if (this.options.scope === 'page') void this.startCapture('page');
        else this.enterRegion();
        break;
      case 'region-back':
        event.preventDefault();
        this.state = 'options';
        this.selection = null;
        this.dragStart = null;
        this.render();
        break;
      case 'region-confirm':
        event.preventDefault();
        if (this.selection && this.selection.width >= 4 && this.selection.height >= 4) {
          void this.startCapture('region');
        }
        break;
      case 'save':
        event.preventDefault();
        void this.saveFile();
        break;
      case 'copy':
        event.preventDefault();
        void this.copySvg();
        break;
      default:
        break;
    }
  };

  private onChange = (event: Event): void => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (input.name === 'scope') {
      this.options.scope = input.value === 'region' ? 'region' : 'page';
      this.syncOptionsView();
      return;
    }
    if (input.name === 'inlineImages') {
      this.options.inlineImages = input.value === 'inline';
      this.syncOptionsView();
      return;
    }
    if (input.type === 'checkbox' && input.dataset.toggle) {
      const key = input.dataset.toggle;
      if (
        key === 'includeFloating' ||
        key === 'preloadLazy' ||
        key === 'includeBackground' ||
        key === 'includeMetadata'
      ) {
        this.options[key] = input.checked;
      }
    }
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (this.state !== 'region') return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-region-toolbar]')) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    const overlay = this.view.querySelector<HTMLElement>('[data-role="overlay"]');
    this.dragStart = { x: event.clientX, y: event.clientY };
    this.selection = { x: Math.round(event.clientX), y: Math.round(event.clientY), width: 0, height: 0 };
    try {
      overlay?.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort.
    }
    this.syncRegionView();
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (this.state !== 'region' || !this.dragStart) return;
    event.preventDefault();
    const startX = this.dragStart.x;
    const startY = this.dragStart.y;
    const left = Math.max(0, Math.min(window.innerWidth, Math.round(Math.min(startX, event.clientX))));
    const top = Math.max(0, Math.min(window.innerHeight, Math.round(Math.min(startY, event.clientY))));
    const right = Math.max(0, Math.min(window.innerWidth, Math.round(Math.max(startX, event.clientX))));
    const bottom = Math.max(0, Math.min(window.innerHeight, Math.round(Math.max(startY, event.clientY))));
    this.selection = { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
    this.syncRegionView();
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (this.state !== 'region' || !this.dragStart) return;
    try {
      const overlay = this.view.querySelector<HTMLElement>('[data-role="overlay"]');
      overlay?.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore capture release failures.
    }
    this.dragStart = null;
    if (
      event.type === 'pointercancel' ||
      !this.selection ||
      this.selection.width < 4 ||
      this.selection.height < 4
    ) {
      this.selection = null;
    }
    this.syncRegionView();
  };

  private enterRegion(): void {
    this.selection = null;
    this.dragStart = null;
    this.state = 'region';
    this.render();
  }

  private render(): void {
    if (this.destroyed) return;
    switch (this.state) {
      case 'options':
        this.view.innerHTML = this.optionsHtml();
        break;
      case 'region':
        this.view.innerHTML = this.regionHtml();
        this.syncRegionView();
        break;
      case 'busy':
        this.view.innerHTML = this.busyHtml();
        break;
      case 'result':
        this.view.innerHTML = this.resultHtml();
        this.bindPreview();
        break;
      case 'error':
        this.view.innerHTML = this.errorHtml();
        break;
    }
    this.focusInitial();
  }

  private focusInitial(): void {
    const target =
      this.view.querySelector<HTMLElement>('[data-autofocus]') ??
      this.getFocusables()[0] ??
      this.view.querySelector<HTMLElement>('button, [tabindex]');
    if (target) {
      try {
        target.focus({ preventScroll: true });
      } catch {
        // Ignore focus failures.
      }
    }
  }

  private headerHtml(showClose: boolean, closeAction: 'cancel' | 'close' = 'close'): string {
    return (
      '<div class="header">' +
      LOGO_SVG +
      `<span class="brand">${esc(t(this.lang, 'brand'))}</span>` +
      `<span class="tagline">${esc(t(this.lang, 'tagline'))}</span>` +
      '<span class="spacer"></span>' +
      `<button type="button" class="ghost lang" data-action="lang">${esc(t(this.lang, 'langButton'))}</button>` +
      (showClose
        ? `<button type="button" class="ghost icon-btn" data-action="${closeAction}" aria-label="${esc(t(this.lang, 'close'))}" title="${esc(t(this.lang, 'close'))}">×</button>`
        : '') +
      '</div>'
    );
  }

  private toggleRow(
    key: 'includeFloating' | 'preloadLazy' | 'includeBackground' | 'includeMetadata',
    labelKey: MessageKey,
    descKey: MessageKey,
    disabled = false,
  ): string {
    const checked = this.options[key] ? ' checked' : '';
    const disabledAttr = disabled ? ' disabled' : '';
    return (
      `<div class="row${disabled ? ' disabled' : ''}" data-row="${key}">` +
      '<div class="row-text">' +
      `<div class="row-label">${esc(t(this.lang, labelKey))}</div>` +
      `<div class="row-desc" data-desc="${key}">${esc(t(this.lang, descKey))}</div>` +
      '</div>' +
      `<input type="checkbox" class="switch" data-toggle="${key}" aria-label="${esc(t(this.lang, labelKey))}"${checked}${disabledAttr}>` +
      '</div>'
    );
  }

  private optionsHtml(): string {
    const l = this.lang;
    const isRegion = this.options.scope === 'region';
    const scopePage = !isRegion ? ' checked' : '';
    const scopeRegion = isRegion ? ' checked' : '';
    const inlineChecked = this.options.inlineImages ? ' checked' : '';
    const linkedChecked = this.options.inlineImages ? '' : ' checked';
    return (
      '<div class="backdrop">' +
      `<div class="panel" role="dialog" aria-modal="true" aria-label="${esc(t(l, 'heading'))}" tabindex="-1" data-autofocus data-role="options">` +
      this.headerHtml(true, 'cancel') +
      '<div class="body">' +
      '<div>' +
      `<div class="field-label">${esc(t(l, 'scope'))}</div>` +
      '<div class="seg" role="radiogroup">' +
      `<label><input type="radio" name="scope" value="page"${scopePage}><span>${esc(t(l, 'scopePage'))}</span></label>` +
      `<label><input type="radio" name="scope" value="region"${scopeRegion}><span>${esc(t(l, 'scopeRegion'))}</span></label>` +
      '</div>' +
      '</div>' +
      '<div>' +
      `<div class="field-label">${esc(t(l, 'images'))}</div>` +
      '<div class="seg" role="radiogroup">' +
      `<label><input type="radio" name="inlineImages" value="inline"${inlineChecked}><span>${esc(t(l, 'imagesInline'))}</span></label>` +
      `<label><input type="radio" name="inlineImages" value="linked"${linkedChecked}><span>${esc(t(l, 'imagesLinked'))}</span></label>` +
      '</div>' +
      `<div class="hint" data-hint="images">${esc(t(l, this.options.inlineImages ? 'imagesInlineHint' : 'imagesLinkedHint'))}</div>` +
      '</div>' +
      `<fieldset class="advanced"><legend>${esc(t(l, 'advanced'))}</legend>` +
      this.toggleRow(
        'includeFloating',
        'floating',
        isRegion ? 'floatingRegionDesc' : 'floatingDesc',
        isRegion,
      ) +
      this.toggleRow('preloadLazy', 'lazy', isRegion ? 'lazyRegionDesc' : 'lazyDesc', isRegion) +
      this.toggleRow('includeBackground', 'background', 'backgroundDesc') +
      this.toggleRow('includeMetadata', 'metadata', 'metadataDesc') +
      '</fieldset>' +
      '</div>' +
      '<div class="footer">' +
      `<span class="local-note">${esc(t(l, 'localOnly'))}</span>` +
      '<div class="buttons">' +
      `<button type="button" class="btn" data-action="cancel">${esc(t(l, 'cancel'))}</button>` +
      `<button type="button" class="btn primary" data-action="primary" data-role="primary">${esc(t(l, isRegion ? 'selectRegion' : 'capturePage'))}</button>` +
      '</div>' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  private syncOptionsView(): void {
    const l = this.lang;
    const isRegion = this.options.scope === 'region';
    const primary = this.view.querySelector<HTMLElement>('[data-role="primary"]');
    if (primary) primary.textContent = t(l, isRegion ? 'selectRegion' : 'capturePage');
    const hint = this.view.querySelector<HTMLElement>('[data-hint="images"]');
    if (hint) hint.textContent = t(l, this.options.inlineImages ? 'imagesInlineHint' : 'imagesLinkedHint');
    for (const key of ['includeFloating', 'preloadLazy'] as const) {
      const row = this.view.querySelector<HTMLElement>(`[data-row="${key}"]`);
      const input = this.view.querySelector<HTMLInputElement>(`[data-toggle="${key}"]`);
      const desc = this.view.querySelector<HTMLElement>(`[data-desc="${key}"]`);
      if (row) row.classList.toggle('disabled', isRegion);
      if (input) input.disabled = isRegion;
      if (desc) {
        const descKey: MessageKey =
          key === 'includeFloating'
            ? isRegion
              ? 'floatingRegionDesc'
              : 'floatingDesc'
            : isRegion
              ? 'lazyRegionDesc'
              : 'lazyDesc';
        desc.textContent = t(l, descKey);
      }
    }
  }

  private regionHtml(): string {
    return (
      '<div class="overlay" data-role="overlay" tabindex="-1" data-autofocus>' +
      '<div class="region-box" data-role="region-box" hidden></div>' +
      '<div class="region-bar" data-region-toolbar data-role="region-bar"></div>' +
      '</div>'
    );
  }

  private syncRegionView(): void {
    const l = this.lang;
    const box = this.view.querySelector<HTMLElement>('[data-role="region-box"]');
    const bar = this.view.querySelector<HTMLElement>('[data-role="region-bar"]');
    if (!box || !bar) return;
    const sel = this.selection;
    const hasSelection = !!sel && sel.width >= 4 && sel.height >= 4;
    if (hasSelection && sel) {
      box.hidden = false;
      box.style.left = `${sel.x}px`;
      box.style.top = `${sel.y}px`;
      box.style.width = `${sel.width}px`;
      box.style.height = `${sel.height}px`;
    } else {
      box.hidden = true;
    }
    if (hasSelection && sel) {
      bar.innerHTML =
        `<span class="region-text">${sel.width} × ${sel.height} px</span>` +
        `<span class="region-sub">· ${esc(t(l, 'regionRedrawHint'))}</span>` +
        '<span class="buttons">' +
        `<button type="button" class="btn" data-action="region-back">${esc(t(l, 'regionBack'))}</button>` +
        `<button type="button" class="btn primary" data-action="region-confirm">${esc(t(l, 'regionConfirm', { w: sel.width, h: sel.height }))}</button>` +
        '</span>';
    } else {
      bar.innerHTML =
        `<span class="region-text">${esc(t(l, 'regionDrag'))}</span>` +
        `<span class="region-sub">· ${esc(t(l, 'regionEsc'))}</span>`;
    }
    if (document.activeElement === this.host || this.shadow.activeElement === null) {
      const overlay = this.view.querySelector<HTMLElement>('[data-role="overlay"]');
      overlay?.focus({ preventScroll: true });
    }
  }

  private busyHtml(): string {
    const l = this.lang;
    const titleKey: Record<CapturePhase, MessageKey> = {
      preparing: 'busyPreparing',
      lazy: 'busyLazy',
      capturing: 'busyCapturing',
      inlining: 'busyInlining',
    };
    return (
      '<div class="backdrop">' +
      `<div class="panel busy" role="dialog" aria-modal="true" aria-busy="true" aria-label="${esc(t(l, 'brand'))}">` +
      this.headerHtml(false) +
      '<div class="busy-body">' +
      '<div class="spinner" aria-hidden="true"></div>' +
      `<div class="busy-title" data-role="busy-title">${esc(t(l, titleKey[this.busyPhase]))}</div>` +
      `<div class="busy-hint">${esc(t(l, 'busyHint'))}</div>` +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  private updateBusyTitle(): void {
    if (this.state !== 'busy') return;
    const el = this.view.querySelector<HTMLElement>('[data-role="busy-title"]');
    if (!el) return;
    const titleKey: Record<CapturePhase, MessageKey> = {
      preparing: 'busyPreparing',
      lazy: 'busyLazy',
      capturing: 'busyCapturing',
      inlining: 'busyInlining',
    };
    el.textContent = t(this.lang, titleKey[this.busyPhase]);
  }

  private warningsHtml(result: CaptureResult): string {
    const l = this.lang;
    const items: string[] = [];
    for (const warning of result.warnings) {
      items.push(this.warningHtml(warning));
    }
    if (result.bytes > LARGE_FILE_BYTES) {
      items.push(
        `<li class="warn-item">${esc(t(l, 'warnLargeFile', { size: formatBytes(result.bytes) }))}</li>`,
      );
    }
    if (items.length === 0) return '';
    return (
      '<div class="warnings">' +
      `<div class="warn-title">${esc(t(l, 'notes'))}</div>` +
      `<ul class="warn-list">${items.join('')}</ul>` +
      '</div>'
    );
  }

  private warningHtml(warning: CaptureWarning): string {
    const l = this.lang;
    switch (warning.code) {
      case 'unresolvedImages': {
        const urls = warning.items ?? [];
        const shown = urls.slice(0, 4);
        const remaining = (warning.count ?? urls.length) - shown.length;
        const list = shown.length
          ? '<ul class="warn-urls">' +
            shown.map(url => `<li title="${esc(url)}">${esc(url)}</li>`).join('') +
            (remaining > 0 ? `<li class="warn-more">${esc(t(l, 'moreItems', { n: remaining }))}</li>` : '') +
            '</ul>'
          : '';
        return (
          '<li class="warn-item">' +
          esc(t(l, 'warnUnresolved', { n: warning.count ?? urls.length })) +
          list +
          '</li>'
        );
      }
      case 'linkedImages':
        return `<li class="warn-item">${esc(t(l, 'warnLinked', { n: warning.count ?? 0 }))}</li>`;
      case 'unsupported':
        return `<li class="warn-item">${esc(t(l, 'warnUnsupported', { items: (warning.items ?? []).join(', ') }))}</li>`;
      case 'unloadedImages':
        return `<li class="warn-item">${esc(t(l, 'warnUnloaded', { n: warning.count ?? 0 }))}</li>`;
      default:
        return '';
    }
  }

  private statusHtml(): string {
    if (!this.status) return '<span class="status" data-role="status"></span>';
    const cls = this.status.kind === 'ok' ? 'status ok' : 'status err';
    return `<span class="${cls}" data-role="status" role="status">${esc(
      t(this.lang, this.status.key, this.status.params),
    )}</span>`;
  }

  private resultHtml(): string {
    const l = this.lang;
    const result = this.result;
    if (!result) return '';
    const time = result.durationMs < 1000 ? (result.durationMs / 1000).toFixed(2) : (result.durationMs / 1000).toFixed(1);
    const meta = t(l, 'resultMeta', {
      w: result.width,
      h: result.height,
      size: formatBytes(result.bytes),
      time,
    });
    return (
      '<div class="backdrop">' +
      `<div class="panel result" role="dialog" aria-modal="true" aria-label="${esc(t(l, 'resultTitle'))}" tabindex="-1" data-autofocus data-role="result">` +
      this.headerHtml(true, 'close') +
      '<div class="body">' +
      '<div class="result-head">' +
      `<div class="result-title">${esc(t(l, 'resultTitle'))}</div>` +
      `<div class="result-meta">${esc(meta)}</div>` +
      '</div>' +
      `<div class="preview" data-role="preview">` +
      `<img data-role="preview-img" alt="${esc(t(l, 'previewAlt'))}">` +
      `<div class="preview-fallback" data-role="preview-fallback">${esc(t(l, 'previewUnavailable'))}</div>` +
      '</div>' +
      this.warningsHtml(result) +
      '</div>' +
      '<div class="footer">' +
      this.statusHtml() +
      '<div class="buttons">' +
      `<button type="button" class="btn" data-action="copy">${esc(t(l, 'copySvg'))}</button>` +
      `<button type="button" class="btn primary" data-action="save">${esc(t(l, 'saveAs'))}</button>` +
      '</div>' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  private bindPreview(): void {
    const img = this.view.querySelector<HTMLImageElement>('[data-role="preview-img"]');
    const box = this.view.querySelector<HTMLElement>('[data-role="preview"]');
    const fallback = this.view.querySelector<HTMLElement>('[data-role="preview-fallback"]');
    if (!img || !box || !fallback || !this.previewUrl) return;
    img.addEventListener('error', () => {
      img.style.display = 'none';
      fallback.style.display = 'block';
    });
    img.addEventListener('load', () => {
      box.scrollTop = 0;
      box.scrollLeft = 0;
    });
    img.src = this.previewUrl;
  }

  private errorHtml(): string {
    const l = this.lang;
    return (
      '<div class="backdrop">' +
      `<div class="panel error" role="dialog" aria-modal="true" aria-label="${esc(t(l, 'errorTitle'))}" tabindex="-1" data-autofocus data-role="error">` +
      this.headerHtml(false) +
      '<div class="error-body">' +
      `<div class="error-title">${esc(t(l, 'errorTitle'))}</div>` +
      `<div class="error-hint">${esc(t(l, 'errorHint'))}</div>` +
      `<pre class="error-detail">${esc(this.errorMessage || 'Unknown error')}</pre>` +
      '</div>' +
      '<div class="footer">' +
      '<div class="buttons">' +
      `<button type="button" class="btn primary" data-action="close">${esc(t(l, 'close'))}</button>` +
      '</div>' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  private async startCapture(scope: Scope): Promise<void> {
    if (this.state === 'busy' || this.destroyed) return;
    const selection = scope === 'region' ? this.selection : null;
    if (scope === 'region' && (!selection || selection.width < 4 || selection.height < 4)) return;

    const options: CaptureOptions = { ...this.options, scope };
    this.busyPhase = 'preparing';
    this.state = 'busy';
    this.render();

    try {
      const result = await captureSvg(options, selection, {
        progress: phase => {
          if (this.destroyed) return;
          this.busyPhase = phase;
          this.updateBusyTitle();
        },
        detach: () => {
          this.detach();
        },
        attach: () => {
          if (!this.destroyed) this.attach();
        },
      });
      if (this.destroyed) return;
      if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
      this.result = result;
      this.previewUrl = URL.createObjectURL(result.blob);
      this.status = null;
      this.state = 'result';
      this.attach();
      this.render();
    } catch (error) {
      if (this.destroyed) return;
      this.errorMessage = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      this.state = 'error';
      this.attach();
      this.render();
    }
  }

  private updateStatusDom(): void {
    const el = this.view.querySelector<HTMLElement>('[data-role="status"]');
    if (!el) return;
    el.className = this.status ? `status ${this.status.kind === 'ok' ? 'ok' : 'err'}` : 'status';
    el.textContent = this.status ? t(this.lang, this.status.key, this.status.params) : '';
  }

  private setStatus(status: Status | null): void {
    this.status = status;
    this.updateStatusDom();
  }

  private async saveFile(): Promise<void> {
    const result = this.result;
    if (!result) return;
    const picker = (window as unknown as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;
    if (typeof picker === 'function') {
      try {
        const handle = await picker.call(window, {
          suggestedName: result.filename,
          types: [{ description: 'SVG image', accept: { 'image/svg+xml': ['.svg'] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(result.blob);
        await writable.close();
        if (this.destroyed) return;
        this.setStatus({ kind: 'ok', key: 'statusSaved', params: { name: result.filename } });
        return;
      } catch (error) {
        const name = (error as { name?: string } | null)?.name;
        if (name === 'AbortError') return;
        // Fall through to an anchor download when the picker is unavailable.
      }
    }
    try {
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = result.filename;
      anchor.rel = 'noopener';
      anchor.style.cssText = 'position:fixed;left:-10000px;top:0;opacity:0;';
      (document.body || document.documentElement).appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      if (this.destroyed) return;
      this.setStatus({ kind: 'ok', key: 'statusDownload', params: { name: result.filename } });
    } catch {
      if (this.destroyed) return;
      this.setStatus({ kind: 'err', key: 'statusSaveFailed' });
    }
  }

  private legacyCopy(text: string): boolean {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.cssText = 'position:fixed;left:-10000px;top:0;opacity:0;';
    (document.body || document.documentElement).appendChild(textarea);
    try {
      textarea.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      textarea.remove();
    }
  }

  private async copySvg(): Promise<void> {
    const result = this.result;
    if (!result) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(result.svg);
      if (this.destroyed) return;
      this.setStatus({ kind: 'ok', key: 'statusCopied' });
    } catch {
      if (this.destroyed) return;
      const ok = this.legacyCopy(result.svg);
      if (ok) this.setStatus({ kind: 'ok', key: 'statusCopied' });
      else this.setStatus({ kind: 'err', key: 'statusCopyFailed' });
    }
  }
}

let activeSession: Session | null = null;

export function run(): void {
  if (activeSession) activeSession.destroy();
  const session = new Session();
  activeSession = session;
  session.open();
}
