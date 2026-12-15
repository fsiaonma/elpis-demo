(function () {
  const KEY = 'resume-studio.site.lang';

  function setLang(lang) {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.querySelectorAll('[data-lang]').forEach((el) => {
      const show = el.getAttribute('data-lang') === lang;
      if (show) el.removeAttribute('hidden');
      else el.setAttribute('hidden', '');
    });
    document.querySelectorAll('.lang-switch button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.lang === lang);
    });
    try {
      localStorage.setItem(KEY, lang);
    } catch (_) {
      /* ignore */
    }
  }

  document.querySelectorAll('.lang-switch button').forEach((btn) => {
    btn.addEventListener('click', () => setLang(btn.dataset.lang || 'zh'));
  });

  let initial = 'zh';
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'en' || saved === 'zh') initial = saved;
  } catch (_) {
    /* ignore */
  }
  setLang(initial);

  document.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const text = btn.getAttribute('data-copy') || '';
      try {
        await navigator.clipboard.writeText(text);
        const prev = btn.textContent;
        btn.textContent = document.documentElement.lang.startsWith('zh') ? '已复制' : 'Copied';
        setTimeout(() => {
          btn.textContent = prev;
        }, 1600);
      } catch (_) {
        /* ignore */
      }
    });
  });
})();