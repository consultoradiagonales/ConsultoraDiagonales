// Prueba local sin red para la autorización de la función Edge.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');

const sourcePath = path.join(__dirname, '..', 'supabase', 'functions', 'report-access', 'index.ts');
const source = fs.readFileSync(sourcePath, 'utf8')
  .replace('import { serveSecure } from "../_shared/request-security.ts";', '')
  .replace(/serveSecure\("[^"]+", \d+, /g, 'Deno.serve(').replace(
  'import { createClient } from "https://esm.sh/@supabase/supabase-js@2";',
  'const createClient = globalThis.mockCreateClient;',
);
assert(!source.includes('await import('), 'la prueba no debe acceder a la red');

let handler;
let currentReport;
let storedAccesses = 0;
let signedOptions;
const validUser = { email: 'verified@example.invalid', email_confirmed_at: '2026-01-01T00:00:00Z' };
const client = {
  from() {
    return { select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: currentReport }; } };
  },
  auth: {
    async getUser(token) {
      if (token === 'authfailure') throw new Error('authentication unavailable');
      const users = { valid: validUser, unconfirmed: { email: validUser.email }, anonymous: { ...validUser, is_anonymous: true } };
      return users[token] ? { data: { user: users[token] } } : { data: null, error: new Error('invalid') };
    },
  },
  storage: {
    from() {
      return {
        async download() { storedAccesses++; return { data: new Blob(['<h1>Informe</h1>']) }; },
        async createSignedUrl(_path, _seconds, options) { storedAccesses++; signedOptions = options; return { data: { signedUrl: 'https://example.invalid/signed' } }; },
      };
    },
  },
};
const context = {
  URL, Request, Response, Blob, Map, Set, Date, String, Boolean, Error,
  Deno: { serve(fn) { handler = fn; }, env: { get() { return 'test'; } } },
  mockCreateClient() { return client; },
};
vm.runInNewContext(stripTypeScriptTypes(source), context, { filename: sourcePath });

const base = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  titulo: 'Informe de prueba',
  is_private: false,
  publication_state: 'public',
  html_url: 'https://example.invalid/storage/v1/object/public/radiografias/test.html',
  pdf_url: 'https://example.invalid/storage/v1/object/public/radiografias/test.pdf',
};
async function request(report, target, token, extra = '') {
  currentReport = report;
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  return handler(new Request(`https://example.invalid/report-access?report=${report.id}&target=${target}&embed=1${extra}`, { headers }));
}

(async () => {
  let response = await request(base, 'html');
  assert.equal(response.status, 200, 'HTML público');
  assert.match(await response.text(), /Informe/);

  const privateReport = { ...base, is_private: true };
  for (const token of [null, 'invalid', 'unconfirmed', 'anonymous']) {
    const before = storedAccesses;
    response = await request(privateReport, 'html', token, '&visitor_id=forged');
    assert.equal(response.status, 403, `privado sin identidad verificada: ${token}`);
    assert.equal(storedAccesses, before, 'no debe acceder a almacenamiento');
  }
  const beforeAuthFailure = storedAccesses;
  response = await request(privateReport, 'html', 'authfailure');
  assert.equal(response.status, 500, 'un error del servicio de Auth cierra el acceso');
  assert.equal(storedAccesses, beforeAuthFailure, 'el error de Auth no accede al almacenamiento');
  response = await request(privateReport, 'html', 'valid');
  assert.equal(response.status, 200, 'privado con correo confirmado');
  assert.match(response.headers.get('x-robots-tag'), /noindex/);
  assert.equal(response.headers.get('cache-control'), 'no-store', 'HTML privado no debe guardarse en caché');

  response = await request(privateReport, 'pdf', 'valid', '&format=json');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).url, 'https://example.invalid/signed');

  response = await request(base, 'pdf', null, '&download=1');
  assert.equal(response.status, 302, 'PDF público descargable');
  assert.equal(signedOptions.download, true, 'la URL firmada fuerza la descarga');

  const unlisted = { ...base, publication_state: 'unlisted' };
  assert.equal((await request(unlisted, 'html')).status, 403, 'no listado requiere identidad');
  assert.equal((await request(unlisted, 'html', 'valid')).status, 200);
  assert.equal((await request({ ...base, publication_state: 'draft' }, 'html', 'valid')).status, 404);
  for (const id of [
    '07cade09-406c-4a10-8d25-5084c92e1735', '834c68b2-b312-42e1-91eb-8d3a76fba4c5',
    'fa7ff5ca-959f-4330-a94b-3836eb6303da', '3f0121f8-b0db-4371-b833-cffe76058521',
    '4609048b-a8f5-40cb-8f77-cf51e6096bc9', '739b5882-a7a0-4a2c-aa0c-97d14f26f9dc',
    '76524ab5-975a-4f57-9341-4d7d65ecfdb4', 'dda4317f-39e2-49e4-a4ca-69bf5ed01363',
    'cf1aabf5-8b5b-4189-b9bd-3d8b4b3fab0a', 'aac97a51-c4bf-4834-96dc-39ac7fd4403b',
    '0bc2cba2-8195-4869-a75a-744b2ad0509c',
  ]) {
    assert.equal((await request({ ...base, id }, 'html', 'valid')).status, 404, 'cuarentena editorial');
  }
  console.log('Autorización de report-access: pruebas aprobadas.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
