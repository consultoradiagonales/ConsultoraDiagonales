import { persistentRateLimit, secureSixDigitCode, sha256, SecurityUnavailableError } from "../_shared/security.ts";

const allowedOrigins = new Set([
  "https://consultoradiagonales.com.ar",
  "https://www.consultoradiagonales.com.ar",
  "https://consultoradiagonales.github.io",
]);

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://consultoradiagonales.com.ar",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") || req.headers.get("cf-connecting-ip") || "unknown").split(",")[0].trim();
}

function rateLimitedResponse(retryAfter: number, headers: HeadersInit) {
  return Response.json(
    { verified: false, error: "rate_limited", message: "Demasiados intentos. Intenta de nuevo mas tarde." },
    { status: 429, headers: { ...headers, "Retry-After": String(retryAfter) } },
  );
}

function normalizeWhatsappPhone(phone: string) {
  return phone.replace(/\D/g, "");
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    if (req.method !== "POST") {
      return Response.json({ verified: false, error: "method not allowed" }, { status: 405, headers: corsHeaders });
    }

    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    const body = await req.json().catch(() => ({}));
    const phone = String(body.phone || "").trim();
    const code = String(body.code || "").trim();
    const verificationId = String(body.verification_id || "").trim();
    const visitorId = String(body.visitor_id || "").trim();

    if (!phone || !/^\d{6}$/.test(code) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(verificationId) || (visitorId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(visitorId))) {
      return Response.json({ verified: false, error: "phone, code and verification_id are required" }, { status: 400, headers: corsHeaders });
    }

    const normalizedPhone = normalizeWhatsappPhone(phone);
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
    );

    const ipLimit = await persistentRateLimit(supabase, `verify-wa:ip:${clientIp(req)}`, 30, 10 * 60 * 1000);
    if (!ipLimit.ok) return rateLimitedResponse(ipLimit.retryAfter, corsHeaders);
    const verificationLimit = await persistentRateLimit(supabase, `verify-wa:id:${verificationId}`, 6, 10 * 60 * 1000);
    if (!verificationLimit.ok) return rateLimitedResponse(verificationLimit.retryAfter, corsHeaders);

    const pepper = Deno.env.get("WHATSAPP_CODE_PEPPER");
    if (!pepper) throw new SecurityUnavailableError();
    const codeHash = await sha256(`${code}:${normalizedPhone}:${pepper}`);
    // The database locks, checks, consumes and updates the bound profile in one
    // transaction. There is no client-chosen replacement visitor after validation.
    const { data, error } = await supabase.rpc("cd_consume_whatsapp_code", {
      p_verification_id: verificationId,
      p_phone: normalizedPhone,
      p_code_hash: codeHash,
      p_visitor_id: visitorId || null,
    });
    if (error || typeof data?.verified !== "boolean") throw new SecurityUnavailableError();
    const verified = data.verified;

    return Response.json({ verified }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({ verified: false, error: error instanceof SecurityUnavailableError ? "security_service_unavailable" : "request_failed" }, { status: error instanceof SecurityUnavailableError ? 503 : 500, headers: corsHeaders });
  }
});
