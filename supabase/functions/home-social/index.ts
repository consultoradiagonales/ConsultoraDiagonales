const allowedOrigins = new Set([
  "https://consultoradiagonales.com.ar",
  "https://www.consultoradiagonales.com.ar",
  "https://consultoradiagonales.github.io",
]);

const defaultUrl = "https://www.instagram.com/reel/DgTPkrOJHdK/";

function corsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://consultoradiagonales.com.ar",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-admin-key",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
}

function normalizeInstagramUrl(value: unknown) {
  const raw = String(value || "").trim();
  let url: URL;
  try { url = new URL(raw); } catch (_) { throw new Error("Pegá un enlace válido de Instagram."); }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  if (host !== "instagram.com" || parts.length < 2 || !["p", "reel", "tv"].includes(parts[0]) || !/^[A-Za-z0-9_-]{5,}$/.test(parts[1])) {
    throw new Error("Usá un enlace público de Instagram /p/, /reel/ o /tv/.");
  }
  const kind = parts[0] === "reel" ? "reel" : "post";
  const canonical = `https://www.instagram.com/${parts[0]}/${parts[1]}/`;
  return { url: canonical, embed_url: `${canonical}embed/`, kind };
}

async function storageClient() {
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  return createClient(
    Deno.env.get("SUPABASE_URL") || "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
  );
}

serveSecure("home-social", 120, async (req) => {
  const headers = corsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (!["GET", "POST"].includes(req.method)) return Response.json({ error: "method not allowed" }, { status: 405, headers });

  try {
    const supabase = await storageClient();
    if (req.method === "GET") {
      const { data, error } = await supabase.storage.from("noticias-media").download("site/home-social.json");
      if (error || !data) return Response.json(normalizeInstagramUrl(defaultUrl), { headers });
      const saved = JSON.parse(await data.text());
      return Response.json(normalizeInstagramUrl(saved.url), { headers });
    }

    const expectedKey = Deno.env.get("ADMIN_UPLOAD_KEY") || "";
    if (!expectedKey || req.headers.get("x-admin-key") !== expectedKey) {
      return Response.json({ error: "unauthorized" }, { status: 401, headers });
    }
    const body = await req.json().catch(() => ({}));
    const value = normalizeInstagramUrl(body.url);
    const payload = JSON.stringify({ ...value, updated_at: new Date().toISOString() });
    const { error } = await supabase.storage.from("noticias-media").upload(
      "site/home-social.json",
      new TextEncoder().encode(payload),
      { contentType: "application/json", cacheControl: "0", upsert: true },
    );
    if (error) throw error;
    return Response.json(value, { headers });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400, headers });
  }
});
import { serveSecure } from "../_shared/request-security.ts";
