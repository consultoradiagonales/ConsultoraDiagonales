const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const source = fs.readFileSync(path.join(__dirname, '../supabase/functions/_shared/request-security.ts'), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
let handler;
let rateMode = 'ok';
let rateKey;
const secret = 'test-only-admin-secret-not-a-real-credential';
const context = { TextEncoder, TextDecoder, Uint8Array, crypto: require('node:crypto').webcrypto,
  btoa, atob, Request, Response, Headers, URL, Date,
  createClient: () => ({}),
  persistentRateLimit: async (_client, key) => {
    rateKey = key;
    if (rateMode === 'error') throw new Error('private db error');
    return { ok: rateMode !== 'deny', retryAfter: 25 };
  },
  Deno: { env: { get: name => name === 'ADMIN_UPLOAD_KEY' ? secret : 'test' }, serve: fn => { handler = fn; } },
};
vm.createContext(context);
vm.runInContext(stripTypeScriptTypes(source), context);
(async () => {
  const issued = await context.issueAdminSession(secret, 1000);
  assert.equal(issued.expires_in, 3600);
  assert.equal(await context.validAdminSession(issued.token, secret, 1001), true);
  assert.equal(await context.validAdminSession(issued.token, secret, 4600), false);
  assert.equal(await context.validAdminSession(issued.token, 'different-secret', 1001), false);
  assert.equal(await context.validAdminSession(issued.token.slice(0, -8) + 'tampered', secret, 1001), false);
  assert.equal(await context.validAdminSession(issued.token, secret, 500), false);
  assert(!issued.token.includes(secret));
  const fresh = await context.issueAdminSession(secret);
  let calls = 0;
  context.serveSecure('admin-test', 20, async req => {
    calls++;
    return Response.json({ authorized: req.headers.get('x-admin-key') === secret });
  });
  const request = headers => new Request('https://example.invalid/functions/v1/admin-test', { headers });
  let response = await handler(request({ 'x-admin-key': fresh.token, origin: 'https://consultoradiagonales.com.ar' }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).authorized, true);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert(!rateKey.includes(secret) && !rateKey.includes(fresh.token));
  const before = calls;
  assert.equal((await handler(request({ 'x-admin-key': issued.token }))).status, 401);
  assert.equal((await handler(request({ origin: 'https://attacker.invalid' }))).status, 403);
  assert.equal(calls, before);
  rateMode = 'deny';
  response = await handler(request({}));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '25');
  rateMode = 'error';
  response = await handler(request({}));
  assert.equal(response.status, 503);
  assert(!await response.text().then(text => text.includes('private db')));
  console.log('PASS: admin token signature, expiry, tampering, origin, persistent limits and fail-closed behavior.');
})().catch(error => { console.error(error); process.exitCode = 1; });
