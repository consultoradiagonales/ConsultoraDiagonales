(function () {
  const zone = document.querySelector("[data-news-file-dropzone]");
  const input = document.querySelector("[data-news-file-input]");
  const status = document.querySelector("[data-news-file-status]");
  const summary = document.querySelector("[data-news-file-summary]");
  const count = document.querySelector("[data-news-import-count]");
  if (!zone || !input || !status) return;
  let version = 0;
  const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();
  function show(message, tone = "") { status.textContent = message; status.dataset.tone = tone; }
  function renderFile(file, error = "") {
    if (!summary) return;
    summary.replaceChildren();
    if (file) {
      const chip = document.createElement("span");
      chip.className = "cd-report-dropzone__file";
      chip.title = file.name;
      chip.textContent = `HTML: ${file.name}`;
      summary.append(chip);
    }
    if (error) {
      const message = document.createElement("span");
      message.className = "cd-report-dropzone__error";
      message.setAttribute("role", "alert");
      message.textContent = error;
      summary.append(message);
    }
    zone.classList.toggle("has-files", Boolean(file));
  }

  async function importFile(file) {
    if (!file) return;
    if (input.disabled) throw new Error("Esperá a que termine el guardado.");
    const current = ++version;
    if (!/\.html?$/i.test(file.name)) throw new Error("Elegí un archivo HTML completo.");
    if (file.size > 25 * 1024 * 1024) throw new Error("El HTML supera 25 MB.");
    if (!file.size) throw new Error("El archivo HTML está vacío.");
    renderFile(file);
    show(`Leyendo ${file.name}…`);
    const source = await file.text();
    if (!/<(?:!doctype\s+html|html|head|body)[\s>]/i.test(source)) throw new Error("El archivo no contiene un documento HTML completo.");
    const doc = new DOMParser().parseFromString(source, "text/html");
    const title = clean(doc.querySelector("h1")?.textContent || doc.title.split("|")[0] || file.name.replace(/\.html?$/i, ""));
    const description = clean(doc.querySelector('meta[name="description"]')?.content || doc.querySelector(".deck, .subtitulo, article p")?.textContent);
    const figure = doc.querySelector("figure.portada, figure.cover, figure.news-article__cover, .news-article__image, [data-news-cover]");
    const image = figure?.matches("img") ? figure : figure?.querySelector("img");
    const socialImage = doc.querySelector('meta[property="og:image"], meta[name="twitter:image"]');
    const metadata = { title, description };
    const coverSource = image?.getAttribute("src") || socialImage?.getAttribute("content") || "";
    if (coverSource) {
      const cover = {
        alt: clean(image?.alt || socialImage?.getAttribute("alt") || title),
        caption: clean(figure?.querySelector("figcaption")?.textContent),
      };
      const src = coverSource;
      if (/^data:image\/(png|jpeg|webp|avif);base64,/i.test(src)) {
        try {
          const blob = await (await fetch(src)).blob();
          if (blob.size <= 10 * 1024 * 1024) {
            const ext = {"image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/avif":"avif"}[blob.type];
            if (ext) cover.file = new File([blob], `portada.${ext}`, { type: blob.type });
          }
          if (!cover.file) cover.unresolved = true;
        } catch (_) { cover.unresolved = true; }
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
    const selected = Array.from(files || []);
    const htmlFiles = selected.filter((file) => /\.html?$/i.test(file.name));
    if (selected.length !== htmlFiles.length || htmlFiles.length > 1) {
      const message = "Soltá un solo archivo HTML. Los demás formatos no se admiten.";
      renderFile(null, message);
      show(message, "error");
      return;
    }
    const file = htmlFiles[0];
    importFile(file).catch((error) => { renderFile(file, error.message); show(error.message, "error"); });
  }
  zone.addEventListener("click", (event) => { if (event.target !== input && !input.disabled) input.click(); });
  zone.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!input.disabled) input.click();
  });
  for (const type of ["dragenter", "dragover"]) zone.addEventListener(type, (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = input.disabled ? "none" : "copy";
    zone.classList.add("is-dragging");
  });
  zone.addEventListener("dragleave", (event) => { if (!zone.contains(event.relatedTarget)) zone.classList.remove("is-dragging"); });
  zone.addEventListener("drop", (event) => { event.preventDefault(); zone.classList.remove("is-dragging"); accept(event.dataTransfer?.files); });
  input.addEventListener("change", () => { const selected = Array.from(input.files || []); input.value = ""; accept(selected); });
  window.addEventListener("cd:news-import-reset", () => { version++; input.value = ""; renderFile(null); if (count) count.textContent = ""; show("El HTML se conserva completo. Podés revisarlo antes de publicar."); });
  window.addEventListener("cd:news-imported", () => { if (count) count.textContent = "· documento cargado"; });
  zone.addEventListener("reset", () => { version++; renderFile(null); });
})();
