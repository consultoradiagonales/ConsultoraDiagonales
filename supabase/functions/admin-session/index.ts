import { issueAdminSession, serveSecure } from "../_shared/request-security.ts";

serveSecure("admin-session", 10, async (req: Request) => {
  const headers = { "Access-Control-Allow-Origin": req.headers.get("origin") || "https://consultoradiagonales.com.ar", "Vary": "Origin", "Cache-Control": "no-store" };
  if (req.method !== "POST") return Response.json({ error: "method not allowed" }, { status: 405, headers });
  const secret = Deno.env.get("ADMIN_UPLOAD_KEY") || "";
  if (!secret || req.headers.get("x-admin-key") !== secret) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  return Response.json(await issueAdminSession(secret), { headers });
});
