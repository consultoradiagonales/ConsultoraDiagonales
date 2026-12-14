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
      nav.top { display: none !important; }
      .sb { border: 0 !important; border-bottom: 3px solid #0d6068 !important; border-right: 2px solid #0d6068 !important; border-radius: 0 0 9px 0 !important; box-shadow: 5px 5px 12px rgba(4,49,74,.07) !important; }
      .sb.t { border-right-color: #1bbfcc !important; }
    `;
    doc.head.append(viewerStyle);
    // A storage <base> is needed for assets, but must not take fragment links
    // out of the blob document displayed by the reader.
    const navigation = doc.createElement('script');
    navigation.setAttribute('data-cd-fragment-navigation', '');
    navigation.textContent = '(' + function () {
      document.addEventListener('click', function (event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest && event.target.closest('a[href]');
        if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
        const raw = link.getAttribute('href');
        const destination = new URL(raw, document.baseURI);
        const source = new URL(document.baseURI);
        if (!destination.hash || (raw.charAt(0) !== '#' &&
          (destination.origin !== source.origin || destination.pathname !== source.pathname || destination.search !== source.search))) return;
        let id;
        try { id = decodeURIComponent(destination.hash.slice(1)); } catch (_) { return; }
        const target = document.getElementById(id) || document.getElementsByName(id)[0];
        if (!target) return;
        event.preventDefault();
        // location.hash resolves against this document, never the storage base.
        window.location.hash = destination.hash;
        target.scrollIntoView({ block: 'start' });
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      });
    }.toString() + ')();';
    doc.querySelectorAll('script[data-cd-fragment-navigation]').forEach(node => node.remove());
    doc.body.append(navigation);
    if (!doc.querySelector('script[data-cd-report-consultation]')) {
      const script = doc.createElement('script');
      script.src = `${assetsOrigin}/assets/js/report-consultation.js?v=20261213-plans`;
      script.defer = true;
      script.setAttribute('data-cd-report-consultation', '');
      doc.body.append(script);
    }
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

  async function htmlBlobUrl(source, sourceHint = '', preserveOriginal = false, headers = {}) {
    const url = String(source || "");
    if (!url) throw new Error("sin origen");
    const cacheKey = `${preserveOriginal ? 'original:' : 'report:'}${url}`;
    if (!preserveOriginal && cache.has(cacheKey)) return cache.get(cacheKey);
    const response = await fetch(url, { credentials: "omit", redirect: "follow", headers });
    if (!response.ok) {
      const error = new Error(`No se pudo abrir el informe (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    const content = preserveOriginal ? await response.arrayBuffer() : prepareMarkup(await response.text(), sourceHint || response.url || url);
    const blobUrl = URL.createObjectURL(new Blob([content], { type: preserveOriginal ? "text/html" : "text/html; charset=utf-8" }));
    if (!preserveOriginal) cache.set(cacheKey, blobUrl);
    return blobUrl;
  }

  window.CDReportHtml = {
    accessUrl,
    prepareMarkup,
    htmlBlobUrl,
    originalHtmlBlobUrl: (source, headers) => htmlBlobUrl(source, '', true, headers),
    reportHtmlBlobUrl: (reportId, sourceHint) => htmlBlobUrl(accessUrl(reportId, "html", true), sourceHint),
  };
})();
