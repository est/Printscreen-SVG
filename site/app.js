(() => {
  const STORAGE_KEY = 'prtsvg.lang';
  const LANGS = ['en', 'zh'];

  const messages = {
    en: {
      copiedBookmarklet: 'Bookmarklet copied.',
      copiedSnippet: 'Console snippet copied.',
      copiedLoader: 'Loader URL copied.',
      dragHint: 'Drag the PrtSvg button to your bookmarks bar.',
      copyFailed: 'Could not copy automatically. Select the code and copy it manually.',
    },
    zh: {
      copiedBookmarklet: '书签代码已复制。',
      copiedSnippet: '控制台代码已复制。',
      copiedLoader: '加载器地址已复制。',
      dragHint: '请把 PrtSvg 按钮拖到书签栏。',
      copyFailed: '无法自动复制，请手动选中代码复制。',
    },
  };

  function readInitialLang() {
    try {
      const fromQuery = new URLSearchParams(location.search).get('lang');
      if (fromQuery && LANGS.includes(fromQuery)) return fromQuery;
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && LANGS.includes(saved)) return saved;
    } catch {
      // Storage/URL access can be restricted; default to English.
    }
    return 'en';
  }

  let lang = readInitialLang();

  function applyLang(next) {
    lang = next;
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    for (const el of document.querySelectorAll('[data-en], [data-zh], [data-en-html], [data-zh-html]')) {
      const html = el.getAttribute(`data-${lang}-html`);
      if (html !== null) {
        el.innerHTML = html;
        continue;
      }
      const text = el.getAttribute(`data-${lang}`);
      if (text !== null) el.textContent = text;
    }
    for (const btn of document.querySelectorAll('[data-lang-toggle]')) {
      btn.setAttribute('aria-pressed', lang === 'zh' ? 'true' : 'false');
    }
    document.documentElement.dataset.lang = lang;
  }

  function setLang(next) {
    if (!LANGS.includes(next)) return;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures.
    }
    applyLang(next);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fall through to the textarea fallback.
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function init() {
    applyLang(lang);

    for (const btn of document.querySelectorAll('[data-lang-toggle]')) {
      btn.addEventListener('click', () => setLang(lang === 'en' ? 'zh' : 'en'));
    }

    const loaderUrl = new URL('loader.js', location.href).href;
    const bookmarklet =
      'javascript:(()=>{import(' +
      JSON.stringify(loaderUrl) +
      ').then(m=>m.run()).catch(e=>alert("PrtSvg: "+(e&&e.message||e)))})()';
    const snippet = 'import(' + JSON.stringify(loaderUrl) + ').then(m=>m.run())';

    for (const el of document.querySelectorAll('[data-loader-url]')) {
      el.textContent = loaderUrl;
    }

    const bookmarkletLink = document.getElementById('bookmarklet');
    const bookmarkletCode = document.getElementById('bookmarklet-code');
    const snippetCode = document.getElementById('snippet-code');
    const statusEl = document.getElementById('install-status');
    if (bookmarkletCode) bookmarkletCode.textContent = bookmarklet;
    if (snippetCode) snippetCode.textContent = snippet;
    if (bookmarkletLink) {
      bookmarkletLink.setAttribute('href', bookmarklet);
      bookmarkletLink.addEventListener('click', event => {
        // Clicking should not navigate the docs page; dragging installs the bookmarklet.
        event.preventDefault();
        showStatus('dragHint');
      });
    }

    let statusTimer = 0;
    function showStatus(key) {
      if (!statusEl) return;
      statusEl.textContent = messages[lang][key] || '';
      statusEl.dataset.state = key === 'copyFailed' ? 'error' : 'ok';
      window.clearTimeout(statusTimer);
      statusTimer = window.setTimeout(() => {
        if (statusEl) {
          statusEl.textContent = '';
          delete statusEl.dataset.state;
        }
      }, 4000);
    }

    const copyBookmarklet = document.getElementById('copy-bookmarklet');
    if (copyBookmarklet) {
      copyBookmarklet.addEventListener('click', async () => {
        showStatus((await copyText(bookmarklet)) ? 'copiedBookmarklet' : 'copyFailed');
      });
    }
    const copySnippet = document.getElementById('copy-snippet');
    if (copySnippet) {
      copySnippet.addEventListener('click', async () => {
        showStatus((await copyText(snippet)) ? 'copiedSnippet' : 'copyFailed');
      });
    }
    const copyLoader = document.getElementById('copy-loader-url');
    if (copyLoader) {
      copyLoader.addEventListener('click', async () => {
        showStatus((await copyText(loaderUrl)) ? 'copiedLoader' : 'copyFailed');
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
