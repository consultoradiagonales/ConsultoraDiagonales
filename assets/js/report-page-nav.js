(() => {
  const toggle = document.querySelector('[data-report-menu-toggle]');
  const menu = document.querySelector('[data-report-mobile-menu]');
  if (!toggle || !menu) return;
  const setOpen = open => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    menu.classList.toggle('is-open', open);
    menu.hidden = !open;
  };
  setOpen(false);
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setOpen(false)));
})();

(function () {
  if (document.querySelector('[data-report-frame], script[data-cd-report-consultation]')) return;
  const script = document.createElement('script');
  script.src = new URL('report-consultation.js?v=20261213-plans', document.currentScript.src).href;
  script.defer = true;
  script.setAttribute('data-cd-report-consultation', '');
  document.head.append(script);
})();
