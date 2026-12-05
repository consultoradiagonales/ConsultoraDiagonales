(function () {
  const instances = new WeakMap();

  function setFile(input, file) {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
  }

  function localDate() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function fileTitle(name) {
    return String(name || "")
      .replace(/\.(html?|pdf)$/i, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  async function htmlTitle(file) {
    try {
      const markup = await file.slice(0, 262144).text();
      const document = new DOMParser().parseFromString(markup, "text/html");
      return (document.querySelector("h1")?.textContent || document.title || "").replace(/\s+/g, " ").trim().slice(0, 180);
    } catch (_) {
      return "";
    }
  }

  function init(form) {
    const zone = form.querySelector("[data-report-dropzone]");
    const picker = form.querySelector("[data-report-drop-input]");
    const summary = form.querySelector("[data-report-drop-summary]");
    const htmlInput = form.elements.html_archivo;
    const pdfInput = form.elements.pdf_archivo;
    if (!zone || !picker || !summary || !htmlInput || !pdfInput) return;
    let automaticTitle = "";
    let selectionVersion = 0;

    function render(message = "") {
      summary.replaceChildren();
      for (const [label, input] of [["HTML", htmlInput], ["PDF", pdfInput]]) {
        const file = input.files?.[0];
        if (!file) continue;
        const chip = document.createElement("span");
        chip.className = "cd-report-dropzone__file";
        chip.title = file.name;
        chip.textContent = `${label}: ${file.name}`;
        summary.append(chip);
      }
      if (message) {
        const error = document.createElement("span");
        error.className = "cd-report-dropzone__error";
        error.setAttribute("role", "alert");
        error.textContent = message;
        summary.append(error);
      }
      zone.classList.toggle("has-files", Boolean(htmlInput.files?.length || pdfInput.files?.length));
    }

    async function accept(files) {
      const selected = Array.from(files || []);
      if (!selected.length) return;
      const htmlFiles = selected.filter((file) => /\.html?$/i.test(file.name));
      const pdfFiles = selected.filter((file) => /\.pdf$/i.test(file.name));
      if (selected.length !== htmlFiles.length + pdfFiles.length || htmlFiles.length > 1 || pdfFiles.length > 1) {
        render("Soltá un archivo HTML y, si querés, un PDF. Los demás formatos no se admiten.");
        return;
      }
      const currentVersion = ++selectionVersion;

      if (htmlFiles[0]) setFile(htmlInput, htmlFiles[0]);
      if (pdfFiles[0]) setFile(pdfInput, pdfFiles[0]);
      const isNew = !form.elements.id.value;
      const title = form.elements.titulo;
      const date = form.elements.fecha;
      const province = form.elements.provincia;
      if (isNew && !date.value) date.value = localDate();
      if (isNew && !province.value.trim()) province.value = "Sin especificar";
      if (isNew && htmlFiles[0] && (!title.value.trim() || title.value === automaticTitle)) {
        automaticTitle = fileTitle(htmlFiles[0].name) || "Informe";
        title.value = automaticTitle;
        const extracted = await htmlTitle(htmlFiles[0]);
        if (extracted && currentVersion === selectionVersion && title.value === automaticTitle) {
          title.value = extracted;
          automaticTitle = extracted;
        }
      }
      render(isNew && !htmlInput.files?.length ? "Agregá el HTML para crear el informe." : "");
    }

    zone.addEventListener("click", (event) => {
      if (event.target !== picker) picker.click();
    });
    zone.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      picker.click();
    });
    picker.addEventListener("change", () => {
      const selected = Array.from(picker.files || []);
      picker.value = "";
      accept(selected);
    });
    zone.addEventListener("dragover", (event) => {
      if (!Array.from(event.dataTransfer?.types || []).includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      zone.classList.add("is-dragging");
    });
    zone.addEventListener("dragleave", (event) => {
      if (!zone.contains(event.relatedTarget)) zone.classList.remove("is-dragging");
    });
    zone.addEventListener("drop", (event) => {
      event.preventDefault();
      zone.classList.remove("is-dragging");
      accept(event.dataTransfer?.files);
    });
    form.addEventListener("reset", () => {
      selectionVersion += 1;
      automaticTitle = "";
      window.setTimeout(() => render(), 0);
    });
    instances.set(form, render);
    render();
  }

  document.querySelectorAll("form[data-admin-form], form[data-form]").forEach(init);
  window.CDReportDropzone = { refresh: (form) => instances.get(form)?.() };
})();
