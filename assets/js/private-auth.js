(function () {
  "use strict";

  const config = window.CD_SUPABASE || {};
  const client = config.url && config.anonKey && window.supabase?.createClient
    ? window.supabase.createClient(config.url, config.anonKey, {
        auth: { persistSession: true, detectSessionInUrl: true, flowType: "implicit" },
      })
    : null;

  function requestedReport() {
    const params = new URLSearchParams(window.location.search);
    const report = params.get("report") || "";
    const target = params.get("target") === "pdf" ? "pdf" : "html";
    return { report: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(report) ? report : "", target };
  }

  function localUrl(path, request) {
    const url = new URL(path, window.location.origin);
    if (request.report) url.searchParams.set("report", request.report);
    url.searchParams.set("target", request.target);
    return url.href;
  }

  window.CDPrivateAuth = { client, requestedReport, localUrl };
})();
