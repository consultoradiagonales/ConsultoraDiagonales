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
    { error: "rate_limited", message: "Demasiadas solicitudes. Intenta de nuevo mas tarde." },
    { status: 429, headers: { ...headers, "Retry-After": String(retryAfter) } },
  );
}

function normalizeWhatsappPhone(phone: string) {
  return phone.replace(/\D/g, "");
}

function buildWhatsappPayload(to: string, code: string) {
  const templateName = Deno.env.get("WHATSAPP_TEMPLATE_NAME");
  const templateLanguage = Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") || "es_AR";

  if (templateName) {
    return {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: templateName,
        language: { code: templateLanguage },
        components: [
          {
            type: "body",
            parameters: [{ type: "text", text: code }],
          },
        ],
      },
    };
  }

  return {
    messaging_product: "whatsapp",
    to,
    type: "text",
    text: {
      preview_url: false,
      body: `Tu codigo de Consultora Diagonales es ${code}.`,
    },
  };
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    if (req.method !== "POST") {
      return Response.json({ error: "method not allowed" }, { status: 405, headers: corsHeaders });
    }

    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    const body = await req.json().catch(() => ({}));
    const phone = String(body.phone || "").trim();
    const visitorId = String(body.visitor_id || "").trim();

    if (!phone || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(visitorId)) {
      return Response.json({ error: "phone and visitor_id are required" }, { status: 400, headers: corsHeaders });
    }

    const to = normalizeWhatsappPhone(phone);
    if (to.length < 10 || to.length > 15) {
      return Response.json({ error: "invalid WhatsApp phone" }, { status: 400, headers: corsHeaders });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
    );

    const ipLimit = await persistentRateLimit(supabase, `send-wa:ip:${clientIp(req)}`, 10, 60 * 60 * 1000);
    if (!ipLimit.ok) return rateLimitedResponse(ipLimit.retryAfter, corsHeaders);
    const phoneLimit = await persistentRateLimit(supabase, `send-wa:phone:${to}`, 3, 10 * 60 * 1000);
    if (!phoneLimit.ok) return rateLimitedResponse(phoneLimit.retryAfter, corsHeaders);

    const token = Deno.env.get("WHATSAPP_TOKEN");
    const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");

    const pepper = Deno.env.get("WHATSAPP_CODE_PEPPER");
    if (!token || !phoneNumberId || !pepper) {
      return Response.json({ error: "WhatsApp secrets are not configured" }, { status: 500, headers: corsHeaders });
    }

    // A browser-controlled visitor UUID does not authorize replacing a contact.
    const { data: existingContact, error: contactLookupError } = await supabase
      .from("contactos").select("phone").eq("visitor_id", visitorId).maybeSingle();
    if (contactLookupError) throw new SecurityUnavailableError();
    if (existingContact && normalizeWhatsappPhone(String(existingContact.phone || "")) !== to) {
      return Response.json({ error: "contact_phone_change_requires_auth" }, { status: 409, headers: corsHeaders });
    }

    const code = secureSixDigitCode();
    const codeHash = await sha256(`${code}:${to}:${pepper}`);

    const { data, error } = await supabase
      .from("whatsapp_verifications")
      .insert({
        visitor_id: visitorId,
        phone: to,
        code_hash: codeHash,
        channel: "whatsapp",
        purpose: String(body.purpose || "pdf_download").slice(0, 80),
        status: "pending",
        sent_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      })
      .select("id, expires_at")
      .single();

    if (error) throw error;

    const graphVersion = Deno.env.get("WHATSAPP_GRAPH_VERSION") || "v21.0";
    const whatsappResponse = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(buildWhatsappPayload(to, code)),
    });

    if (!whatsappResponse.ok) {
      await supabase.from("whatsapp_verifications").update({ status: "failed" }).eq("id", data.id);
      await whatsappResponse.text();
      throw new Error("WhatsApp API error");
    }

    await supabase.from("contactos").upsert(
      {
        visitor_id: visitorId,
        phone: to,
        email: typeof body.email === "string" ? body.email.slice(0, 320) : null,
        full_name: typeof body.full_name === "string" ? body.full_name.slice(0, 180) : null,
        access_reason: String(body.purpose || "pdf_download").slice(0, 80),
        phone_validation_status: "pending",
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: "visitor_id", ignoreDuplicates: true },
    );

    return Response.json({ verification_id: data.id, sent: true, expires_at: data.expires_at }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({ error: error instanceof SecurityUnavailableError ? "security_service_unavailable" : "request_failed" }, { status: error instanceof SecurityUnavailableError ? 503 : 500, headers: corsHeaders });
  }
});
