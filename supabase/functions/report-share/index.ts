import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const site = "https://consultoradiagonales.com.ar";
const video = `${site}/assets/video/institucional-consultora-diagonales.mp4`;
const poster = `${site}/assets/img/institucional-consultora-diagonales-poster.jpg`;
const reportIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function dateLabel(value: unknown) {
  const date = String(value ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(parsed);
}

function reportPlace(report: Record<string, unknown>) {
  const locality = String(report.localidad ?? "").trim();
  const province = String(report.provincia ?? "").trim();
  return [locality, province].filter((value, index, values) => value && values.indexOf(value) === index).join(", ");
}

function reportDescription(title: string, place: string, date: string) {
  return `Consultora Diagonales presenta «${title}»${place ? ` en ${place}` : ""}${date ? `, con fecha ${date}` : ""}, para explicar actores y escenarios y apoyar decisiones con evidencia.`;
}

function htmlResponse(body: string, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; img-src ${site} https://*.supabase.co; media-src ${site}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    },
  });
}

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return htmlResponse("Método no permitido", 405);
  const url = new URL(req.url);
  const id = url.searchParams.get("report") || "";
  if (!reportIdPattern.test(id)) return htmlResponse("Radiografía no encontrada", 404);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return htmlResponse("Servicio no disponible", 503);

  const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: report, error } = await supabase
    .from("radiografias")
    .select("id,titulo,provincia,localidad,fecha,html_url,storage_path,is_private,publication_state,updated_at")
    .eq("id", id)
    .maybeSingle();

  if (error) return htmlResponse("Servicio no disponible", 503);
  if (!report || report.is_private === true || report.publication_state !== "public" ||
    !String(report.storage_path || "").startsWith("admin/") || !report.html_url) {
    return htmlResponse("Radiografía no encontrada", 404);
  }

  const title = String(report.titulo || "Radiografía territorial").trim();
  const place = reportPlace(report);
  const date = dateLabel(report.fecha);
  const description = reportDescription(title, place, date);
  const coverPath = `admin/covers/${id}.jpg`;
  const { error: coverError } = await supabase.storage.from("radiografias").info(coverPath);
  const hasCover = !coverError;
  const coverUrl = hasCover
    ? `${supabase.storage.from("radiografias").getPublicUrl(coverPath).data.publicUrl}?v=${encodeURIComponent(String(report.updated_at || "1"))}`
    : poster;
  const shareUrl = `${supabaseUrl}/functions/v1/report-share?report=${encodeURIComponent(id)}`;
  const reportUrl = `${site}/radiografias/ver.html?report=${encodeURIComponent(id)}`;
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const safePlace = escapeHtml(place || "Argentina");
  const safeDate = escapeHtml(date || "Fecha no informada");
  const safeCover = escapeHtml(coverUrl);
  const safeCoverAlt = escapeHtml(hasCover ? `Portada de la radiografía ${title}` : "Portada del video institucional de Consultora Diagonales");
  const body = `<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle} | Consultora Diagonales</title>
<meta name="description" content="${safeDescription}"><link rel="canonical" href="${shareUrl}">
<meta property="og:type" content="article"><meta property="og:site_name" content="Consultora Diagonales">
<meta property="og:title" content="${safeTitle}"><meta property="og:description" content="${safeDescription}">
<meta property="og:url" content="${shareUrl}"><meta property="og:image" content="${safeCover}">
<meta property="og:image:type" content="image/jpeg">${hasCover ? "" : '<meta property="og:image:width" content="540"><meta property="og:image:height" content="960">'}
<meta property="og:image:alt" content="${safeCoverAlt}">
<meta property="og:video" content="${video}"><meta property="og:video:secure_url" content="${video}">
<meta property="og:video:type" content="video/mp4"><meta property="og:video:width" content="720"><meta property="og:video:height" content="1280">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${safeTitle}">
<meta name="twitter:description" content="${safeDescription}"><meta name="twitter:image" content="${safeCover}">
<style>body{margin:0;background:#f7fbfc;color:#102b3a;font:16px/1.65 system-ui,sans-serif}header,main,footer{padding-inline:max(1.25rem,calc((100vw - 72ch)/2))}header{padding-block:1.25rem;border-bottom:2px solid #19c3c8}header a{color:#075f69;font-weight:700;text-decoration:none}main{padding-block:3rem 4rem}.eyebrow{color:#087d84;font-size:.8rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase}h1{max-width:22ch;font-size:clamp(1.7rem,4vw,2.7rem);line-height:1.2}h2{font-size:1.4rem}.deck{max-width:65ch;font-size:1.1rem}.cover{display:block;width:100%;height:auto;margin:1.5rem 0 2rem}.facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem 1.5rem;margin:2rem 0}.facts div{border-top:1px solid #c6e1e4;padding-top:.6rem}.facts dt{color:#087d84;font-weight:800}.facts dd{margin:0}.cta{display:inline-block;padding:.85rem 1.3rem;border-radius:999px;background:#07616d;color:#fff;font-weight:700;text-decoration:none}.video{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,280px);gap:2rem;align-items:center;margin-top:4rem;padding:2rem;background:#082333;color:#eefbfc}.video h2{color:#fff}.video video{display:block;width:100%;height:auto;aspect-ratio:9/16}.video p{max-width:40ch}footer{padding-block:2rem;background:#082333;color:#b9d9dd}@media(max-width:640px){.facts,.video{grid-template-columns:1fr}.video{padding:1.2rem}.video video{max-width:320px;margin:auto}}</style></head>
<body><header><a href="${site}/">Consultora Diagonales</a></header><main><p class="eyebrow">Radiografía · Consultora Diagonales</p><h1>${safeTitle}</h1>
<p class="deck">${safeDescription}</p>${hasCover ? `<img class="cover" src="${safeCover}" alt="${safeCoverAlt}">` : ""}<dl class="facts"><div><dt>Qué</dt><dd>${safeTitle}</dd></div><div><dt>Quién</dt><dd>Consultora Diagonales</dd></div><div><dt>Cuándo</dt><dd>${safeDate}</dd></div><div><dt>Dónde</dt><dd>${safePlace}</dd></div><div><dt>Por qué</dt><dd>Para explicar actores y escenarios y apoyar decisiones con evidencia.</dd></div></dl>
<a class="cta" href="${reportUrl}">Leer radiografía completa</a>
<section class="video" aria-labelledby="video-title"><div><p class="eyebrow">Conocé a la consultora</p><h2 id="video-title">Nuestro video institucional</h2><p>Conocé cómo transformamos información territorial en análisis para decisiones concretas.</p></div><video controls playsinline preload="none" poster="${poster}" aria-label="Video institucional de Consultora Diagonales"><source src="${video}" type="video/mp4">Tu navegador no puede reproducir el video.</video></section>
</main><footer>Consultora Diagonales · Inteligencia territorial para decidir con evidencia.</footer></body></html>`;
  return htmlResponse(req.method === "HEAD" ? "" : body);
});
