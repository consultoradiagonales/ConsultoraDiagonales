const allowedOrigins = new Set([
  "https://consultoradiagonales.com.ar",
  "https://www.consultoradiagonales.com.ar",
  "https://consultoradiagonales.github.io",
]);

function corsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://consultoradiagonales.com.ar",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-key",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
}

function storagePathFromUrl(value: unknown) {
  const url = String(value || "");
  const marker = "/storage/v1/object/public/noticias/";
  const index = url.indexOf(marker);
  return index === -1 ? "" : decodeURIComponent(url.slice(index + marker.length));
}

serveSecure("news-access", 240, async (req) => {
  const headers = corsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "GET") return Response.json({ error: "method not allowed" }, { status: 405, headers });

  try {
    const url = new URL(req.url);
    const id = String(url.searchParams.get("news") || "").trim();
    const html = url.searchParams.get("target") === "html";
    const expectedKey = Deno.env.get("ADMIN_UPLOAD_KEY") || "";
    const admin = Boolean(expectedKey && req.headers.get("x-admin-key") === expectedKey);
    if (!id) return Response.json({ error: "news requerido" }, { status: 400, headers });
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
    );
    const { data: news, error } = await supabase
      .from("noticias")
      .select("id, estado, pdf_url, pdf_storage_path, pdf_file_name, contenido")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!news || (!admin && !["featured", "archived"].includes(String(news.estado)))) {
      return Response.json({ error: "nota no disponible" }, { status: 404, headers });
    }
    if (html) {
      const block = Array.isArray(news.contenido) ? news.contenido.find((item) => item?.type === "html") : null;
      const prefix = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/radiografias/noticias-html/`;
      if (!block?.url?.startsWith(prefix)) return Response.json({ error: "HTML no disponible" }, { status: 404, headers });
      const path = `noticias-html/${block.url.slice(prefix.length)}`;
      if (path.includes("..") || /[?#\\]/.test(path)) return Response.json({ error: "ruta inválida" }, { status: 400, headers });
      const { data: file, error: downloadError } = await supabase.storage.from("radiografias").download(path);
      if (downloadError || !file) throw downloadError || new Error("HTML no disponible");
      return new Response(await file.arrayBuffer(), { headers: {
        ...headers, "Content-Type": "text/html; charset=utf-8", "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation allow-downloads",
        "Content-Disposition": "inline", "Cache-Control": "no-store",
      }});
    }
    const storagePath = news.pdf_storage_path || storagePathFromUrl(news.pdf_url);
    if (!storagePath) return Response.json({ error: "PDF no disponible" }, { status: 404, headers });
    const { data: file, error: downloadError } = await supabase.storage.from("noticias").download(storagePath);
    if (downloadError || !file) throw downloadError || new Error("PDF no disponible");
    return new Response(await file.arrayBuffer(), {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${String(news.pdf_file_name || "nota-periodistica.pdf").replace(/[\"\\\r\n]/g, "-")}"`,
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500, headers });
  }
});
import { serveSecure } from "../_shared/request-security.ts";
