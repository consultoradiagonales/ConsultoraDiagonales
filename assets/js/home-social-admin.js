(function () {
  const ADMIN_SESSION_KEY = "cd:admin_unlocked";
  const ADMIN_UPLOAD_KEY = "cd:admin_upload_key";
  let started = false;

  function endpoint() {
    return `${window.CD_SUPABASE?.url || ""}/functions/v1/home-social`;
  }

  function headers(json = false) {
    const config = window.CD_SUPABASE || {};
    const value = {
      apikey: config.anonKey || "",
      Authorization: `Bearer ${config.anonKey || ""}`,
      "x-admin-key": sessionStorage.getItem(ADMIN_UPLOAD_KEY) || "",
    };
    if (json) value["Content-Type"] = "application/json";
    return value;
  }

  function status(message, tone = "") {
    const target = document.querySelector("[data-admin-social-status]");
    if (!target) return;
    target.textContent = message;
    target.dataset.tone = tone;
  }

  async function load() {
    const response = await fetch(endpoint(), { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "No se pudo leer el contenido actual.");
    const field = document.querySelector("[data-admin-social-url]");
    if (field && data.url) field.value = data.url;
  }

  async function save(form) {
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    status("Publicando en el inicio...");
    try {
      const response = await fetch(endpoint(), {
        method: "POST",
        headers: headers(true),
        body: JSON.stringify({ url: form.elements.instagram_url.value }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "No se pudo actualizar el inicio.");
      form.elements.instagram_url.value = data.url;
      status("Contenido de Instagram actualizado en el inicio.", "success");
    } catch (error) {
      status(error.message || "No se pudo actualizar el inicio.", "error");
    } finally {
      button.disabled = false;
    }
  }

  function unlock() {
    if (started || sessionStorage.getItem(ADMIN_SESSION_KEY) !== "true") return;
    const form = document.querySelector("[data-admin-social]");
    if (!form) return;
    started = true;
    form.classList.remove("is-hidden");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      save(form);
    });
    load().catch((error) => status(error.message, "error"));
  }

  function observe() {
    const reportForm = document.querySelector("[data-admin-form]");
    if (reportForm) new MutationObserver(unlock).observe(reportForm, { attributes: true, attributeFilter: ["class"] });
    unlock();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", observe);
  else observe();
})();
