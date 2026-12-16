import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { persistentRateLimit } from "./security.ts";

const origins = new Set(["https://consultoradiagonales.com.ar", "https://www.consultoradiagonales.com.ar", "https://consultoradiagonales.github.io"]);
const encoder = new TextEncoder();
const sessionPrefix = "cdas1.";
const sessionLifetime = 3600;

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function decode(value: string) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
}
async function signingKey(secret: string) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function issueAdminSession(secret: string, now = Math.floor(Date.now() / 1000)) {
  if (!secret) throw new Error("admin unavailable");
  const payload = encode(encoder.encode(JSON.stringify({ purpose: "diagonales-admin", iat: now, exp: now + sessionLifetime, nonce: crypto.randomUUID() })));
  const signature = await crypto.subtle.sign("HMAC", await signingKey(secret), encoder.encode(sessionPrefix + payload));
  return { token: sessionPrefix + payload + "." + encode(new Uint8Array(signature)), expires_in: sessionLifetime };
}
export async function validAdminSession(token: string, secret: string, now = Math.floor(Date.now() / 1000)) {
  if (!secret || !token.startsWith(sessionPrefix) || token.length > 2048) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const valid = await crypto.subtle.verify("HMAC", await signingKey(secret), decode(parts[2]), encoder.encode(sessionPrefix + parts[1]));
    if (!valid) return false;
    const payload = JSON.parse(new TextDecoder().decode(decode(parts[1])));
    return payload.purpose === "diagonales-admin" && Number.isInteger(payload.iat) && Number.isInteger(payload.exp)
      && payload.iat <= now + 30 && payload.exp > now && payload.exp - payload.iat === sessionLifetime;
  } catch { return false; }
}

export function serveSecure(scope: string, limit: number, handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (original: Request) => {
    const origin = original.headers.get("origin") || "";
    const headers = {
      "Access-Control-Allow-Origin": origins.has(origin) ? origin : "https://consultoradiagonales.com.ar",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-key",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
      "Cache-Control": "no-store", "Vary": "Origin",
      "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    };
    if (original.method === "OPTIONS") return new Response("ok", { headers });
    if (origin && !origins.has(origin)) return Response.json({ error: "origin_not_allowed" }, { status: 403, headers });
    try {
      const supabase = createClient(Deno.env.get("SUPABASE_URL") || "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "");
      const ip = (original.headers.get("cf-connecting-ip") || original.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
      const rate = await persistentRateLimit(supabase, `edge:${scope}:${ip}`, limit, 60_000);
      if (!rate.ok) return Response.json({ error: "rate_limited" }, { status: 429, headers: { ...headers, "Retry-After": String(rate.retryAfter) } });
      let req = original;
      const key = original.headers.get("x-admin-key") || "";
      if (scope !== "admin-session" && key.startsWith(sessionPrefix)) {
        const secret = Deno.env.get("ADMIN_UPLOAD_KEY") || "";
        if (!await validAdminSession(key, secret)) return Response.json({ error: "session_expired" }, { status: 401, headers });
        const forwarded = new Headers(original.headers);
        forwarded.set("x-admin-key", secret);
        req = new Request(original, { headers: forwarded });
      }
      const response = await handler(req);
      const hardened = new Headers(response.headers);
      hardened.set("X-Content-Type-Options", "nosniff");
      hardened.set("Referrer-Policy", "no-referrer");
      if (scope.startsWith("admin") || key) hardened.set("Cache-Control", "no-store");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers: hardened });
    } catch {
      return Response.json({ error: "temporarily_unavailable" }, { status: 503, headers });
    }
  });
}
