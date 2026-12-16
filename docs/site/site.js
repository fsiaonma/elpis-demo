(function () {
  const KEY = 'resume-studio.site.lang';

  function setLang(lang) {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    // 切换按钮自己也带 data-lang，不能跟着被藏起来。
    document.querySelectorAll('[data-lang]:not(.lang-switch button)').forEach((el) => {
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

  // 卡片上跟着鼠标的光斑。
  document.querySelectorAll('.feature-card, .pipeline-step, .gallery-card').forEach((card) => {
    card.addEventListener('pointermove', (event) => {
      const box = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${event.clientX - box.left}px`);
      card.style.setProperty('--my', `${event.clientY - box.top}px`);
    });
  });

  // 滚动到的时候再浮现。同一排的卡片依次出来。
  const targets = document.querySelectorAll(
    '.section-head, .feature-card, .pipeline-step, .gallery-card, .elpis-band, .hero-stats, .gallery-stats',
  );
  if ('IntersectionObserver' in window && targets.length > 0) {
    document.documentElement.classList.add('js');
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    targets.forEach((el) => {
      const siblings = el.parentElement ? [...el.parentElement.children] : [];
      el.style.setProperty('--delay', `${Math.min(siblings.indexOf(el), 6) * 0.07}s`);
      el.classList.add('reveal');
      observer.observe(el);
    });
  }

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