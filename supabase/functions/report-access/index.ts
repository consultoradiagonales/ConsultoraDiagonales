import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://consultoradiagonales.com.ar",
  "https://www.consultoradiagonales.com.ar",
  "https://consultoradiagonales.github.io",
]);

// Fuentes con avisos de reserva o confidencialidad; revisión editorial pendiente.
// Mantener sincronizada esta lista con RESTRICTED_REPORT_IDS de assets/js/main.js.
const restrictedReportIds = new Set([
  "07cade09-406c-4a10-8d25-5084c92e1735",
  "834c68b2-b312-42e1-91eb-8d3a76fba4c5",
  "fa7ff5ca-959f-4330-a94b-3836eb6303da",
  "3f0121f8-b0db-4371-b833-cffe76058521",
  "4609048b-a8f5-40cb-8f77-cf51e6096bc9",
  "739b5882-a7a0-4a2c-aa0c-97d14f26f9dc",
  "76524ab5-975a-4f57-9341-4d7d65ecfdb4",
  "dda4317f-39e2-49e4-a4ca-69bf5ed01363",
  "cf1aabf5-8b5b-4189-b9bd-3d8b4b3fab0a",
  "aac97a51-c4bf-4834-96dc-39ac7fd4403b",
  "0bc2cba2-8195-4869-a75a-744b2ad0509c",
]);

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://consultoradiagonales.com.ar",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "Vary": "Origin",
  };
}

function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") || req.headers.get("cf-connecting-ip") || "unknown").split(",")[0].trim();
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const current = rateBuckets.get(key);
  if (!current || current.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }
  if (current.count >= limit) {
    return { ok: false, retryAfter: Math.ceil((current.resetAt - now) / 1000) };
  }
  current.count += 1;
  return { ok: true, retryAfter: 0 };
}

function isPrivateReport(report: Record<string, unknown> | null) {
  return report?.is_private === true || String(report?.is_private || "").toLowerCase() === "true";
}

function getStoragePathFromPublicUrl(value: unknown) {
  const url = String(value || "");
  const marker = "/storage/v1/object/public/radiografias/";
  const index = url.indexOf(marker);
  if (index === -1) return "";
  return decodeURIComponent(url.slice(index + marker.length));
}

function pickStoragePath(report: Record<string, unknown>, target: string) {
  if (target === "html") return getStoragePathFromPublicUrl(report.html_url);
  if (target === "pdf") return getStoragePathFromPublicUrl(report.pdf_url);
  return "";
}

async function hasVerifiedEmail(supabase: any, req: Request) {
  // visitor_id y los campos de contactos son modificables por el cliente y no
  // acreditan identidad. Auth verifica la firma, vigencia y usuario en servidor.
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") || "");
  if (!match) return false;
  const { data, error } = await supabase.auth.getUser(match[1]);
  if (error || !data?.user) return false;
  const user = data.user;
  return Boolean(user.email && user.email_confirmed_at && user.is_anonymous !== true);
}

