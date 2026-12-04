(async function () {
  "use strict";
  const status = document.querySelector("[data-private-report-status]");
  const auth = window.CDPrivateAuth;
  const config = window.CD_SUPABASE || {};
  if (!status) return;
  if (!auth?.client) {
    status.textContent = "No se pudo iniciar el acceso. Volvé a intentarlo más tarde.";
    return;
  }
  const request = auth.requestedReport();
  if (!request.report) {
    status.textContent = "No encontramos la radiografía solicitada. Volvé al repositorio e intentá abrirla nuevamente.";
    return;
  }

  function safeHtml(source) {
    const doc = new DOMParser().parseFromString(source, "text/html");
    doc.querySelectorAll("script, iframe, frame, frameset, object, embed, form, base, link, meta, svg, math").forEach((node) => node.remove());
    for (const node of doc.querySelectorAll("*")) {
      for (const attribute of Array.from(node.attributes)) {
        const name = attribute.name.toLowerCase();
        const value = attribute.value.trim();
        if (name.startsWith("on") || ["srcdoc", "formaction", "action", "srcset", "ping"].includes(name)) {
          node.removeAttribute(attribute.name);
        } else if (name === "href") {
          if (!value.startsWith("#") && !/^https?:\/\//i.test(value) && !/^mailto:/i.test(value)) node.removeAttribute(attribute.name);
        } else if (name === "src" && !/^data:image\/(png|jpeg|gif|webp|avif);base64,/i.test(value)) {
          node.removeAttribute(attribute.name);
        }
      }
      if (node.tagName === "A") node.setAttribute("rel", "noopener noreferrer");
    }
    const csp = doc.createElement("meta");
    csp.httpEquiv = "Content-Security-Policy";
    csp.content = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'";
    doc.head.prepend(csp);
    const robots = doc.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    doc.head.append(robots);
    const referrer = doc.createElement("meta");
    referrer.name = "referrer";
    referrer.content = "no-referrer";
    doc.head.append(referrer);
    return "<!doctype html>\n" + doc.documentElement.outerHTML;
  }

  try {
    const { data, error } = await auth.client.auth.getSession();
    if (error) throw error;
    const accessToken = data?.session?.access_token;
    if (!accessToken) {
      window.location.replace(auth.localUrl("/registro/", request));
      return;
    }
    const url = new URL("/functions/v1/report-access", config.url);
    url.searchParams.set("report", request.report);
    url.searchParams.set("target", request.target);
    url.searchParams.set(request.target === "html" ? "embed" : "format", request.target === "html" ? "1" : "json");
    const response = await fetch(url, {
      headers: { apikey: config.anonKey, Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      referrerPolicy: "no-referrer",
    });
    if (response.status === 401 || response.status === 403) {
      // Evita que el registro redirija inmediatamente con la misma sesión inválida.
      await auth.client.auth.signOut({ scope: "local" }).catch(() => {});
      status.textContent = "No se pudo verificar el acceso con esta sesión. Volvé a confirmar tu correo.";
      const link = document.createElement("a");
      link.href = auth.localUrl("/registro/", request);
      link.textContent = " Confirmar correo";
      status.appendChild(link);
      return;
    }
    if (response.status === 404) {
      status.textContent = "Esta radiografía no está disponible.";
      return;
    }
    if (!response.ok) throw new Error("report unavailable");
    let file;
    if (request.target === "html") {
      file = new Blob([safeHtml(await response.text())], { type: "text/html;charset=utf-8" });
    } else {
      const payload = await response.json();
      const signedUrl = new URL(payload.url, config.url);
      if (signedUrl.origin !== new URL(config.url).origin || signedUrl.protocol !== "https:") throw new Error("invalid file URL");
      const pdf = await fetch(signedUrl.href, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
      if (!pdf.ok) throw new Error("PDF unavailable");
      file = new Blob([await pdf.blob()], { type: "application/pdf" });
    }
    window.location.replace(URL.createObjectURL(file));
  } catch (_error) {
    status.textContent = "No se pudo abrir la radiografía. Volvé a intentarlo más tarde.";
  }
})();
