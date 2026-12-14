(function () {
  const siteOrigin = new URL(document.currentScript.src).origin;

  function boot() {
    if (document.querySelector('[data-report-consultation]')) return;
    // Navigation and footer contact links are not editorial invitations.
    const equivalent = [...document.querySelectorAll('a[href]')].some(link => {
      if (link.closest('header, nav, footer, [data-footer]')) return false;
      const destination = new URL(link.getAttribute('href'), document.baseURI);
      return /\/contacto(?:\/|$)|wa\.me|api\.whatsapp\.com/.test(destination.href)
        && /consult|caso|propuesta|análisis|analisis|contact|trabaj/i.test(link.textContent);
    });
    if (equivalent) return;

    const style = document.createElement('style');
    style.textContent = `
      .cd-report-consultation { box-sizing:border-box; width:calc(100% - 32px); max-width:960px; margin:32px auto; padding:clamp(20px,4vw,40px); border:1px solid #D0EEF2; border-radius:16px; background:#EAF7F9; color:#0A1628; font-family:Inter,Montserrat,sans-serif; text-align:left; }
      .cd-report-consultation h2 { max-width:32ch; margin:0 0 16px; color:#0A1628; font:700 24pt/1.2 Inter,Montserrat,sans-serif; text-transform:none; letter-spacing:normal; }
      .cd-report-consultation p { max-width:65ch; margin:0 0 24px; color:#3D4F63; font:400 12pt/1.65 Inter,Montserrat,sans-serif; }
      .cd-report-consultation a { display:inline-flex; align-items:center; justify-content:center; box-sizing:border-box; min-height:48px; max-width:100%; padding:12px 24px; border-radius:12px; background:#0D6068; color:#fff; font:600 12pt/1.5 Inter,Montserrat,sans-serif; text-decoration:none; }
      .cd-report-consultation a { margin:4px 4px 4px 0; }
      .cd-report-consultation a:hover { background:#0A1628; }
      .cd-report-consultation a:focus-visible { outline:3px solid #0A1628; outline-offset:4px; }
      @media(max-width:600px) { .cd-report-consultation h2 { font-size:20pt; } }
    `;
    document.head.append(style);
    const section = document.createElement('section');
    section.className = 'cd-report-consultation';
    section.setAttribute('data-report-consultation', '');
    section.setAttribute('aria-labelledby', 'cd-report-consultation-title');
    section.innerHTML = '<h2 id="cd-report-consultation-title">¿Necesitás un análisis para una decisión de tu organización?</h2><p>En Consultora Diagonales podemos estudiar tu caso. Contanos qué necesitás resolver, en qué territorio y para cuándo, y acordamos una propuesta de trabajo.</p><a href="' + siteOrigin + '/contacto/index.html?plan=prueba#contacto-form" target="_top">Solicitar una prueba</a> <a href="' + siteOrigin + '/contacto/index.html#planes" target="_top">Ver planes de pago</a>';
    const footer = document.querySelector('footer.site-footer, footer[data-footer], body > footer, footer');
    if (footer) footer.before(section);
    else (document.querySelector('main') || document.body).append(section);

    // The site's delegated click listener already records ui_click locally.
    // Embedded reports can reuse the host's tracker without counting a lead.
    section.querySelectorAll('a').forEach(link => link.addEventListener('click', event => {
      if (typeof window.trackEvent === 'function') return;
      try {
        if (window.parent !== window && typeof window.parent.trackEvent === 'function') {
          window.parent.trackEvent('ui_click', {
            click_type: 'internal', element: 'a', label: event.currentTarget.textContent,
            href: event.currentTarget.href, source: 'report_consultation'
          }, true);
        }
      } catch (_) { /* Cross-origin readers keep ordinary link navigation. */ }
    }));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
