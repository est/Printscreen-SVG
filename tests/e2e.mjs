import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const fixturesDir = path.join(root, 'tests', 'fixtures');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertEqual(actual, expected, label = 'Value') {
  if (actual !== expected) {
    throw new Error(
      `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

function assertContains(haystack, needle, label = 'String') {
  if (!String(haystack).includes(needle)) {
    const preview = String(haystack).slice(0, 400);
    throw new Error(`${label}: expected to contain ${JSON.stringify(needle)}. Got: ${JSON.stringify(preview)}`);
  }
}

function assertNotContains(haystack, needle, label = 'String') {
  if (String(haystack).includes(needle)) {
    throw new Error(`${label}: expected NOT to contain ${JSON.stringify(needle)}`);
  }
}

function startServer(handler) {
  const server = http.createServer(handler);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, port: address.port, origin: `http://127.0.0.1:${address.port}` });
    });
  });
}

async function main() {
  try {
    await fs.access(path.join(distDir, 'loader.js'));
  } catch {
    throw new Error('dist/loader.js is missing. Run "npm run build" first.');
  }

  const appServer = await startServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(url.pathname);
      let filePath;
      if (pathname.startsWith('/fixtures/')) {
        const rel = pathname.slice('/fixtures/'.length);
        filePath = path.resolve(fixturesDir, rel);
        if (!filePath.startsWith(fixturesDir + path.sep)) throw new Error('forbidden');
      } else {
        const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        filePath = path.resolve(distDir, rel);
        if (!filePath.startsWith(distDir + path.sep)) throw new Error('forbidden');
        const info = await fs.stat(filePath).catch(() => null);
        if (info?.isDirectory()) filePath = path.join(filePath, 'index.html');
      }
      const body = await fs.readFile(filePath);
      res.writeHead(200, {
        'content-type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  });

  // Cross-origin server intentionally sends no CORS headers, so fetch() from the app origin fails.
  const blockedServer = await startServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const filePath = path.resolve(fixturesDir, url.pathname.replace(/^\/+/, ''));
      if (!filePath.startsWith(fixturesDir + path.sep)) throw new Error('forbidden');
      const body = await fs.readFile(filePath);
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  });

  const baseUrl = appServer.origin;
  const blockedUrl = `${blockedServer.origin}/test.png`;
  const fixtureUrl = name => `${baseUrl}/fixtures/${name}`;

  const channel = process.env.PRTSVG_CHANNEL || (process.env.CI ? undefined : 'msedge');
  const browser = await chromium.launch(channel ? { channel, headless: true } : { headless: true });
  const results = [];

  async function withPage(options, fn) {
    const context = await browser.newContext({
      viewport: { width: 900, height: 700 },
      locale: 'en-US',
      permissions: ['clipboard-read', 'clipboard-write'],
      ...options,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    try {
      await fn(page);
      if (pageErrors.length > 0) {
        throw new Error(`Uncaught page errors: ${pageErrors.join(' | ')}`);
      }
    } finally {
      await context.close();
    }
  }

  async function test(name, fn) {
    const started = Date.now();
    try {
      await fn();
      results.push({ name, ok: true });
      console.log(`ok ${results.length} - ${name} (${Date.now() - started} ms)`);
    } catch (error) {
      results.push({ name, ok: false, error });
      console.log(`not ok ${results.length} - ${name}`);
      console.log(String(error?.stack || error).split('\n').map(line => `  ${line}`).join('\n'));
    }
  }

  async function openApp(page) {
    await page.evaluate(async () => {
      window.__prtsvg = await import('/loader.js');
      window.__prtsvg.run();
    });
    await page.locator('[data-role="options"]').waitFor({ state: 'attached', timeout: 5000 });
  }

  async function waitForResult(page) {
    await page.locator('[data-role="result"]').waitFor({ state: 'attached', timeout: 20000 });
  }

  async function waitForStatus(page, predicate) {
    await page.waitForFunction(predicate, null, { timeout: 5000 });
  }

  async function copySvg(page) {
    await page.locator('[data-action="copy"]').click();
    await page.waitForFunction(() => {
      const host = document.querySelector('[data-prtsvg-root]');
      const status = host?.shadowRoot?.querySelector('[data-role="status"]');
      return !!status && (status.classList.contains('ok') || status.classList.contains('err'));
    }, null, { timeout: 5000 });
    const status = await page.locator('[data-role="status"]').innerText();
    assertEqual(status, 'Copied SVG source to clipboard.', 'Copy status');
    return page.evaluate(() => navigator.clipboard.readText());
  }

  async function inspectSvg(page, source) {
    return page.evaluate(svgSource => {
      const doc = new DOMParser().parseFromString(svgSource, 'image/svg+xml');
      const errorNode = doc.querySelector('parsererror');
      const root = doc.documentElement;
      const xlink = 'http://www.w3.org/1999/xlink';
      const images = Array.from(doc.querySelectorAll('image')).map(el => ({
        href:
          el.getAttributeNS(xlink, 'href') ||
          el.getAttribute('xlink:href') ||
          el.getAttribute('href') ||
          '',
      }));
      const bg = doc.querySelector('rect[data-prtsvg-background]');
      const header = doc.querySelector('g[data-tag="header"]');
      const chat = doc.querySelector('g.chat');
      return {
        parseError: errorNode ? errorNode.textContent : null,
        rootName: root.localName,
        width: root.getAttribute('width'),
        height: root.getAttribute('height'),
        viewBox: root.getAttribute('viewBox'),
        title: doc.querySelector('svg > title')?.textContent ?? null,
        desc: doc.querySelector('svg > desc')?.textContent ?? null,
        hasStyle: root.querySelector('style') !== null,
        hasComments: svgSource.includes('<!--'),
        hasFontFace: svgSource.includes('@font-face'),
        bgRect: bg
          ? {
              fill: bg.getAttribute('fill'),
              x: bg.getAttribute('x'),
              y: bg.getAttribute('y'),
              width: bg.getAttribute('width'),
              height: bg.getAttribute('height'),
            }
          : null,
        images,
        text: root.textContent,
        headerHidden: header ? header.getAttribute('opacity') === '0' : null,
        chatHidden: chat ? chat.getAttribute('opacity') === '0' : null,
      };
    }, source);
  }

  async function auditTranslations(page) {
    return page.evaluate(() => {
      const missing = [];
      let attributes = 0;
      const nodes = document.querySelectorAll(
        '[data-en], [data-zh], [data-en-html], [data-zh-html]',
      );
      for (const el of nodes) {
        const label = `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${
          typeof el.className === 'string' && el.className ? '.' + el.className.split(/\s+/)[0] : ''
        }`;
        for (const lang of ['en', 'zh']) {
          const textKey = `data-${lang}`;
          const htmlKey = `data-${lang}-html`;
          const hasText = el.hasAttribute(textKey);
          const hasHtml = el.hasAttribute(htmlKey);
          if (!hasText && !hasHtml) {
            missing.push(`${label} [${lang}]`);
            continue;
          }
          attributes++;
          const value = hasHtml ? el.getAttribute(htmlKey) : el.getAttribute(textKey);
          if (!value || !value.trim()) missing.push(`${label} [${lang}] empty`);
        }
      }
      return { attributes, missing };
    });
  }

  await test('modal shows all options, language switch, focus trap and key isolation', async () => {
    await withPage({}, async page => {
      await page.goto(fixtureUrl('basic.html'));
      await page.locator('#fixture-button').focus();
      await openApp(page);

      const panel = page.locator('[data-role="options"]');
      const text = await panel.innerText();
      for (const label of [
        'Capture scope',
        'Whole page',
        'Region',
        'Images',
        'Inline',
        'Keep links',
        'ADVANCED',
        'Fixed & sticky elements',
        'Preload lazy content',
        'Include page background',
        'Embed source URL and time',
        'Runs locally. Nothing is uploaded.',
        'Cancel',
        'Capture page',
      ]) {
        assertContains(text, label, 'Options panel');
      }
      assertEqual(await page.locator('fieldset.advanced').count(), 1, 'Advanced fieldset count');
      assertEqual(await page.locator('[data-toggle]').count(), 4, 'Advanced toggle count');
      assert(await page.locator('input[name="scope"][value="page"]').isChecked(), 'Whole page default');
      assert(await page.locator('input[name="inlineImages"][value="inline"]').isChecked(), 'Inline images default');
      assert(await page.locator('[data-toggle="includeFloating"]').isChecked(), 'Floating default on');
      assert(!(await page.locator('[data-toggle="preloadLazy"]').isChecked()), 'Lazy default off');
      assert(await page.locator('[data-toggle="includeBackground"]').isChecked(), 'Background default on');
      assert(await page.locator('[data-toggle="includeMetadata"]').isChecked(), 'Metadata default on');

      for (let i = 0; i < 14; i++) {
        await page.keyboard.press('Tab');
        const focus = await page.evaluate(() => {
          const host = document.querySelector('[data-prtsvg-root]');
          return {
            hostFocused: document.activeElement === host,
            inside: !!host?.shadowRoot?.activeElement,
          };
        });
        assert(focus.hostFocused && focus.inside, `Focus escaped the modal after Tab ${i + 1}`);
      }

      await page.evaluate(() => {
        window.__keyLeaks = [];
        window.addEventListener('keydown', event => window.__keyLeaks.push(event.key));
      });
      await page.keyboard.press('a');

      await page.locator('[data-action="lang"]').click();
      const zhText = await panel.innerText();
      for (const label of [
        '捕获范围',
        '整页',
        '区域',
        '高级',
        '固定与吸顶元素',
        '预加载懒加载内容',
        '包含页面背景',
        '写入来源网址与时间',
        '捕获整页',
      ]) {
        assertContains(zhText, label, 'Chinese options panel');
      }
      assertContains(await page.locator('.tagline').innerText(), '页面 → SVG 归档');
      await page.locator('[data-action="lang"]').click();
      assertContains(await panel.innerText(), 'Capture scope', 'Switched back to English');

      await page.keyboard.press('Escape');
      assertEqual(await page.locator('[data-prtsvg-root]').count(), 0, 'Host removed after Escape');
      assertEqual(
        await page.evaluate(() => document.activeElement?.id),
        'fixture-button',
        'Focus restored to previous element',
      );
      assertEqual(
        await page.evaluate(() => window.__keyLeaks.length),
        0,
        'Page keydown listener must not receive modal keys',
      );

      await openApp(page);
      await page.evaluate(() => window.__prtsvg.run());
      assertEqual(await page.locator('[data-prtsvg-root]').count(), 1, 'Double run keeps one host');
      await page.locator('button.btn[data-action="cancel"]').click();
      assertEqual(await page.locator('[data-prtsvg-root]').count(), 0, 'Host removed after Cancel');
    });
  });

  await test('Chinese browser locale starts modal in Chinese', async () => {
    await withPage({ locale: 'zh-CN' }, async page => {
      await page.goto(fixtureUrl('basic.html'));
      await openApp(page);
      const text = await page.locator('[data-role="options"]').innerText();
      assertContains(text, '捕获范围');
      assertContains(text, '高级');
      assertContains(await page.locator('[data-action="lang"]').innerText(), 'EN');
    });
  });

  await test('whole-page capture is self-contained, restores the page and saves via picker', async () => {
    await withPage({}, async page => {
      await page.goto(fixtureUrl('basic.html'));
      await page.waitForFunction(() => {
        const img = document.getElementById('png-img');
        return img && img.complete && img.naturalWidth > 0;
      });
      await page.evaluate(() => window.scrollTo(0, 150));
      await openApp(page);
      await page.evaluate(() => {
        window.__picker = { calls: [], bytes: 0, closed: false, type: '' };
        window.showSaveFilePicker = async options => {
          window.__picker.calls.push(options);
          return {
            createWritable: async () => ({
              write: async data => {
                window.__picker.bytes = data.size ?? data.length ?? 0;
                window.__picker.type = data.type ?? '';
              },
              close: async () => {
                window.__picker.closed = true;
              },
            }),
          };
        };
      });

      await page.locator('[data-action="primary"]').click();
      await waitForResult(page);
      const resultText = await page.locator('[data-role="result"]').innerText();
      assertContains(resultText, 'SVG archive ready');
      const meta = /(\d+) × (\d+) px/.exec(resultText);
      assert(meta, `Result meta should include dimensions: ${resultText}`);
      assertEqual(Number(meta[1]), 900, 'Capture width');
      const captureHeight = Number(meta[2]);
      assert(captureHeight > 1400, `Capture height should cover the page, got ${captureHeight}`);
      assertContains(
        resultText,
        'Not captured by dom-to-svg (may appear blank): iframe ×1.',
        'Unsupported element note',
      );

      await page.waitForFunction(() => {
        const host = document.querySelector('[data-prtsvg-root]');
        const img = host?.shadowRoot?.querySelector('[data-role="preview-img"]');
        return !!img && img.complete && img.naturalWidth > 0;
      }, null, { timeout: 5000 });

      const svg = await copySvg(page);
      const info = await inspectSvg(page, svg);
      assertEqual(info.parseError, null, 'SVG parse error');
      assertEqual(info.rootName, 'svg');
      assertEqual(Number(info.width), 900, 'SVG width');
      assertEqual(Number(info.height), captureHeight, 'SVG height');
      assertEqual(info.viewBox, `0 0 900 ${captureHeight}`, 'SVG viewBox');
      assertEqual(info.title, 'Fixture Page', 'SVG title metadata');
      assertContains(info.desc || '', `Source: ${fixtureUrl('basic.html')}`, 'SVG desc source');
      assertContains(info.desc || '', 'Captured: ', 'SVG desc capture time');
      assertContains(info.desc || '', 'Generator: PrtSvg', 'SVG desc generator');
      assert(info.bgRect, 'Base background rect should exist');
      assertEqual(info.bgRect.fill, 'rgb(248, 250, 252)', 'Background rect fill');
      assertEqual(info.hasStyle, false, 'Generated style block stripped');
      assertEqual(info.hasFontFace, false, 'No embedded @font-face');
      assertEqual(info.hasComments, false, 'Library comments stripped');
      for (const phrase of [
        'Fixture Heading Text',
        'This is a paragraph with some',
        'Gradient Box',
        'Button label',
        'Bottom Content',
        'Footer Text',
        'Sticky Header',
        'Chat',
      ]) {
        assertContains(info.text, phrase, 'SVG text content');
      }
      assertEqual(info.headerHidden, false, 'Sticky header visible by default');
      assertEqual(info.chatHidden, false, 'Fixed chat visible by default');
      assert(info.images.length >= 1, 'PNG <image> should exist');
      assert(
        info.images.every(img => img.href.startsWith('data:image/png;base64,')),
        `All images should be inline PNG data URIs, got: ${info.images.map(i => i.href.slice(0, 48)).join(', ')}`,
      );
      assert(!/xlink:href="https?:/.test(svg), 'Self-contained SVG should have no external image URLs');

      const pageState = await page.evaluate(() => ({
        scrollY: window.scrollY,
        htmlStyle: document.documentElement.getAttribute('style'),
        bodyStyle: document.body.getAttribute('style'),
        headerOpacity: getComputedStyle(document.getElementById('site-header')).opacity,
        chatOpacity: getComputedStyle(document.getElementById('chat')).opacity,
        bodyBg: getComputedStyle(document.body).backgroundColor,
      }));
      assertEqual(pageState.scrollY, 150, 'Scroll position restored');
      assertEqual(pageState.htmlStyle, null, 'html inline style restored');
      assertEqual(pageState.bodyStyle, null, 'body inline style restored');
      assertEqual(pageState.headerOpacity, '1', 'Header opacity restored');
      assertEqual(pageState.chatOpacity, '1', 'Chat opacity restored');
      assertEqual(pageState.bodyBg, 'rgb(248, 250, 252)', 'Body background restored');

      await page.locator('[data-action="save"]').click();
      await waitForStatus(page, () => {
        const host = document.querySelector('[data-prtsvg-root]');
        const status = host?.shadowRoot?.querySelector('[data-role="status"]');
        return !!status && status.textContent.startsWith('Saved ');
      });
      const savedStatus = await page.locator('[data-role="status"]').innerText();
      const savedName = /^Saved (.+)$/.exec(savedStatus)?.[1];
      assert(savedName, `Unexpected save status: ${savedStatus}`);
      assert(
        /^Fixture Page-page-\d{8}-\d{6}\.svg$/.test(savedName),
        `Unexpected filename: ${savedName}`,
      );
      const picker = await page.evaluate(() => window.__picker);
      assertEqual(picker.calls.length, 1, 'Picker call count');
      assertEqual(picker.calls[0].suggestedName, savedName, 'Picker suggested name');
      assert(
        picker.calls[0].types?.[0]?.accept?.['image/svg+xml']?.includes('.svg'),
        'Picker SVG accept type',
      );
      assert(picker.bytes > 1000, `Writable should receive SVG bytes, got ${picker.bytes}`);
      assertContains(picker.type, 'image/svg+xml', 'Blob MIME type');
      assertEqual(picker.closed, true, 'Writable closed');

      await page.locator('[data-action="close"]').click();
      assertEqual(await page.locator('[data-prtsvg-root]').count(), 0, 'Host removed after close');
    });
  });

  await test('region capture clips to the dragged viewport rectangle', async () => {
    await withPage({}, async page => {
      await page.goto(fixtureUrl('basic.html'));
      await openApp(page);
      await page.locator('label:has(input[name="scope"][value="region"])').click();
      assertEqual(await page.locator('[data-action="primary"]').innerText(), 'Select region…', 'Primary button label');
      assert(await page.locator('[data-toggle="includeFloating"]').isDisabled(), 'Floating toggle disabled for region');
      assert(await page.locator('[data-toggle="preloadLazy"]').isDisabled(), 'Lazy toggle disabled for region');
      assertEqual(
        await page.locator('[data-desc="includeFloating"]').innerText(),
        'Whole-page captures only.',
        'Floating description in region mode',
      );

      await page.locator('[data-action="primary"]').click();
      await page.locator('[data-role="overlay"]').waitFor({ state: 'attached' });
      await page.keyboard.press('Escape');
      await page.locator('[data-role="options"]').waitFor({ state: 'attached' });
      assertEqual(await page.locator('[data-role="overlay"]').count(), 0, 'Esc closes region overlay');
      assert(await page.locator('input[name="scope"][value="region"]').isChecked(), 'Region scope kept');

      await page.locator('[data-action="primary"]').click();
      await page.locator('[data-role="overlay"]').waitFor({ state: 'attached' });
      await page.mouse.move(100, 120);
      await page.mouse.down();
      await page.mouse.move(250, 210, { steps: 5 });
      await page.mouse.move(400, 320, { steps: 5 });
      await page.mouse.up();
      assertContains(
        await page.locator('[data-role="region-bar"]').innerText(),
        '300 × 200 px',
        'Region toolbar dimensions',
      );
      await page.locator('[data-action="region-confirm"]').click();
      await waitForResult(page);
      const resultText = await page.locator('[data-role="result"]').innerText();
      assertContains(resultText, '300 × 200 px', 'Region result meta');

      const svg = await copySvg(page);
      const info = await inspectSvg(page, svg);
      assertEqual(info.parseError, null, 'SVG parse error');
      assertEqual(info.viewBox, '100 120 300 200', 'Region viewBox');
      assertEqual(Number(info.width), 300, 'Region SVG width');
      assertEqual(Number(info.height), 200, 'Region SVG height');
    });
  });

  await test('options: linked images, transparent background, no metadata, hide floating', async () => {
    await withPage({}, async page => {
      await page.goto(fixtureUrl('basic.html'));
      await openApp(page);
      await page.locator('label:has(input[name="inlineImages"][value="linked"])').click();
      assertContains(
        await page.locator('[data-hint="images"]').innerText(),
        'Smaller file. Linked images break offline.',
        'Linked images hint',
      );
      for (const key of ['includeFloating', 'includeBackground', 'includeMetadata']) {
        await page.locator(`[data-toggle="${key}"]`).click();
        assert(!(await page.locator(`[data-toggle="${key}"]`).isChecked()), `${key} should be off`);
      }

      await page.locator('[data-action="primary"]').click();
      await waitForResult(page);
      const resultText = await page.locator('[data-role="result"]').innerText();
      assertContains(
        resultText,
        '1 image(s) are kept as external links and will not render offline.',
        'Linked image note',
      );

      const svg = await copySvg(page);
      const info = await inspectSvg(page, svg);
      assertEqual(info.parseError, null, 'SVG parse error');
      assertEqual(info.title, null, 'Title metadata omitted');
      assertEqual(info.desc, null, 'Desc metadata omitted');
      assertEqual(info.bgRect, null, 'Background rect omitted');
      assertEqual(info.hasStyle, false, 'No style block');
      assertEqual(info.hasComments, false, 'No comments');
      assertNotContains(info.text, 'Sticky Header', 'Hidden sticky header text');
      assertNotContains(info.text, 'Chat', 'Hidden fixed chat text');
      assertEqual(info.headerHidden, true, 'Sticky header group opacity 0');
      assertEqual(info.chatHidden, true, 'Fixed chat group opacity 0');
      assertContains(info.text, 'Fixture Heading Text', 'Body text preserved');
      assertContains(info.text, 'Bottom Content', 'Bottom content preserved');
      const external = info.images.filter(img => img.href.startsWith('http'));
      const inline = info.images.filter(img => img.href.startsWith('data:'));
      assertEqual(external.length, 1, 'One linked external image');
      assertContains(external[0].href, `${baseUrl}/fixtures/test.png`, 'Linked image URL');
      assert(inline.length >= 1, 'CSS background data URL remains in output');

      const state = await page.evaluate(() => ({
        htmlStyle: document.documentElement.getAttribute('style'),
        bodyStyle: document.body.getAttribute('style'),
        headerOpacity: getComputedStyle(document.getElementById('site-header')).opacity,
        chatOpacity: getComputedStyle(document.getElementById('chat')).opacity,
        bodyBg: getComputedStyle(document.body).backgroundColor,
      }));
      assertEqual(state.htmlStyle, null, 'html style restored');
      assertEqual(state.bodyStyle, null, 'body style restored');
      assertEqual(state.headerOpacity, '1', 'Header opacity restored');
      assertEqual(state.chatOpacity, '1', 'Chat opacity restored');
      assertEqual(state.bodyBg, 'rgb(248, 250, 252)', 'Body background restored');
    });
  });

  await test('preload lazy content scrolls and captures JS-injected content', async () => {
    await withPage({}, async page => {
      await page.goto(fixtureUrl('lazy.html'));
      await page.evaluate(() => window.scrollTo(0, 200));
      await openApp(page);

      await page.locator('[data-action="primary"]').click();
      await waitForResult(page);
      const firstSvg = await copySvg(page);
      const firstInfo = await inspectSvg(page, firstSvg);
      assertEqual(firstInfo.parseError, null, 'SVG parse error (without preload)');
      assertNotContains(firstInfo.text, 'Late loaded content appeared after scrolling.', 'Content before scrolling');
      assertEqual(firstInfo.images.length, 0, 'No images exist without preloading');
      assertEqual(await page.evaluate(() => window.scrollY), 200, 'Scroll restored without preload');
      await page.locator('[data-action="close"]').click();

      await openApp(page);
      await page.locator('[data-toggle="preloadLazy"]').click();
      assert(await page.locator('[data-toggle="preloadLazy"]').isChecked(), 'Preload toggle checked');
      await page.locator('[data-action="primary"]').click();
      await waitForResult(page);
      const secondSvg = await copySvg(page);
      const secondInfo = await inspectSvg(page, secondSvg);
      assertEqual(secondInfo.parseError, null, 'SVG parse error (with preload)');
      assertContains(
        secondInfo.text,
        'Late loaded content appeared after scrolling.',
        'Lazy-injected content captured',
      );
      assertContains(secondInfo.text, 'Bottom of the page.', 'Bottom copy captured');
      assert(
        secondInfo.images.some(img => img.href.startsWith('data:image/png;base64,')),
        'Lazy image should be embedded as a data URI',
      );
      assertEqual(await page.evaluate(() => window.scrollY), 200, 'Scroll restored after preload');
      assert(
        await page.evaluate(() => {
          const img = document.getElementById('late-img');
          return !!img && img.complete && img.naturalWidth > 0;
        }),
        'Lazy image loaded after preload',
      );
    });
  });

  await test('cross-origin image without CORS is reported and kept external', async () => {
    await withPage({}, async page => {
      await page.goto(fixtureUrl('blocked.html'));
      await page.evaluate(async url => {
        const img = document.getElementById('blocked-img');
        img.src = url;
        await img.decode().catch(() => {});
      }, blockedUrl);
      await page.waitForFunction(() => {
        const ok = document.getElementById('ok-img');
        const blocked = document.getElementById('blocked-img');
        return (
          ok && ok.complete && ok.naturalWidth > 0 &&
          blocked && blocked.complete && blocked.naturalWidth > 0
        );
      });

      await openApp(page);
      await page.locator('[data-action="primary"]').click();
      await waitForResult(page);
      const resultText = await page.locator('[data-role="result"]').innerText();
      assertContains(
        resultText,
        'Could not embed 1 resource(s); external URLs remain:',
        'Unresolved resource note',
      );
      const warnUrls = await page.locator('.warn-urls li').allInnerTexts();
      assert(
        warnUrls.some(item => item.includes(blockedUrl)),
        `Warning URL list should include ${blockedUrl}, got: ${warnUrls.join(', ')}`,
      );

      const svg = await copySvg(page);
      const info = await inspectSvg(page, svg);
      assertEqual(info.parseError, null, 'SVG parse error');
      const inlineImages = info.images.filter(img => img.href.startsWith('data:image/png;base64,'));
      const externalImages = info.images.filter(img => img.href.startsWith(blockedServer.origin));
      assertEqual(inlineImages.length, 1, 'Same-origin image embedded');
      assertEqual(externalImages.length, 1, 'Blocked image kept as external URL');
      assertContains(externalImages[0].href, blockedUrl, 'Blocked image URL');
      assertContains(info.text, 'Blocked Resource Fixture', 'Page text captured');
    });
  });

  await test('save falls back to download and ignores picker AbortError', async () => {
    await withPage({}, async page => {
      await page.goto(fixtureUrl('basic.html'));
      await openApp(page);
      await page.evaluate(() => {
        window.showSaveFilePicker = undefined;
      });
      const downloads = [];
      page.on('download', download => downloads.push(download));

      await page.locator('[data-action="primary"]').click();
      await waitForResult(page);
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 5000 }),
        page.locator('[data-action="save"]').click(),
      ]);
      const filename = download.suggestedFilename();
      assert(/^Fixture Page-page-\d{8}-\d{6}\.svg$/.test(filename), `Download filename: ${filename}`);
      const savedPath = await download.path();
      assert(savedPath, 'Download should have a saved file path');
      const content = await fs.readFile(savedPath, 'utf8');
      assert(content.length > 1000, 'Downloaded content is non-empty');
      assert(content.startsWith('<svg'), 'Downloaded file starts with <svg');
      assertContains(content, 'Fixture Heading Text', 'Downloaded SVG content');

      await waitForStatus(page, () => {
        const host = document.querySelector('[data-prtsvg-root]');
        const status = host?.shadowRoot?.querySelector('[data-role="status"]');
        return !!status && status.textContent.startsWith('Download started:');
      });
      const downloadStatus = await page.locator('[data-role="status"]').innerText();
      assertContains(downloadStatus, `Download started: ${filename}`, 'Download status');

      await page.evaluate(() => {
        window.showSaveFilePicker = async () => {
          throw new DOMException('User cancelled', 'AbortError');
        };
      });
      await page.locator('[data-action="save"]').click();
      await page.waitForTimeout(250);
      assertEqual(
        await page.locator('[data-role="status"]').innerText(),
        downloadStatus,
        'AbortError leaves status unchanged',
      );
      assertEqual(downloads.length, 1, 'AbortError must not trigger a fallback download');
    });
  });

  await test('docs page: bookmarklet generation, copy actions, bilingual switch and demo capture', async () => {
    await withPage({ viewport: { width: 1280, height: 900 } }, async page => {
      await page.goto(`${baseUrl}/`);
      assertContains(await page.title(), 'PrtSvg', 'Docs title');
      const loaderUrl = `${baseUrl}/loader.js`;
      const expectedBookmarklet =
        'javascript:(()=>{import(' +
        JSON.stringify(loaderUrl) +
        ').then(m=>m.run()).catch(e=>alert("PrtSvg: "+(e&&e.message||e)))})()';
      const expectedSnippet = `import(${JSON.stringify(loaderUrl)}).then(m=>m.run())`;
      assertEqual(await page.locator('#bookmarklet').getAttribute('href'), expectedBookmarklet, 'Bookmarklet href');
      assertEqual(await page.locator('#bookmarklet-code').textContent(), expectedBookmarklet, 'Bookmarklet code');
      assertEqual(await page.locator('#snippet-code').textContent(), expectedSnippet, 'Snippet code');
      assertEqual(await page.locator('[data-loader-url]').textContent(), loaderUrl, 'Loader URL text');

      await page.locator('#bookmarklet').click();
      assertContains(await page.locator('#install-status').innerText(), 'Drag the PrtSvg button', 'Drag hint');
      assertEqual(page.url(), `${baseUrl}/`, 'Bookmarklet click should not navigate');

      await page.locator('#copy-bookmarklet').click();
      await waitForStatus(page, () => document.getElementById('install-status').textContent.includes('Bookmarklet copied.'));
      assertEqual(await page.evaluate(() => navigator.clipboard.readText()), expectedBookmarklet, 'Copied bookmarklet');
      await page.locator('#copy-snippet').click();
      await waitForStatus(page, () => document.getElementById('install-status').textContent.includes('Console snippet copied.'));
      assertEqual(await page.evaluate(() => navigator.clipboard.readText()), expectedSnippet, 'Copied snippet');

      const auditEn = await auditTranslations(page);
      assert(auditEn.attributes > 20, `Expected translated attributes, got ${auditEn.attributes}`);
      assertEqual(auditEn.missing.length, 0, `Missing EN translations: ${auditEn.missing.join(', ')}`);
      await page.locator('[data-lang-toggle]').first().click();
      assertEqual(await page.getAttribute('html', 'lang'), 'zh-CN', 'html lang after switch');
      assertContains(await page.title(), '把任意页面归档为单个 SVG', 'Chinese title');
      assertContains(await page.locator('h1').innerText(), '把任意页面归档为单个 SVG', 'Chinese h1');
      const auditZh = await auditTranslations(page);
      assertEqual(auditZh.missing.length, 0, `Missing ZH translations: ${auditZh.missing.join(', ')}`);
      assertEqual(await page.evaluate(() => localStorage.getItem('prtsvg.lang')), 'zh', 'Language persisted');
      await page.reload();
      assertContains(await page.locator('h1').innerText(), '把任意页面归档为单个 SVG', 'Chinese persists after reload');
      await page.goto(`${baseUrl}/?lang=en`);
      assertContains(await page.locator('h1').innerText(), 'Archive any page as a single SVG.', '?lang=en overrides stored language');
      assertContains(
        await page.locator('.hero-facts').innerText(),
        '<text>',
        'Hero fact shows escaped <text> code',
      );

      await page.goto(`${baseUrl}/demo.html?lang=en`);
      assertContains(
        await page.locator('h1').innerText(),
        'A field guide to keeping what you read.',
        'Demo h1 EN',
      );
      const demoEn = await auditTranslations(page);
      assertEqual(demoEn.missing.length, 0, `Missing demo EN translations: ${demoEn.missing.join(', ')}`);
      await page.locator('[data-lang-toggle]').first().click();
      assertContains(
        await page.locator('h1').innerText(),
        '把读过的东西留住的实地指南',
        'Demo h1 ZH',
      );
      const demoZh = await auditTranslations(page);
      assertEqual(demoZh.missing.length, 0, `Missing demo ZH translations: ${demoZh.missing.join(', ')}`);
      assertContains(await page.locator('.log-table th').first().innerText(), '标题', 'Demo table ZH');
      assertContains(await page.title(), 'PrtSvg 演示页', 'Demo title ZH');

      await page.goto(`${baseUrl}/demo.html?lang=en`);
      await page.waitForFunction(() => {
        const img = document.querySelector('.hero-figure img');
        return img && img.complete && img.naturalWidth > 0;
      });
      await openApp(page);
      await page.locator('[data-action="primary"]').click();
      await waitForResult(page);
      const resultText = await page.locator('[data-role="result"]').innerText();
      assertContains(resultText, 'SVG archive ready', 'Demo capture result');
      const svg = await copySvg(page);
      const info = await inspectSvg(page, svg);
      assertEqual(info.parseError, null, 'Demo SVG parse error');
      assertEqual(Number(info.width), 1280, 'Demo SVG width');
      assertContains(info.text, 'Reading log', 'Demo SVG text');
      assertContains(info.text, 'A field guide to keeping what you read.', 'Demo SVG heading');
      assert(
        info.images.some(img => img.href.startsWith('data:image/png;base64,')),
        'Demo hero image embedded as data URI',
      );
      assert(info.bgRect, 'Demo background rect exists');
    });
  });

  await browser.close();
  await Promise.all([
    new Promise(resolve => appServer.server.close(resolve)),
    new Promise(resolve => blockedServer.server.close(resolve)),
  ]);

  const failed = results.filter(result => !result.ok);
  if (failed.length > 0) {
    console.error(`\n${failed.length} of ${results.length} tests failed: ${failed.map(r => r.name).join('; ')}`);
    process.exitCode = 1;
  } else {
    console.log(`\nAll ${results.length} tests passed.`);
  }
}

main().catch(error => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