serveSecure("report-access", 120, async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    if (req.method !== "GET") {
      return Response.json({ error: "method not allowed" }, { status: 405, headers: corsHeaders });
    }

    const url = new URL(req.url);
    const reportId = String(url.searchParams.get("report") || url.searchParams.get("id") || "").trim();
    const target = String(url.searchParams.get("target") || "pdf").trim().toLowerCase();
    const embed = String(url.searchParams.get("embed") || "").trim() === "1";
    const jsonResponse = String(url.searchParams.get("format") || "").trim().toLowerCase() === "json";
    const download = url.searchParams.get("download") === "1";
    if (!reportId || !["pdf", "html"].includes(target)) {
      return Response.json({ error: "report y target son requeridos" }, { status: 400, headers: corsHeaders });
    }

    const limit = checkRateLimit(`report-access:${clientIp(req)}:${reportId}:${target}`, 60, 60 * 1000);
    if (!limit.ok) {
      return Response.json(
        { error: "rate_limited", message: "Demasiados intentos de apertura." },
        { status: 429, headers: { ...corsHeaders, "Retry-After": String(limit.retryAfter) } },
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
    );

    const { data: report, error: reportError } = await supabase
      .from("radiografias")
      .select("id, titulo, is_private, publication_state, pdf_url, html_url, storage_path")
      .eq("id", reportId)
      .maybeSingle();

    if (reportError) throw reportError;
    if (!report) return Response.json({ error: "radiografia no encontrada" }, { status: 404, headers: corsHeaders });

    // Consultar el UUID normalizado por la base también cubre representaciones
    // alternativas del parámetro de entrada y evita exponer HTML o PDF.
    if (restrictedReportIds.has(String(report.id || "").toLowerCase())) {
      return Response.json({ error: "radiografia no disponible" }, { status: 404, headers: corsHeaders });
    }

    const publicationState = String(report.publication_state || "").toLowerCase();
    if (publicationState === "draft") {
      return Response.json({ error: "radiografia no disponible" }, { status: 404, headers: corsHeaders });
    }

    if ((isPrivateReport(report) || publicationState !== "public") && !(await hasVerifiedEmail(supabase, req))) {
      const acceptsHtml = String(req.headers.get("accept") || "").includes("text/html");
      const directNavigation = String(req.headers.get("sec-fetch-mode") || "").toLowerCase() === "navigate";
      if (acceptsHtml || directNavigation) {
        const returnTo = new URL("https://consultoradiagonales.com.ar/repositorio/index.html");
        returnTo.searchParams.set("report", reportId);
        returnTo.searchParams.set("private_target", target);
        const registration = new URL("https://consultoradiagonales.com.ar/registro/");
        registration.searchParams.set("next", returnTo.href);
        registration.searchParams.set("report", reportId);
        registration.searchParams.set("target", target);
        if (report.titulo) registration.searchParams.set("pdf", String(report.titulo));
        return new Response(null, {
          status: 302,
          headers: { ...corsHeaders, Location: registration.href },
        });
      }
      return Response.json({ error: "registration_required" }, { status: 403, headers: corsHeaders });
    }

    const storagePath = pickStoragePath(report, target);
    if (!storagePath) {
      return Response.json({ error: "archivo no disponible" }, { status: 404, headers: corsHeaders });
    }

    // La pasarela de Edge Functions fuerza text/plain para respuestas HTML. La URL
    // publica abre el visor del sitio; el visor solicita embed=1 y crea un Blob HTML.
    if (target === "html") {
      if (!embed) {
        const viewer = new URL("https://consultoradiagonales.com.ar/radiografias/ver.html");
        viewer.searchParams.set("report", reportId);
        if (report.titulo) viewer.searchParams.set("title", String(report.titulo));
        return new Response(null, {
          status: 302,
          headers: { ...corsHeaders, Location: viewer.href },
        });
      }

      const { data: file, error: downloadError } = await supabase.storage
        .from("radiografias")
        .download(storagePath);
      if (downloadError || !file) throw downloadError || new Error("informe no disponible");
      return new Response(await file.text(), {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": "inline",
          "Cache-Control": "no-store",
        },
      });
    }

    const { data: signed, error: signedError } = await supabase.storage
      .from("radiografias")
      .createSignedUrl(storagePath, 600, download ? { download: true } : {});

    if (signedError) throw signedError;
    if (jsonResponse) {
      return Response.json({ url: signed.signedUrl, expires_in: 600 }, { status: 200, headers: corsHeaders });
    }
    // Response.redirect() no deja adjuntar cabeceras CORS y rompe los fetch del sitio.
    return new Response(null, {
      status: 302,
      headers: { ...corsHeaders, Location: signed.signedUrl },
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500, headers: corsHeaders });
  }
});
import { serveSecure } from "../_shared/request-security.ts";
