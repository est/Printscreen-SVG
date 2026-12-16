(() => {
  const STORAGE_KEY = 'printscreen-svg.lang';
  const LANGS = ['en', 'zh'];

  const messages = {
    en: { dragHint: 'Drag the button to your bookmarks bar.' },
    zh: { dragHint: '把按钮拖到书签栏。' },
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
    for (const el of document.querySelectorAll('[data-en], [data-zh]')) {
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

  function init() {
    applyLang(lang);

    for (const btn of document.querySelectorAll('[data-lang-toggle]')) {
      btn.addEventListener('click', () => setLang(lang === 'en' ? 'zh' : 'en'));
    }

    const loaderUrl = new URL('loader.js', location.href).href;
    const bookmarklet =
      'javascript:(()=>{import(' +
      JSON.stringify(loaderUrl) +
      ').then(m=>m.run()).catch(e=>alert("Printscreen-SVG: "+(e&&e.message||e)))})()';
    const snippet = 'import(' + JSON.stringify(loaderUrl) + ').then(m=>m.run())';

    const snippetCode = document.getElementById('snippet-code');
    if (snippetCode) snippetCode.textContent = snippet;

    const bookmarkletLink = document.getElementById('bookmarklet');
    const statusEl = document.getElementById('install-status');
    if (bookmarkletLink) {
      bookmarkletLink.setAttribute('href', bookmarklet);
      bookmarkletLink.addEventListener('click', event => {
        // Clicking should not navigate the docs page; dragging installs the bookmarklet.
        event.preventDefault();
        if (statusEl) statusEl.textContent = messages[lang].dragHint;
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
