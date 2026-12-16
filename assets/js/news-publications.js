(function () {
  const fields = "id,slug,titulo,subtitulo,seccion,fecha,radiografia_id,estado,published_at,pdf_url,pdf_file_name,imagen_url,imagen_alt,imagen_epigrafe,contenido,cuerpo,seo_title,seo_description,seo_keywords,autor,lectura_minutos,created_at,updated_at";
  const PDFJS_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs";
  const PDFJS_WORKER_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";
  let pdfJsPromise;
  let twitterScriptPromise;
  let fileNotesPromise;
  let fileNotes = [];

  function publishedFileNotes() {
    if (!fileNotesPromise) {
      fileNotesPromise = fetch('/assets/data/editorial-notes.json?v=20261205-kicillof')
        .then((response) => response.ok ? response.json() : [])
        .then((items) => {
          fileNotes = Array.isArray(items) ? items.filter((item) => ['featured', 'archived'].includes(item.estado)) : [];
          return fileNotes;
        }).catch(() => []);
    }
    return fileNotesPromise;
  }

  function mergePublications(remote, local) {
    const bySlug = new Map((remote || []).map((item) => [item.slug, item]));
    local.forEach((item) => bySlug.set(item.slug, item));
    return [...bySlug.values()].sort((a, b) =>
      String(b.published_at || b.fecha || '').localeCompare(String(a.published_at || a.fecha || '')));
  }

  function client() {
    const config = window.CD_SUPABASE || {};
    if (!config.url || !config.anonKey || !window.supabase) return null;
    return window.supabase.createClient(config.url, config.anonKey);
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function escapeAttribute(value) {
    return escapeHtml(value).replace(/`/g, "&#096;");
  }

  function safeHttpsUrl(value) {
    if (!String(value || "").trim()) return "";
    try {
      const url = new URL(String(value || ""), window.location.origin);
      if (url.protocol === "http:" && ["consultoradiagonales.com.ar", "www.consultoradiagonales.com.ar"].includes(url.hostname)) {
        url.protocol = "https:";
      }
      if (url.pathname === '/assets/img/noticias/patricia-bullrich-senado.avif') url.pathname = '/assets/img/noticias/patricia-bullrich-senado.jpg';
      return ["https:", "http:"].includes(url.protocol) ? url.href : "";
    } catch (_) {
      return "";
    }
  }

  function dateLabel(value) {
    if (!value) return "";
    const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "long", year: "numeric" }).format(date);
  }

  function articleUrl(slug) {
    const fileNote = fileNotes.find((item) => item.slug === slug);
    if (fileNote?.canonical_path) return new URL(fileNote.canonical_path, window.location.origin).href;
    const url = new URL("/noticias/nota.html", window.location.origin);
    if (slug) url.searchParams.set("slug", slug);
    return url.href;
  }

  function currentSlug(container) {
    return (
      container?.dataset?.slug ||
      document.querySelector("[data-news-slug]")?.dataset.newsSlug ||
      new URLSearchParams(window.location.search).get("slug") ||
      ""
    );
  }

  function absoluteImageUrl(item) {
    return safeHttpsUrl(item?.imagen_url)?.replace('/assets/img/noticias/patricia-bullrich-senado.avif', '/assets/img/noticias/patricia-bullrich-senado.jpg');
  }

  function reportUrl(item) {
    if (item?.source_file && item.report_url) return safeHttpsUrl(item.report_url);
    if (!item?.radiografia_id) return "";
    const url = new URL("../radiografias/informe.html", window.location.href);
    url.searchParams.set("report", item.radiografia_id);
    if (item.titulo) url.searchParams.set("title", item.titulo);
    return url.href;
  }

  function newsPdfUrl(item) {
    const config = window.CD_SUPABASE || {};
    if (!config.url || !item?.id || !item?.pdf_url) return "";
    const url = new URL("/functions/v1/news-access", config.url);
    url.searchParams.set("news", item.id);
    return url.href;
  }

  function setMeta(selector, attribute, value) {
    let element = document.head.querySelector(selector);
    if (!element) {
      element = document.createElement("meta");
      const match = selector.match(/\[(name|property)="([^"]+)"\]/);
      if (match) element.setAttribute(match[1], match[2]);
      document.head.appendChild(element);
    }
    element.setAttribute(attribute, value);
  }

  function blockText(item) {
    if (!Array.isArray(item?.contenido)) return String(item?.cuerpo || "").slice(0, 12_000);
    return item.contenido.map((block) => {
      const type = String(block?.type || "");
      if (["paragraph", "heading", "quote", "html"].includes(type)) return String(block?.text || "");
      if (type === "list" && Array.isArray(block.items)) return block.items.map(String).join(" ");
      if (type === "table" && Array.isArray(block.headers) && Array.isArray(block.rows)) {
        return [block.headers, ...block.rows].map((row) => Array.isArray(row) ? row.map(String).join(" ") : "").join(" ");
      }
      return "";
    }).filter(Boolean).join(" ").slice(0, 12_000);
  }

  function updateArticleSeo(item) {
    const title = `${item.seo_title || item.titulo} | Consultora Diagonales`;
    const description = String(item.seo_description || item.subtitulo || "").slice(0, 180);
    const canonicalUrl = articleUrl(item.slug);
    const image = absoluteImageUrl(item);
    document.title = title;
    setMeta('meta[name="description"]', "content", description);
    setMeta('meta[property="og:title"]', "content", title);
    setMeta('meta[property="og:description"]', "content", description);
    setMeta('meta[property="og:url"]', "content", canonicalUrl);
    setMeta('meta[property="og:type"]', "content", "article");
    setMeta('meta[name="twitter:title"]', "content", title);
    setMeta('meta[name="twitter:description"]', "content", description);
    if (item.seccion) setMeta('meta[property="article:section"]', "content", item.seccion);
    if (item.published_at || item.fecha) setMeta('meta[property="article:published_time"]', "content", item.published_at || item.fecha);
    if (item.updated_at) setMeta('meta[property="article:modified_time"]', "content", item.updated_at);
    const keywords = Array.isArray(item.seo_keywords) ? item.seo_keywords.filter(Boolean).join(", ") : "";
    if (keywords) setMeta('meta[name="keywords"]', "content", keywords);
    if (image) {
      setMeta('meta[property="og:image"]', "content", image);
      setMeta('meta[property="og:image:secure_url"]', "content", image);
      setMeta('meta[name="twitter:image"]', "content", image);
      setMeta('meta[name="twitter:card"]', "content", "summary_large_image");
    }
    const canonical = document.head.querySelector('link[rel="canonical"]') || document.head.appendChild(document.createElement("link"));
    canonical.setAttribute("rel", "canonical");
    canonical.setAttribute("href", canonicalUrl);
    let schema = document.getElementById("news-article-schema");
    if (!schema) {
      schema = document.createElement("script");
      schema.id = "news-article-schema";
      schema.type = "application/ld+json";
      document.head.appendChild(schema);
    }
    schema.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "NewsArticle",
      headline: item.titulo,
      alternativeHeadline: item.seo_title || undefined,
      description,
      articleBody: blockText(item) || undefined,
      datePublished: item.published_at || item.fecha,
      dateModified: item.updated_at || item.published_at || item.fecha,
      articleSection: item.seccion || undefined,
      keywords: keywords || undefined,
      mainEntityOfPage: canonicalUrl,
      author: { "@type": "Organization", name: item.autor || "Consultora Diagonales" },
      publisher: { "@type": "Organization", name: "Consultora Diagonales", url: "https://consultoradiagonales.com.ar/" },
      image: image || undefined,
    });
  }

  function appendLinkedText(target, text) {
    const value = String(text || "");
    const pattern = /\[([^\]\n]{1,220})\]\((https:\/\/[^\s)]+)\)/g;
    let cursor = 0;
    let match;
    while ((match = pattern.exec(value))) {
      appendBoldText(target, value.slice(cursor, match.index));
      const href = safeHttpsUrl(match[2]);
      if (href) {
        const link = document.createElement("a");
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        appendBoldText(link, match[1]);
        target.append(link);
      } else {
        target.append(document.createTextNode(match[0]));
      }
      cursor = pattern.lastIndex;
    }
    appendBoldText(target, value.slice(cursor));
  }

  function appendBoldText(target, value) {
    const pattern = /==([^=\n]+)==|\*\*([^*\n]+)\*\*|(?<!\*)\*([^*\n]+)\*(?!\*)/g;
    let cursor = 0;
    for (const match of String(value || '').matchAll(pattern)) {
      target.append(document.createTextNode(value.slice(cursor, match.index)));
      const emphasis = document.createElement(match[1] ? 'mark' : match[2] ? 'strong' : 'em');
      appendBoldText(emphasis, match[1] || match[2] || match[3]);
      target.append(emphasis);
      cursor = match.index + match[0].length;
    }
    target.append(document.createTextNode(value.slice(cursor)));
  }

  function normalizedBlocks(item) {
    if (Array.isArray(item?.contenido) && item.contenido.length) return item.contenido;
    const fallback = String(item?.cuerpo || "").trim();
    return fallback ? fallback.split(/\n{2,}/).map((text) => ({ type: "paragraph", text })) : [];
  }

  function loadTwitterWidgets(scope) {
    if (window.twttr?.widgets?.load) {
      window.twttr.widgets.load(scope);
      return;
    }
    if (!twitterScriptPromise) {
      twitterScriptPromise = new Promise((resolve) => {
        const script = document.createElement("script");
        script.id = "cd-twitter-widgets";
        script.async = true;
        script.src = "https://platform.twitter.com/widgets.js";
        script.onload = () => resolve(window.twttr);
        script.onerror = () => resolve(null);
        document.head.append(script);
      });
    }
    twitterScriptPromise.then(() => window.twttr?.widgets?.load?.(scope));
  }

  function renderEmbed(block) {
    const wrap = document.createElement("section");
    wrap.className = "news-social-embed";
    const href = safeHttpsUrl(block.url);
    if (!href) return wrap;
    if (block.provider === "instagram") {
      const iframe = document.createElement("iframe");
      iframe.src = `${href.replace(/\/$/, "")}/embed/captioned/`;
      iframe.title = "Publicación de Instagram";
      iframe.loading = "lazy";
      iframe.allow = "encrypted-media; clipboard-write";
      iframe.referrerPolicy = "strict-origin-when-cross-origin";
      wrap.append(iframe);
      return wrap;
    }
    const quote = document.createElement("blockquote");
    quote.className = "twitter-tweet";
    const link = document.createElement("a");
    link.href = href;
    link.textContent = "Ver publicación en X";
    quote.append(link);
    wrap.append(quote);
    loadTwitterWidgets(wrap);
    return wrap;
  }

  function renderBlocks(item, target, options = {}) {
    normalizedBlocks(item).forEach((block) => {
      const type = String(block?.type || "");
      if (type === "heading") {
        const heading = document.createElement("h2");
        appendLinkedText(heading, String(block.text || ""));
        target.append(heading);
      } else if (type === "quote") {
        const quote = document.createElement("blockquote");
        quote.className = "news-article__quote";
        appendLinkedText(quote, String(block.text || ""));
        if (block.cite) {
          const cite = document.createElement("cite");
          cite.textContent = String(block.cite);
          quote.append(cite);
        }
        target.append(quote);
      } else if (type === "image") {
        const rawUrl = String(block.url || "");
        const url = options.preview && rawUrl.startsWith("blob:") ? rawUrl : safeHttpsUrl(rawUrl);
        if (!url) return;
        const figure = document.createElement("figure");
        figure.className = "news-inline-image";
        const image = document.createElement("img");
        image.src = url;
        image.alt = String(block.alt || "");
        image.loading = "lazy";
        image.decoding = "async";
        const mobileUrl = safeHttpsUrl(block.mobile_url);
        if (block.mobile_url && mobileUrl) {
          const picture = document.createElement('picture');
          const source = document.createElement('source');
          source.media = '(max-width: 600px)';
          source.srcset = mobileUrl;
          picture.append(source, image);
          const expand = document.createElement('a');
          expand.href = url;
          expand.target = '_blank';
          expand.rel = 'noopener noreferrer';
          expand.setAttribute('aria-label', 'Ampliar gráfico');
          expand.append(picture);
          figure.append(expand);
        } else {
          figure.append(image);
        }
        if (block.caption) {
          const caption = document.createElement("figcaption");
          caption.textContent = String(block.caption) + (block.mobile_url ? ' Tocá el gráfico para ampliarlo.' : '');
          figure.append(caption);
        }
        target.append(figure);
      } else if (type === "list") {
        const list = document.createElement(block.ordered ? "ol" : "ul");
        list.className = "news-article__list";
        (Array.isArray(block.items) ? block.items : []).forEach((value) => {
          const item = document.createElement("li");
          appendLinkedText(item, String(value || ""));
          list.append(item);
        });
        if (list.children.length) target.append(list);
      } else if (type === "table") {
        const headers = Array.isArray(block.headers) ? block.headers : [];
        const rows = Array.isArray(block.rows) ? block.rows : [];
        if (!headers.length) return;
        const wrap = document.createElement("div");
        wrap.className = "news-article__table-scroll";
        const table = document.createElement("table");
        const thead = document.createElement("thead");
        const headingRow = document.createElement("tr");
        headers.forEach((value) => {
          const cell = document.createElement("th");
          cell.scope = "col";
          appendLinkedText(cell, String(value || ""));
          headingRow.append(cell);
        });
        thead.append(headingRow);
        table.append(thead);
        const tbody = document.createElement("tbody");
        rows.forEach((row) => {
          const tr = document.createElement("tr");
          headers.forEach((_, index) => {
            const cell = document.createElement("td");
            appendLinkedText(cell, String(row?.[index] || ""));
            tr.append(cell);
          });
          tbody.append(tr);
        });
        table.append(tbody);
        wrap.append(table);
        target.append(wrap);
      } else if (type === "embed") {
        target.append(renderEmbed(block));
      } else if (type === "paragraph") {
        String(block.text || "").split(/\n\s*\n/).filter(Boolean).forEach((text) => {
          const paragraph = document.createElement("p");
          appendLinkedText(paragraph, text);
          target.append(paragraph);
        });
      }
    });
  }

  async function loadPdfJs() {
    if (!pdfJsPromise) {
      pdfJsPromise = import(PDFJS_URL).then((module) => {
        module.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
        return module;
      });
    }
    return pdfJsPromise;
  }

  async function renderNewsPdf(target, url, article) {
    if (!target || !url) return;
    try {
      const pdfjs = await loadPdfJs();
      const pdf = await pdfjs.getDocument({ url }).promise;
      target.innerHTML = "";
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const base = page.getViewport({ scale: 1 });
        const availableWidth = Math.min(980, Math.max(280, target.clientWidth - 32));
        const cssScale = availableWidth / base.width;
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        const renderViewport = page.getViewport({ scale: cssScale * pixelRatio });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(renderViewport.width / pixelRatio)}px`;
        canvas.style.height = `${Math.floor(renderViewport.height / pixelRatio)}px`;
        canvas.setAttribute("aria-label", `Página ${pageNumber} de ${pdf.numPages}`);
        const pageShell = document.createElement("div");
        pageShell.className = "news-pdf-page";
        pageShell.append(canvas);
        target.append(pageShell);
        await page.render({ canvasContext: canvas.getContext("2d"), viewport: renderViewport }).promise;
      }
      article.querySelector("[data-report-unlock]")?.classList.remove("is-locked");
    } catch (_) {
      target.innerHTML = '<div class="empty-state">No se pudo cargar la nota histórica. Recargá esta página para volver a intentarlo.</div>';
    }
  }

  function createShare(item, preview) {
    const shareUrl = articleUrl(item.slug);
    const institutionalVideo = "https://consultoradiagonales.com.ar/assets/video/institucional-consultora-diagonales.mp4";
    const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${item.titulo}\n\n${shareUrl}\n\nConocé a Consultora Diagonales: ${institutionalVideo}`)}`;
    const twitter = `https://x.com/intent/post?text=${encodeURIComponent(`${item.titulo}\n\n${shareUrl}`)}`;
    const aside = document.createElement("aside");
    aside.className = "news-share-tools";
    const copy = document.createElement("div");
    copy.className = "news-share-tools__copy";
    const label = document.createElement("span");
    label.textContent = preview ? "Vista previa editorial" : "Difundí esta nota";
    const title = document.createElement("p");
    title.textContent = item.titulo;
    copy.append(label, title);
    const actions = document.createElement("div");
    actions.className = "news-share-tools__actions";
    if (preview) {
      const note = document.createElement("span");
      note.className = "news-preview-note";
      note.textContent = "La URL final se habilita al publicar.";
      actions.append(note);
    } else {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Copiar enlace";
      button.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(shareUrl);
          button.textContent = "Enlace copiado";
        } catch (_) {
          window.prompt("Copiá este enlace", shareUrl);
        }
      });
      const whatsappLink = document.createElement("a");
      whatsappLink.href = whatsapp;
      whatsappLink.target = "_blank";
      whatsappLink.rel = "noopener noreferrer";
      whatsappLink.textContent = "WhatsApp";
      const xLink = document.createElement("a");
      xLink.href = twitter;
      xLink.target = "_blank";
      xLink.rel = "noopener noreferrer";
      xLink.textContent = "Compartir en X";
      actions.append(button, whatsappLink, xLink);
    }
    aside.append(copy, actions);
    return aside;
  }

  function mixRgb(from, to, amount) {
    return from.map((value, index) => Math.round(value + (to[index] - value) * amount));
  }

  function rgbText(rgb) {
    return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  }

  function paintHeadlineLines(headline) {
    if (!headline) return;
    const original = headline.dataset.titleText || headline.textContent || "";
    headline.dataset.titleText = original;
    const words = original.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;
    headline.replaceChildren(...words.flatMap((word, index) => {
      const span = document.createElement("span");
      span.className = "news-article__title-word";
      span.textContent = word;
      return index < words.length - 1 ? [span, document.createTextNode(" ")] : [span];
    }));
    window.requestAnimationFrame(() => {
      const lineMap = new Map();
      Array.from(headline.children).forEach((word) => {
        const top = Math.round(word.offsetTop);
        if (!lineMap.has(top)) lineMap.set(top, []);
        lineMap.get(top).push(word);
      });
      const lines = Array.from(lineMap.keys()).sort((a, b) => a - b);
      const dark = [3, 24, 39];
      const deep = [5, 45, 70];
      const light = [244, 253, 255];
      const cyan = [140, 236, 255];
      lines.forEach((top) => {
        lineMap.get(top).forEach((word) => {
          word.style.setProperty("--line-start", rgbText(dark));
          word.style.setProperty("--line-end", rgbText(deep));
        });
      });
    });
  }

  function createAdminBar(item, options) {
    if (item.source_file) return null;
    if (options.preview) return null;
    const adminKey = sessionStorage.getItem("cd:admin_unlocked");
    if (adminKey !== "true") return null;
    const bar = document.createElement("div");
    bar.className = "news-admin-bar";
    const label = document.createElement("span");
    label.textContent = "Panel admin";
    const link = document.createElement("a");
    link.href = `../admin/index.html`;
    link.textContent = "✏ Modificar esta nota";
    link.addEventListener("click", (event) => {
      event.preventDefault();
      sessionStorage.setItem("cd:admin_edit_news", item.id);
      window.location.href = link.href;
    });
    bar.append(label, link);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Eliminar nota";
    remove.addEventListener("click", async () => {
      if (!window.confirm("¿Eliminar esta nota definitivamente? También se quitará su PDF.")) return;
      remove.disabled = true;
      try {
        const config = window.CD_SUPABASE || {};
        const response = await fetch(`${config.url}/functions/v1/admin-manage-news`, {
          method: "POST",
          headers: {
            apikey: config.anonKey || "",
            Authorization: `Bearer ${config.anonKey || ""}`,
            "x-admin-key": sessionStorage.getItem("cd:admin_upload_key") || "",
            "content-type": "application/json",
          },
          body: JSON.stringify({ action: "delete", id: item.id }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
        window.location.href = "../admin/index.html";
      } catch (error) {
        remove.disabled = false;
        window.alert(error.message || "No se pudo eliminar la nota.");
      }
    });
    bar.append(remove);
    return bar;
  }

  function renderArticle(item, container, options = {}) {
    const original = item?.contenido?.find((block) => block.type === "html");
    if (!options.preview) document.body.classList.toggle("has-original-news", Boolean(original));
    const existingFrame = container.querySelector(".news-original-document");
    if (original && existingFrame && existingFrame.dataset.source === original.url && existingFrame.src) {
      if (!options.preview) updateArticleSeo(item);
      return existingFrame.closest("article");
    }
    if (!item) {
      if (!options.preview) document.body.classList.remove("has-news-article");
      container.innerHTML = '<div class="empty-state">Esta nota no está disponible.</div>';
      return null;
    }
    if (!options.preview) document.body.classList.add("has-news-article");
    const article = document.createElement("article");
    article.className = "news-article";
    if (options.preview) article.classList.add("news-article--preview");
    const rawCoverUrl = String(item.imagen_url || "");
    const coverUrl = options.preview && rawCoverUrl.startsWith("blob:") ? rawCoverUrl : imageForItem(item);
    const adminBar = createAdminBar(item, options);
    if (adminBar) article.append(adminBar);
    if (original && !item._htmlResolved) {
      article.classList.add("news-article--original");
      const message = document.createElement("p");
      message.setAttribute("role", "status");
      message.textContent = "Abriendo el HTML completo…";
      const frame = document.createElement("iframe");
      frame.className = "news-original-document";
      frame.title = item.titulo || "Nota completa";
      frame.setAttribute("sandbox", "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation allow-downloads");
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      frame.addEventListener("load", () => { if (frame.src) message.hidden = true; });
      article.append(message, frame);
      container.replaceChildren(article);
      const source = String(original.url || "");
      frame.dataset.source = source;
      const storagePrefix = `${window.CD_SUPABASE?.url}/storage/v1/object/public/radiografias/noticias-html/`;
      const validSource = source.startsWith(storagePrefix) || (options.preview && source.startsWith("blob:"));
      if (validSource && window.CDReportHtml?.originalHtmlBlobUrl) {
        const config = window.CD_SUPABASE || {};
        const local = options.preview && source.startsWith("blob:");
        const access = local ? source : `${config.url}/functions/v1/news-access?news=${encodeURIComponent(item.id)}&target=html`;
        const headers = local ? {} : { apikey: config.anonKey, Authorization: `Bearer ${config.anonKey}` };
        if (!local && options.preview) headers["x-admin-key"] = sessionStorage.getItem("cd:admin_upload_key") || "";
        window.CDReportHtml.originalHtmlBlobUrl(access, headers).then((url) => {
          if (article.isConnected) frame.src = url;
          else URL.revokeObjectURL(url);
        }).catch(() => { message.textContent = "No se pudo abrir el HTML. Volvé a cargar la página para reintentar."; });
      } else message.textContent = "El archivo HTML todavía no está disponible. Guardá la nota para completar la carga.";
      if (!options.preview) {
        updateArticleSeo(item);
        window.trackEvent?.("article_view", { news_id: item.id || null, news_slug: item.slug || null, title: item.titulo || "" });
      }
      return article;
    }
    const header = document.createElement("header");
    header.className = "news-article__header";
    if (coverUrl) {
      header.classList.add("news-article__header--with-cover");
      header.style.setProperty("--news-cover-image", `url("${coverUrl.replace(/"/g, "%22")}")`);
    }
    const meta = document.createElement("div");
    meta.className = "news-article__meta";
    const section = document.createElement("span");
    section.textContent = item.seccion || "Actualidad";
    const date = document.createElement("time");
    date.textContent = dateLabel(item.published_at || item.fecha);
    meta.append(section, date);
    if (item.autor || item.lectura_minutos) {
      const detail = document.createElement("span");
      detail.className = "news-article__reading";
      detail.textContent = [item.autor, item.lectura_minutos ? `${item.lectura_minutos} min de lectura` : ""].filter(Boolean).join(" · ");
      meta.append(detail);
    }
    const headline = document.createElement("h1");
    headline.className = "news-article__title";
    headline.textContent = item.titulo;
    const deck = document.createElement("p");
    deck.textContent = item.subtitulo;
    header.append(meta, headline, deck);
    article.append(header);

    if (coverUrl) {
      const cover = document.createElement("figure");
      cover.className = "news-article__image";
      const image = document.createElement("img");
      image.src = coverUrl;
      image.alt = item.imagen_alt || item.titulo || "";
      image.decoding = "async";
      cover.append(image);
      if (item.imagen_epigrafe) {
        const caption = document.createElement("figcaption");
        caption.textContent = item.imagen_epigrafe;
        cover.append(caption);
      }
      article.append(cover);
    }

    const blocks = normalizedBlocks(item);
    if (blocks.length) {
      const body = document.createElement("section");
      body.className = "news-article__body";
      renderBlocks(item, body, options);
      article.append(body);
    } else {
      const pdf = newsPdfUrl(item);
      if (pdf) {
        const reader = document.createElement("section");
        reader.className = "news-pdf-reader";
        reader.setAttribute("aria-label", "Nota histórica en PDF");
        const documentTarget = document.createElement("div");
        documentTarget.className = "news-pdf-document";
        documentTarget.innerHTML = '<div class="empty-state">Cargando la nota histórica.</div>';
        reader.append(documentTarget);
        article.append(reader);
        window.setTimeout(() => renderNewsPdf(documentTarget, pdf, article), 0);
      } else {
        const empty = document.createElement("p");
        empty.className = "news-article__empty";
        empty.textContent = "Esta nota todavía no tiene contenido editorial publicado.";
        article.append(empty);
      }
    }

    article.append(createShare(item, Boolean(options.preview)));
    const report = reportUrl(item);
    if (report) {
      const complete = document.createElement("footer");
      complete.className = "news-complete-report";
      complete.dataset.reportUnlock = "";
      const text = document.createElement("p");
      text.textContent = item.report_url
        ? "Consultá la radiografía completa de Consultora Diagonales."
        : "Accedé a la radiografía, su PDF y todos sus gráficos.";
      const link = document.createElement("a");
      link.href = report;
      link.textContent = item.report_url ? "Consultar la radiografía en el repositorio" : "INFORME COMPLETO";
      complete.append(text, link);
      article.append(complete);
    }
    container.replaceChildren(article);
    paintHeadlineLines(headline);
    if (!options.preview) {
      updateArticleSeo(item);
      if (container.matches("[data-news-article]")) {
        window.trackEvent?.("article_view", {
          news_id: item.id || null,
          news_slug: item.slug || null,
          title: item.titulo || "",
        });
      }
    }
    return article;
  }

  async function featuredNews() {
    return (await archivedNews()).find((item) => item.estado === 'featured') || null;
  }

  async function archivedNews() {
    const local = await publishedFileNotes();
    const supabase = client();
    if (!supabase) return local;
    try {
      const { data, error } = await supabase
      .from("noticias")
      .select(fields)
      .in("estado", ["featured", "archived"])
      .order("published_at", { ascending: false })
      .order("fecha", { ascending: false });
      if (error) throw error;
      return mergePublications(data, local);
    } catch (error) {
      if (local.length) return local;
      throw error;
    }
  }

  async function articleBySlug(slug) {
    const local = await publishedFileNotes();
    const fileNote = local.find((item) => item.slug === slug);
    if (fileNote) return fileNote;
    const supabase = client();
    if (!supabase || !slug) return null;
    const { data, error } = await supabase
      .from("noticias")
      .select(fields)
      .eq("slug", slug)
      .in("estado", ["featured", "archived"])
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async function resolveArticle(item) {
    const block = item?.contenido?.find((entry) => entry.type === "html");
    const source = String(block?.url || "");
    const config = window.CD_SUPABASE || {};
    const prefix = `${config.url}/storage/v1/object/public/radiografias/noticias-html/`;
    if (!item || !source.startsWith(prefix)) return item;
    try {
      const response = await fetch(`${config.url}/functions/v1/news-access?news=${encodeURIComponent(item.id)}&target=html`, {
        headers: { apikey: config.anonKey, Authorization: `Bearer ${config.anonKey}` },
        cache: "no-store",
      });
      if (!response.ok) return item;
      const html = await response.text();
      if (!/<(?:!doctype\s+html|html|head|body)[\s>]/i.test(html)) return item;
      const documentHtml = new DOMParser().parseFromString(html, "text/html");
      const cover = documentHtml.querySelector("figure.portada img, figure.cover img, figure.news-article__cover img, .news-article__image img, [data-news-cover] img, meta[property='og:image'], meta[name='twitter:image']");
      const coverSource = cover?.getAttribute("src") || cover?.getAttribute("content") || "";
      const embeddedImage = coverSource.match(/^data:image\/(jpeg|png|webp);base64,([a-z0-9+/=]+)$/i);
      const coverUrl = embeddedImage && item.slug === "buenos-aires-2027-el-voto-que-puede-cambiar-segun-la-escala"
        ? new URL("/assets/img/noticias/buenos-aires-2027/portada.jpg", window.location.origin).href
        : safeHttpsUrl(coverSource);
      if (!item.imagen_url && coverUrl) {
        item = { ...item, imagen_url: coverUrl, imagen_alt: cover.getAttribute("alt") || item.imagen_alt || item.titulo };
      }
      const text = documentHtml.body?.innerText?.trim() || item.contenido.find((entry) => entry.type === "html")?.text?.trim();
      if (text) item = { ...item, contenido: [{ type: "paragraph", text }], _htmlResolved: true };
    } catch (_) {}
    return item;
  }

  function imageForItem(item) {
    const direct = absoluteImageUrl(item);
    if (direct) return direct;
    const fallback = fileNotes.find((note) => note.slug === item?.slug);
    return absoluteImageUrl(fallback) || (item?.slug === "buenos-aires-2027-el-voto-que-puede-cambiar-segun-la-escala"
      ? new URL("/assets/img/noticias/buenos-aires-2027/portada.jpg", window.location.origin).href
      : "");
  }

  function renderFeatured(item, container) {
    if (!item) {
      if (container.querySelector("[data-static-news]")) {
        container.hidden = false;
        return;
      }
      container.hidden = true;
      container.innerHTML = "";
      return;
    }
    container.hidden = false;
    const imageUrl = imageForItem(item) || container.querySelector("[data-static-news] img")?.src || "";
    const image = imageUrl
      ? `<img src="${escapeAttribute(imageUrl)}" alt="${escapeAttribute(item.imagen_alt || item.titulo)}" loading="eager" decoding="async" />`
      : "";
    container.innerHTML = `
      <article class="featured-news-card__inner">
        <a class="featured-news-card__link" href="${escapeAttribute(articleUrl(item.slug))}" aria-label="Leer ${escapeAttribute(item.titulo)}">
          <div class="featured-news-card__copy">
            <span>Última noticia</span>
            <h2>${escapeHtml(item.titulo)}</h2>
            <p>${escapeHtml(item.subtitulo)}</p>
            <strong>Leer nota <i aria-hidden="true">→</i></strong>
          </div>
          <div class="featured-news-card__image">${image}</div>
        </a>
      </article>`;
  }

  function renderArchive(items, container) {
    const dynamicUrls = new Set(items.map((item) => new URL(articleUrl(item.slug), window.location.origin).href));
    const isPerspectives = window.location.pathname === "/perspectivas/";
    const staticCards = [...container.querySelectorAll("[data-static-news]")]
      .filter((card) => !dynamicUrls.has(card.querySelector("a[href]")?.href))
      .map((card) => card.outerHTML).join("");
    if (!items.length) {
      container.innerHTML = staticCards || '<div class="empty-state">Las notas publicadas aparecerán aquí.</div>';
      return;
    }
    const renderedItems = isPerspectives ? items.filter((item) => item.estado === "featured" || item.estado === "archived") : items;
    container.innerHTML = (isPerspectives ? "" : staticCards) + renderedItems.map((item) => {
      const imageUrl = imageForItem(item);
      return `
      <article class="news-archive-card">
        <a class="news-archive-card__image${imageUrl ? "" : " is-empty"}" href="${escapeAttribute(articleUrl(item.slug))}">
          ${imageUrl ? `<img src="${escapeAttribute(imageUrl)}" alt="${escapeAttribute(item.imagen_alt || item.titulo)}" loading="lazy" decoding="async" />` : "<span>Diagonales</span>"}
        </a>
        <div class="news-archive-card__copy">
          <div><span>${escapeHtml(item.seccion || "Actualidad")}</span><time>${escapeHtml(dateLabel(item.published_at || item.fecha))}</time></div>
          <h2><a href="${escapeAttribute(articleUrl(item.slug))}">${escapeHtml(item.titulo)}</a></h2>
          <p>${escapeHtml(item.subtitulo)}</p>
          <a class="news-archive-card__cta" href="${escapeAttribute(articleUrl(item.slug))}">Leer nota <i aria-hidden="true">→</i></a>
        </div>
      </article>`;
    }).join("");
  }

  window.CDNewsRenderer = { renderArticle, renderBlocks, articleUrl };

  async function boot() {
    const featured = document.querySelector("[data-featured-news]");
    const archive = document.querySelector("[data-news-archive]");
    const article = document.querySelector("[data-news-article]");
    if (window.location.protocol === "file:" && (featured || archive || article)?.querySelector("article")) return;
    try {
      if (featured) renderFeatured(await featuredNews(), featured);
      if (archive) renderArchive(await archivedNews(), archive);
      if (article) {
        let item = await articleBySlug(currentSlug(article));
        if (item?.source_file && item.canonical_path && new URL(item.canonical_path, window.location.origin).pathname !== window.location.pathname) {
          window.location.replace(articleUrl(item.slug));
          return;
        }
        item = await resolveArticle(item);
        renderArticle(item, article);
      }
    } catch (_) {
      if (featured) { featured.hidden = true; featured.innerHTML = ""; }
      if (archive) archive.innerHTML = '<div class="empty-state">No se pudieron cargar las noticias.</div>';
      if (article) article.innerHTML = '<div class="empty-state">No se pudo cargar esta nota.</div>';
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.addEventListener("storage", (event) => {
    if (event.key === "cd:news_updated") boot();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) boot();
  });
  window.addEventListener("focus", boot);

  let headlineResizeTimer;
  window.addEventListener("resize", () => {
    window.clearTimeout(headlineResizeTimer);
    headlineResizeTimer = window.setTimeout(() => paintHeadlineLines(document.querySelector(".news-article__title")), 120);
  }, { passive: true });
})();
