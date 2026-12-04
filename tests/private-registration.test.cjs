const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "assets/js/private-registration.js"), "utf8");
const request = { report: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", target: "pdf" };

function setup({ oauthError = null, session = null, configured = true } = {}) {
  const handlers = {};
  const captured = {};
  const form = {
    elements: { email: { value: "lector@example.invalid" } },
    reportValidity: () => true,
    addEventListener: (name, fn) => { handlers[`form:${name}`] = fn; },
  };
  const google = { disabled: false, addEventListener: (name, fn) => { handlers[`google:${name}`] = fn; } };
  const submit = { disabled: false };
  const status = { textContent: "" };
  const nodes = {
    "[data-private-registration]": form,
    "[data-private-google]": google,
    "[data-private-submit]": submit,
    "[data-private-status]": status,
  };
  const client = {
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (_fn) => {},
      signInWithOAuth: async (options) => { captured.oauth = options; return { error: oauthError }; },
      signInWithOtp: async (options) => { captured.otp = options; return { error: null }; },
    },
  };
  const location = { replace: (url) => { captured.redirect = url; } };
  const auth = {
    client: configured ? client : null,
    requestedReport: () => request,
    localUrl: (path, report) => `https://consultoradiagonales.com.ar${path}?report=${report.report}&target=${report.target}`,
  };
  vm.runInNewContext(source, { document: { querySelector: (selector) => nodes[selector] }, window: { CDPrivateAuth: auth, location } });
  return { handlers, captured, google, submit, status };
}

test("Google conserva el informe y el formato en el retorno", async () => {
  const state = setup();
  await state.handlers["google:click"]();
  assert.equal(state.captured.oauth.provider, "google");
  assert.equal(state.captured.oauth.options.redirectTo, `https://consultoradiagonales.com.ar/registro/?report=${request.report}&target=pdf`);
});

test("Google muestra errores y permite reintentar", async () => {
  const state = setup({ oauthError: new Error("provider unavailable") });
  await state.handlers["google:click"]();
  assert.equal(state.google.disabled, false);
  assert.match(state.status.textContent, /No pudimos iniciar sesión con Google/);
});

test("el enlace de correo conserva el informe y formato", async () => {
  const state = setup();
  await state.handlers["form:submit"]({ preventDefault() {} });
  assert.equal(state.captured.otp.email, "lector@example.invalid");
  assert.equal(state.captured.otp.options.emailRedirectTo, `https://consultoradiagonales.com.ar/registro/?report=${request.report}&target=pdf`);
  assert.match(state.status.textContent, /Revisá tu correo/);
});

test("sin configuración ambos métodos quedan deshabilitados", () => {
  const state = setup({ configured: false });
  assert.equal(state.google.disabled, true);
  assert.equal(state.submit.disabled, true);
});

test("una sesión existente continúa al informe", async () => {
  const state = setup({ session: { access_token: "test" } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.captured.redirect, `https://consultoradiagonales.com.ar/radiografias/acceso.html?report=${request.report}&target=pdf`);
});
