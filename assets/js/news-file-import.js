(function () {
  const zone = document.querySelector("[data-news-file-dropzone]");
  const input = document.querySelector("[data-news-file-input]");
  const status = document.querySelector("[data-news-file-status]");
  const count = document.querySelector("[data-news-import-count]");
  if (!zone || !input || !status) return;

  const supported = new Set(["html", "htm"]);
  let officePromise;
  let pdfPromise;

  function show(message, tone = "") {
    status.textContent = message;
    status.dataset.tone = tone;
  }

  function normalize(value) {
    return String(value || "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();
  }

  function documentTitle(name) {
    return normalize(name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
  }

  function linkText(element) {
    return normalize(wrapInline(element, inlineText(element)));
  }

  function inlineText(element) {
    return [...element.childNodes].map((node) => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent;
      if (node.nodeType !== Node.ELEMENT_NODE) return "";
      if (node.tagName === "BR") return " ";
      return wrapInline(node, inlineText(node));
    }).join("");
  }

  function wrapInline(element, content) {
    if (element.tagName === "A") {
      const url = element.getAttribute("href") || "";
      return /^https?:\/\/[^\s)]+$/i.test(url) && content ? `[${content}](${url})` : content;
    }
    if (["STRONG", "B"].includes(element.tagName)) return `**${content}**`;
    if (element.tagName === "MARK") return `==${content}==`;
    if (["EM", "I"].includes(element.tagName)) return `*${content}*`;
    return content;
  }

  function imageSource(image) {
    return image?.currentSrc || image?.getAttribute("src") || "";
  }

  function imageMetadata(image, figure, title) {
    const source = imageSource(image);
    if (!source) return null;
    const metadata = {
      alt: normalize(image.getAttribute("alt") || title),
      caption: normalize(figure?.querySelector("figcaption")?.textContent || ""),
    };
    if (/^data:image\/(?:png|jpeg|webp|avif);base64,/i.test(source)) return { ...metadata, dataUrl: source };
    if (/^data:/i.test(source)) return { ...metadata, unresolved: "imagen incrustada en un formato no admitido" };
    if (/^https:\/\//i.test(source) || source.startsWith("//") || source.startsWith("/")) {
      return { ...metadata, url: new URL(source, window.location.origin).href };
    }
    return { ...metadata, unresolved: source };
  }

  function htmlContent(source, filename) {
    const doc = new DOMParser().parseFromString(source, "text/html");
    doc.querySelectorAll("script,style,noscript,nav,aside,form,button,iframe,video,svg,.news-share-tools,.news-comments").forEach((node) => node.remove());
    const root = doc.querySelector("article.news-article, article, main") || doc.body;
    const headline = normalize(root.querySelector("h1")?.textContent || doc.title.split("|")[0] || documentTitle(filename));
    const deck = normalize(doc.querySelector('meta[name="description"]')?.content || root.querySelector(".news-article__header > p, .deck, .subtitulo")?.textContent || "");
    const body = root.querySelector(".article-body, .news-article__body") || root;
    const blocks = [];
    const coverFigure = root.querySelector("figure.cover, figure.portada, figure.news-article__cover, .news-article__image, [data-news-cover]");
    const coverImage = coverFigure?.querySelector("img") || (coverFigure?.tagName === "IMG" ? coverFigure : null);
    const cover = imageMetadata(coverImage, coverFigure, headline);
    const unresolvedImages = [];
    const visit = (parent) => {
      for (const child of parent.children) {
        if (child.matches("header, footer, .news-share-tools, .news-complete-report, .report-cta, .engagement, figure.cover, figure.portada, figure.news-article__cover, .news-article__image, [data-news-cover]")) continue;
        const tag = child.tagName;
        if (tag === "H1") continue;
        if (["H2", "H3", "H4"].includes(tag)) {
          const text = linkText(child);
          if (text) blocks.push({ type: "heading", text });
        } else if (tag === "BLOCKQUOTE") {
          const text = linkText(child);
          if (text) blocks.push({ type: "quote", text });
        } else if (tag === "TABLE") {
          const headers = [...child.querySelectorAll("thead th")].map((cell) => linkText(cell));
          const rows = [...child.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("th, td")].map((cell) => linkText(cell)));
          if (!headers.length) {
            const firstRow = rows.shift();
            if (firstRow) headers.push(...firstRow);
          }
          if (headers.length && rows.length) blocks.push({ type: "table", headers, rows });
        } else if (tag === "OL" || tag === "UL") {
          const items = [...child.children].filter((item) => item.tagName === "LI").map((item) => linkText(item)).filter(Boolean);
          if (items.length) blocks.push({ type: "list", ordered: tag === "OL", items });
        } else if (tag === "FIGURE" || tag === "IMG") {
          const image = tag === "IMG" ? child : child.querySelector("img");
          if (!image && tag === "FIGURE") { visit(child); continue; }
          const metadata = imageMetadata(image, tag === "FIGURE" ? child : null, headline);
          if (metadata?.unresolved) unresolvedImages.push(metadata.unresolved);
          else if (metadata) blocks.push({ type: "image", ...metadata });
        } else if (["P", "PRE"].includes(tag)) {
          const text = linkText(child);
          if (text) blocks.push({ type: "paragraph", text });
        } else visit(child);
      }
    };
    visit(body);
    const reportCta = root.querySelector(".report-cta, .news-complete-report");
    reportCta?.querySelectorAll("h2, h3, p, a").forEach((node) => {
      if (node.tagName === "A" && node.closest("p")) return;
      const text = linkText(node);
      if (text) blocks.push({ type: node.matches("h2, h3") ? "heading" : "paragraph", text });
    });
    return { title: headline, description: deck || blocks.find((block) => block.type === "paragraph" && block.text.length >= 40)?.text || "", blocks, cover, unresolvedImages };
  }

  function markdownContent(source, filename) {
    const parts = source.replace(/\r\n?/g, "\n").split(/\n\s*\n/);
    const blocks = [];
    let title = "";
    for (const part of parts) {
      const text = normalize(part.replace(/\n(?!#|>)/g, " ").replace(/\*\*(.*?)\*\*/g, "$1"));
      if (!text || /^!\[[^\]]*\]\([^)]*\)$/.test(text)) continue;
      const heading = text.match(/^(#{1,6})\s+(.+)$/);
      if (heading) {
        if (!title && heading[1].length === 1) title = normalize(heading[2]);
        else blocks.push({ type: "heading", text: normalize(heading[2]) });
      } else if (text.startsWith("> ")) {
        blocks.push({ type: "quote", text: normalize(text.replace(/^>\s?/gm, "")) });
      } else {
        blocks.push({ type: "paragraph", text: text.replace(/^[-*]\s+/gm, "• ") });
      }
    }
    if (!title && blocks[0]?.type === "paragraph" && blocks[0].text.length >= 12 && blocks[0].text.length <= 120 && !/[.!?]$/.test(blocks[0].text) && blocks[1]?.text.length >= 40) {
      title = blocks.shift().text;
    }
    return { title: title || documentTitle(filename), description: blocks.find((block) => block.type === "paragraph" && block.text.length >= 40)?.text || "", blocks };
  }

  function loadOffice() {
    if (!officePromise) officePromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "../assets/js/vendor/docstream-0.1.3.browser.js";
      script.onload = () => window.officeParser?.parseOffice ? resolve(window.officeParser) : reject(new Error("No se pudo iniciar el lector de Word."));
      script.onerror = () => reject(new Error("No se pudo cargar el lector de Word."));
      document.head.append(script);
    });
    return officePromise;
  }

  async function officeContent(file) {
    const office = await loadOffice();
    const parsed = await office.parseOffice(await file.arrayBuffer(), { extractAttachments: false, ocr: false });
    const markdown = parsed.toMarkdown();
    return markdownContent(markdown, file.name);
  }

  async function loadPdf() {
    if (!pdfPromise) pdfPromise = import("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";
      return pdfjs;
    });
    return pdfPromise;
  }

  async function pdfContent(file) {
    const pdfjs = await loadPdf();
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const metadata = await pdf.getMetadata().catch(() => ({}));
    const blocks = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      let line = "";
      let paragraph = "";
      const flushLine = () => {
        const clean = normalize(line);
        if (clean) paragraph += `${paragraph ? " " : ""}${clean}`;
        line = "";
      };
      const flushParagraph = () => {
        flushLine();
        if (paragraph) blocks.push({ type: "paragraph", text: paragraph });
        paragraph = "";
      };
      let previousY = null;
      let previousHeight = 12;
      for (const item of content.items) {
        if (typeof item.str !== "string") continue;
        const y = item.transform?.[5];
        if (previousY !== null && Number.isFinite(y) && Math.abs(y - previousY) > 1) {
          const gap = Math.abs(y - previousY);
          flushLine();
          if (gap > previousHeight * 1.65) flushParagraph();
        }
        line += `${line && !/^\s/.test(item.str) ? " " : ""}${item.str}`;
        if (item.hasEOL) flushLine();
        if (Number.isFinite(y)) previousY = y;
        if (item.height > 0) previousHeight = item.height;
      }
      flushParagraph();
    }
    await pdf.destroy();
    const first = blocks[0]?.text || "";
    const metadataTitle = normalize(metadata.info?.Title);
    const title = metadataTitle && !/^(document|untitled|informe)$/i.test(metadataTitle)
      ? metadataTitle : first.length >= 12 && first.length <= 150 && first !== first.toUpperCase() ? first : documentTitle(file.name);
    if (title === first) blocks.shift();
    return { title, description: blocks.find((block) => block.text.length >= 40)?.text || "", blocks };
  }

  function sizedBlocks(blocks) {
    const result = [];
    for (const block of blocks) {
      if (block.type === "image") {
        if (block.file || block.url) result.push(block);
        continue;
      }
      if (block.type === "list") {
        const items = (block.items || []).map(normalize).filter(Boolean);
        if (items.length > 100 || items.some((item) => item.length > 2_000)) throw new Error("Una lista supera los límites de carga admitidos.");
        if (items.length) result.push({ type: "list", ordered: Boolean(block.ordered), items });
        continue;
      }
      if (block.type === "table") {
        const headers = (block.headers || []).map(normalize);
        const rows = (block.rows || []).map((row) => row.map(normalize));
        if (headers.length > 12 || rows.length > 100 || headers.some((cell) => cell.length > 200) || rows.some((row) => row.length !== headers.length || row.some((cell) => cell.length > 2_000))) {
          throw new Error("Una tabla supera los límites admitidos (12 columnas, 100 filas y celdas acotadas). No se importó para evitar perder datos.");
        }
        if (headers.length && rows.length) result.push({ type: "table", headers, rows });
        continue;
      }
      const max = block.type === "heading" ? 220 : block.type === "quote" ? 1200 : 16000;
      const text = normalize(block.text);
      if (!text) continue;
      if (text.length <= max) result.push({ type: block.type, text });
      else if (block.type === "paragraph") {
        for (let start = 0; start < text.length; start += max) result.push({ type: "paragraph", text: text.slice(start, start + max) });
      } else result.push({ type: "paragraph", text });
    }
    if (!result.length) throw new Error("El archivo no contiene texto seleccionable. Si es un PDF escaneado, convertí primero su texto mediante OCR.");
    if (result.length <= 80) return result;
    const total = result.reduce((sum, block) => sum + String(block.text || JSON.stringify(block)).length, 0);
    const target = Math.max(1600, Math.ceil(total / 65));
    const compact = [];
    for (const block of result) {
      const last = compact[compact.length - 1];
      if (block.type === "paragraph" && last?.type === "paragraph" && last.text.length + block.text.length + 2 <= Math.min(target, 16000)) {
        last.text += `\n\n${block.text}`;
      } else compact.push({ ...block });
    }
    if (compact.length > 80) throw new Error("El documento supera los 80 bloques admitidos. Dividí el archivo en notas más breves.");
    return compact;
  }

  async function importFile(file) {
    if (!file) return;
    const extension = file.name.split(".").pop().toLowerCase();
    if (!supported.has(extension)) throw new Error("Elegí un archivo HTML listo para publicar.");
    if (file.size > 25 * 1024 * 1024) throw new Error("El archivo supera 25 MB.");
    show(`Procesando ${file.name}…`);
    const result = extension === "html" || extension === "htm"
      ? htmlContent(await file.text(), file.name)
      : extension === "pdf" ? await pdfContent(file) : await officeContent(file);
    if (result.unresolvedImages?.length) {
      throw new Error(`El documento contiene imágenes que no se pueden recuperar (${result.unresolvedImages.slice(0, 3).join(", ")}). Incrustalas en el HTML o usá direcciones HTTPS antes de importarlo.`);
    }
    const toImageFile = async (dataUrl, filenameBase) => {
      const blob = await (await fetch(dataUrl)).blob();
      const extensionByMime = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };
      const extension = extensionByMime[blob.type];
      if (!extension) throw new Error("Una imagen incrustada tiene un formato no compatible.");
      if (blob.size > 10 * 1024 * 1024) throw new Error("Una imagen supera el límite de 10 MB.");
      return new File([blob], `${filenameBase}.${extension}`, { type: blob.type });
    };
    if (result.cover?.dataUrl) {
      result.cover.file = await toImageFile(result.cover.dataUrl, "portada-importada");
      delete result.cover.dataUrl;
    }
    for (const [index, block] of result.blocks.entries()) {
      if (block.type === "image" && block.dataUrl) {
        block.file = await toImageFile(block.dataUrl, `imagen-${index + 1}`);
        delete block.dataUrl;
      }
    }
    const blocks = sizedBlocks(result.blocks);
    window.CDNewsImport.apply(blocks, result);
    input.value = "";
    show(result.cover?.unresolved
      ? `${file.name}: contenido importado para revisar. No se pudo recuperar la portada (${result.cover.unresolved}); seleccioná el archivo en el editor antes de guardar.`
      : `${file.name}: importado para revisar. Verificá formato y portada; después guardá el borrador o publicalo desde el editor.`, result.cover?.unresolved ? "error" : "success");
  }

  zone.addEventListener("click", (event) => { if (event.target !== input) input.click(); });
  zone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); input.click(); }
  });
  for (const type of ["dragenter", "dragover"]) zone.addEventListener(type, (event) => {
    event.preventDefault();
    zone.classList.add("is-dragging");
  });
  for (const type of ["dragleave", "drop"]) zone.addEventListener(type, (event) => {
    event.preventDefault();
    zone.classList.remove("is-dragging");
  });
  zone.addEventListener("drop", (event) => importFile(event.dataTransfer?.files?.[0]).catch((error) => show(error.message, "error")));
  input.addEventListener("change", () => importFile(input.files?.[0]).catch((error) => show(error.message, "error")));
  window.addEventListener("cd:news-import-reset", () => { input.value = ""; if (count) count.textContent = ""; show("El documento se procesa en tu navegador. Podés revisar el resultado antes de publicarlo."); });
  window.addEventListener("cd:news-imported", (event) => { if (count) count.textContent = `· ${event.detail.count} bloques`; });
})();
