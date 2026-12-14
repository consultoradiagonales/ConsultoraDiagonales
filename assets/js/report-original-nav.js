(() => {
  const header = document.createElement('header');
  header.className = 'cd-site-bar';
  header.innerHTML = '<div class="cd-site-bar__inner"><a class="cd-site-bar__brand" href="/" aria-label="Consultora Diagonales: inicio"><img src="/assets/img/logo-completo.png?v=20261204" alt="Consultora Diagonales"></a><nav class="cd-site-bar__nav" aria-label="Navegación principal"><a href="/">Inicio</a><a href="/servicios/">Servicios</a><a href="/repositorio/" aria-current="page">Radiografías</a><a href="/perspectivas/">Perspectivas</a><a href="/contacto/">Contacto</a></nav><button class="cd-site-bar__toggle" type="button" aria-label="Abrir menú" aria-expanded="false" aria-controls="cd-report-mobile-menu"><span></span><span></span><span></span></button></div><nav class="cd-site-bar__mobile" id="cd-report-mobile-menu" aria-label="Navegación móvil" hidden><a href="/">Inicio</a><a href="/servicios/">Servicios</a><a href="/repositorio/">Radiografías</a><a href="/perspectivas/">Perspectivas</a><a href="/contacto/">Contacto</a></nav>';
  document.body.prepend(header);
  const toggle = header.querySelector('.cd-site-bar__toggle');
  const menu = header.querySelector('.cd-site-bar__mobile');
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    menu.classList.toggle('is-open', open);
    menu.hidden = !open;
  });
})();

(function () {
  if (document.querySelector('[data-report-frame], script[data-cd-report-consultation]')) return;
  const script = document.createElement('script');
  script.src = new URL('report-consultation.js?v=20261213-plans', document.currentScript.src).href;
  script.defer = true;
  script.setAttribute('data-cd-report-consultation', '');
  document.head.append(script);
})();
