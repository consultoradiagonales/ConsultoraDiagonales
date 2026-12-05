(function () {
  const cache = new Map();
  const assetsOrigin = window.location.origin;

  function prepareMarkup(markup, sourceUrl) {
    const doc = new DOMParser().parseFromString(String(markup || ''), 'text/html');
    // Las vistas heredadas pueden representar contenido restringido.
    doc.querySelectorAll('meta[name="robots" i]').forEach(node => node.remove());
    const robots = doc.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    doc.head.append(robots);
    const imageReplacements = { 'LOGO consultora.png': 'logo-completo.png?v=20261204', 'drCdm1JPm_720x0__1.jpg': 'drCdm1JPm_720x0__1.jpg' };
    doc.querySelectorAll('img[src]').forEach(img => {
      const value = img.getAttribute('src');
      if (/^(?:Isotipo )?Consultora Diagonales$/i.test(img.alt.trim()) || /(?:logo-completo|isotipo|LOGO(?:%20| )consultora)\.png(?:\?|$)/i.test(value)) {
        img.src = `${assetsOrigin}/assets/img/logo-completo.png?v=20261204`;
        img.removeAttribute('srcset');
        return;
      }
      if (/^(data:|blob:|https?:)/i.test(value)) return;
      const replacement = imageReplacements[decodeURIComponent(value).replace(/^\.\//, '')];
      if (replacement) img.src = `${assetsOrigin}/assets/img/${replacement}`;
    });
    doc.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]').forEach(node => node.remove());
    const brandStyle = doc.createElement('link');
    brandStyle.rel = 'stylesheet';
    brandStyle.href = `${assetsOrigin}/assets/css/brand-2026.css?v=20261203-transparent`;
    doc.head.append(brandStyle);
    const brandIcon = doc.createElement('link');
    brandIcon.rel = 'icon';
    brandIcon.href = `${assetsOrigin}/assets/img/logo-32.png?v=20261204`;
    doc.head.append(brandIcon);
    if (!doc.querySelector('meta[name="viewport"]')) {
      const viewport = doc.createElement('meta');
      viewport.name = 'viewport';
      viewport.content = 'width=device-width, initial-scale=1, viewport-fit=cover';
      doc.head.append(viewport);
    }
    doc.querySelectorAll('base').forEach(node => node.remove());
    if (!('speechSynthesis' in window)) doc.querySelectorAll('script:not([src])').forEach(script => {
      script.textContent = script.textContent.replace(/window\.speechSynthesis\.onvoiceschanged\s*=/g, 'if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged =');
    });
    const base = doc.createElement('base');
    base.href = new URL(sourceUrl, assetsOrigin).href;
    doc.head.prepend(base);
    if (!doc.querySelector('[data-cd-responsive]')) {
      const style = doc.createElement('link');
      style.rel = 'stylesheet';
      style.href = `${assetsOrigin}/assets/css/responsive.css?v=20261102`;
      style.setAttribute('data-cd-responsive', '');
      doc.head.append(style);
      const script = doc.createElement('script');
      script.src = `${assetsOrigin}/assets/js/report-responsive.js?v=20261102`;
      script.defer = true;
      doc.body.append(script);
    }
    const viewerStyle = doc.createElement('style');
    viewerStyle.setAttribute('data-cd-viewer-brand', '');
    viewerStyle.textContent = `
      nav.top { position: sticky !important; top: 0 !important; z-index: 100 !important; display: flex !important; align-items: center !important; min-height: 52px !important; height: auto !important; padding: 0 12px !important; background: #f6fcfc !important; border-bottom: 1px solid #c7e3e6 !important; box-shadow: 0 3px 10px rgba(3,27,45,.06) !important; }
      nav.top .brand { display: none !important; }
      nav.top ul { display: flex !important; flex: 1 1 auto !important; gap: 2px !important; min-width: 0 !important; width: 100% !important; margin: 0 !important; padding: 0 !important; overflow-x: auto !important; white-space: nowrap !important; scrollbar-width: thin !important; }
      nav.top a { display: inline-flex !important; align-items: center !important; min-height: 50px !important; padding: 0 12px !important; color: #0a1628 !important; font: 600 14px/1.2 Inter, system-ui, sans-serif !important; text-decoration: none !important; }
      nav.top a:hover, nav.top a.active, nav.top a[aria-current] { color: #0d6068 !important; background: #eaf7f9 !important; }
      .sb { border: 0 !important; border-bottom: 3px solid #0d6068 !important; border-right: 2px solid #0d6068 !important; border-radius: 0 0 9px 0 !important; box-shadow: 5px 5px 12px rgba(4,49,74,.07) !important; }
      .sb.t { border-right-color: #1bbfcc !important; }
      @media (max-width: 600px) { nav.top { padding-inline: 8px !important; } nav.top a { padding-inline: 11px !important; font-size: 13px !important; } }
    `;
    doc.head.append(viewerStyle);
    return '<!doctype html>\n' + doc.documentElement.outerHTML;
  }

  function accessUrl(reportId, target, embed = false) {
    const config = window.CD_SUPABASE || {};
    if (!config.url || !reportId) return "";
    const url = new URL("/functions/v1/report-access", config.url);
    url.searchParams.set("report", reportId);
    url.searchParams.set("target", target);
    if (embed) url.searchParams.set("embed", "1");
    const visitorId = validatedVisitorId();
    if (visitorId) url.searchParams.set("visitor_id", visitorId);
    return url.href;
  }

  function validatedVisitorId() {
    try {
      const contact = JSON.parse(localStorage.getItem("cd:contact") || "{}");
      const gmailValidated = Boolean(contact.visitor_id) && localStorage.getItem("cd:gmail_verified") === contact.visitor_id;
      const phoneValidated = Boolean(contact.phone) && localStorage.getItem("cd:phone_verified") === contact.phone;
      const statusValidated = ["phone_verified", "gmail_verified"].includes(String(contact.phone_validation_status || ""));
      if (!contact.phone || !(gmailValidated || phoneValidated || statusValidated)) return "";
      let visitorId = contact.visitor_id || localStorage.getItem("cd:visitor_id");
      if (!visitorId) {
        visitorId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `visitor-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        localStorage.setItem("cd:visitor_id", visitorId);
      }
      return visitorId;
    } catch (_) {
      return "";
    }
  }

  async function htmlBlobUrl(source, sourceHint = '') {
    const url = String(source || "");
    if (!url) throw new Error("sin origen");
    if (cache.has(url)) return cache.get(url);
    const response = await fetch(url, { credentials: "omit", redirect: "follow" });
    if (!response.ok) {
      const error = new Error(`No se pudo abrir el informe (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    const markup = await response.text();
    const blobUrl = URL.createObjectURL(new Blob([prepareMarkup(markup, sourceHint || response.url || url)], { type: "text/html; charset=utf-8" }));
    cache.set(url, blobUrl);
    return blobUrl;
  }

  window.CDReportHtml = {
    accessUrl,
    prepareMarkup,
    htmlBlobUrl,
    reportHtmlBlobUrl: (reportId, sourceHint) => htmlBlobUrl(accessUrl(reportId, "html", true), sourceHint),
  };
})();
