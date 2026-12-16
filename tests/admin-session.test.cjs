const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../assets/js/admin-session.js'), 'utf8');
const token = exp => 'cdas1.' + btoa(JSON.stringify({ exp })) + '.sig';
(async () => {
  const store = new Map(), sent = [], prompts = [];
  let status = 200;
  const window = {
    CD_SUPABASE: { url: 'https://x.test', anonKey: 'anon' },
    prompt: () => { prompts.push(1); return 'test-only-key'; },
    fetch: async (input, init) => {
      const url = String(input); sent.push([url, new Headers(init.headers).get('x-admin-key')]);
      if (url.endsWith('/admin-session')) return Response.json({ token: token(Math.floor(Date.now() / 1000) + 3600) });
      return Response.json({}, { status });
    },
  };
  vm.runInNewContext(source, { window, URL, Request, Response, Headers, Date, atob, location: { href: 'https://site.test/admin/' },
    document: { addEventListener() {} },
    sessionStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) } });
  const call = key => window.fetch('https://x.test/functions/v1/admin-dashboard', { headers: { 'x-admin-key': key } });
  await call('');
  assert.equal(prompts.length, 0, 'no prompt before the first login');
  await call('test-only-key');
  assert(sent.at(-1)[1].startsWith('cdas1.'), 'the permanent key only reaches the exchange');
  status = 401; await call(''); status = 200;
  assert.equal((await call('')).status, 200);
  assert.equal(prompts.length, 1, 'a rejected session is renewed in place');
  console.log('PASS: token exchange, no early prompt, in-page renewal.');
})().catch(error => { console.error(error); process.exitCode = 1; });
