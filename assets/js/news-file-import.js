(function () {
  const zone = document.querySelector("[data-news-file-dropzone]");
  const input = document.querySelector("[data-news-file-input]");
  const status = document.querySelector("[data-news-file-status]");
  const count = document.querySelector("[data-news-import-count]");
  if (!zone || !input || !status) return;
  let version = 0;
  const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();
  function show(message, tone = "") { status.textContent = message; status.dataset.tone = tone; }

  async function importFile(file) {
    if (!file) return;
    if (input.disabled) throw new Error("Esperá a que termine el guardado.");
    const current = ++version;
    if (!/\.html?$/i.test(file.name)) throw new Error("Elegí un archivo HTML completo.");
    if (file.size > 25 * 1024 * 1024) throw new Error("El HTML supera 25 MB.");
    show(`Leyendo ${file.name}…`);
    const source = await file.text();
    if (!/<(?:!doctype\s+html|html|head|body)[\s>]/i.test(source)) throw new Error("El archivo no contiene un documento HTML completo.");
    const doc = new DOMParser().parseFromString(source, "text/html");
    const title = clean(doc.querySelector("h1")?.textContent || doc.title.split("|")[0] || file.name.replace(/\.html?$/i, ""));
    const description = clean(doc.querySelector('meta[name="description"]')?.content || doc.querySelector(".deck, .subtitulo, article p")?.textContent);
    const figure = doc.querySelector("figure.portada, figure.cover, figure.news-article__cover, .news-article__image, [data-news-cover]");
    const image = figure?.matches("img") ? figure : figure?.querySelector("img");
    const metadata = { title, description };
    if (image) {
      const src = image.getAttribute("src") || "";
      const cover = { alt: clean(image.alt || title), caption: clean(figure.querySelector("figcaption")?.textContent) };
      if (/^data:image\/(png|jpeg|webp|avif);base64,/i.test(src)) {
        const blob = await (await fetch(src)).blob();
        if (blob.size <= 10 * 1024 * 1024) {
          const ext = {"image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/avif":"avif"}[blob.type];
          cover.file = new File([blob], `portada.${ext}`, { type: blob.type });
        }
      } else if (/^https:\/\//i.test(src) || src.startsWith("/")) cover.url = new URL(src, location.origin).href;
      if (cover.file || cover.url) metadata.cover = cover;
    }
    // Metadata is extracted from a detached copy. The file itself is never rewritten.
    doc.querySelectorAll("script, style, nav, header, footer").forEach((node) => node.remove());
    const text = clean((doc.querySelector("article, main") || doc.body).textContent).slice(0, 12000);
    if (current !== version) return;
    window.CDNewsImport.apply([{ type: "html", filename: file.name, file, text }], metadata);
    input.value = "";
    show(`${file.name}: HTML completo cargado, con diseño, gráficos SVG e interacciones. Guardá el borrador o publicá en Perspectivas.`, "success");
  }
  function accept(files) {
    if (files?.length > 1) { show("Cargá un solo archivo HTML por nota.", "error"); return; }
    importFile(files?.[0]).catch((error) => show(error.message, "error"));
  }
  zone.addEventListener("click", (event) => { if (event.target !== input && !input.disabled) input.click(); });
  zone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (!input.disabled) input.click(); }
  });
  for (const type of ["dragenter", "dragover"]) zone.addEventListener(type, (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = input.disabled ? "none" : "copy";
    zone.classList.add("is-dragging");
  });
  zone.addEventListener("dragleave", (event) => { if (!zone.contains(event.relatedTarget)) zone.classList.remove("is-dragging"); });
  zone.addEventListener("drop", (event) => { event.preventDefault(); zone.classList.remove("is-dragging"); accept(event.dataTransfer?.files); });
  input.addEventListener("change", () => accept(input.files));
  window.addEventListener("cd:news-import-reset", () => { version++; input.value = ""; if (count) count.textContent = ""; show("El HTML se conserva completo. Podés revisarlo antes de publicar."); });
  window.addEventListener("cd:news-imported", () => { if (count) count.textContent = "· documento cargado"; });
})();
