(function () {
  "use strict";
  const form = document.querySelector("[data-private-registration]");
  const status = document.querySelector("[data-private-status]");
  const submit = document.querySelector("[data-private-submit]");
  const google = document.querySelector("[data-private-google]");
  const auth = window.CDPrivateAuth;
  if (!form || !status || !submit) return;
  if (!auth?.client) {
    status.textContent = "No se pudo iniciar el acceso. Volvé a intentarlo más tarde.";
    submit.disabled = true;
    if (google) google.disabled = true;
    return;
  }

  const request = auth.requestedReport();
  let redirecting = false;
  function proceed(session) {
    if (!session?.access_token || !request.report || redirecting) return;
    redirecting = true;
    window.location.replace(auth.localUrl("/radiografias/acceso.html", request));
  }
  auth.client.auth.getSession().then(({ data }) => proceed(data?.session)).catch(() => {});
  auth.client.auth.onAuthStateChange((_event, session) => proceed(session));

  google?.addEventListener("click", async () => {
    google.disabled = true;
    status.textContent = "Abriendo Google…";
    try {
      const result = await auth.client.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: auth.localUrl("/registro/", request) },
      });
      if (result.error) throw result.error;
    } catch (_error) {
      status.textContent = "No pudimos iniciar sesión con Google. Volvé a intentarlo o usá tu correo electrónico.";
      google.disabled = false;
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = form.elements.email.value.trim();
    if (!email || !form.reportValidity()) return;
    submit.disabled = true;
    status.textContent = "Enviando enlace…";
    try {
      const result = await auth.client.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: auth.localUrl("/registro/", request), shouldCreateUser: true },
      });
      if (result.error) throw result.error;
      status.textContent = "Revisá tu correo y abrí el enlace para confirmar el acceso. Si no lo encontrás, revisá el correo no deseado.";
    } catch (_error) {
      status.textContent = "No pudimos enviar el enlace. Revisá tu correo y volvé a intentarlo.";
    } finally {
      submit.disabled = false;
    }
  });
})();
