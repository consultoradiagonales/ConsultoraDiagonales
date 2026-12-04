(function () {
  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function accessUrl(report, target) {
    const url = new URL("/radiografias/acceso.html", window.location.origin);
    url.searchParams.set("report", report);
    url.searchParams.set("target", target);
    return url.href;
  }

  function boot() {
    const container = document.querySelector("[data-report-detail]");
    if (!container) return;
    const params = new URLSearchParams(window.location.search);
    const report = params.get("report");
    const title = params.get("title") || "Informe completo";
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(report || "")) {
      container.innerHTML = '<section class="empty-state"><h1>Radiografía no encontrada</h1><p>El enlace puede estar incompleto o el informe ya no está disponible.</p><a class="secondary-link" href="../repositorio/index.html">Volver al repositorio</a></section>';
      return;
    }
    const publicReport = (window.CD_PUBLIC_REPORT_PAGES || {})[report];
    const htmlUrl = publicReport?.original || publicReport?.html || accessUrl(report, "html");
    const pdfUrl = publicReport ? publicReport.pdf : accessUrl(report, "pdf");
    const pdfLink = pdfUrl ? `<a class="primary-link" href="${escapeHtml(pdfUrl)}" target="_blank" rel="noopener noreferrer">Abrir PDF completo</a>` : "";
    container.innerHTML = `
      <article class="report-detail-card">
        <p class="eyebrow">Radiografía Diagonales</p>
        <h1>${escapeHtml(title)}</h1>
        <p>El informe se abre en una página completa para facilitar su lectura.</p>
        <div class="report-detail-card__actions">
          ${pdfLink}
          <a class="secondary-link" href="${escapeHtml(htmlUrl)}" target="_blank" rel="noopener noreferrer">Ver informe y gráficos</a>
        </div>
      </article>`;
    document.title = `${title} | Consultora Diagonales`;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
