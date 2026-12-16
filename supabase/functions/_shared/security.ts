// Use the service-role client. Never fall back to an in-memory allowance:
// edge instances are independent and can restart between requests.
export class SecurityUnavailableError extends Error {
  constructor() {
    super("security_service_unavailable");
    this.name = "SecurityUnavailableError";
  }
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function persistentRateLimit(
  client: { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<any> },
  key: string,
  limit: number,
  windowMs: number,
): Promise<{ ok: boolean; retryAfter: number }> {
  try {
    const { data, error } = await client.rpc("cd_check_rate_limit", {
      p_key_hash: await sha256(key),
      p_limit: limit,
      p_window_seconds: Math.ceil(windowMs / 1000),
    });
    if (error || typeof data?.allowed !== "boolean" ||
      !Number.isInteger(data?.retry_after) || data.retry_after < 0) {
      throw new SecurityUnavailableError();
    }
    return { ok: data.allowed, retryAfter: data.retry_after };
  } catch (_) {
    throw new SecurityUnavailableError();
  }
}

export function secureSixDigitCode(): string {
  const range = 900000;
  const ceiling = Math.floor(0x100000000 / range) * range;
  const sample = new Uint32Array(1);
  do {
    crypto.getRandomValues(sample);
  } while (sample[0] >= ceiling);
  return String(100000 + sample[0] % range);
}
