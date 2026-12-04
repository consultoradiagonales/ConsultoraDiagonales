#!/usr/bin/env python3
"""Genera páginas públicas desde una captura local verificada, sin red.

Uso: python utilidades/radiografias/generar.py RUTA_AL_CATALOGO_JSON
Junto al catálogo deben existir <uuid>.html y/o <uuid>.pdf según sus URLs.
Requiere beautifulsoup4 y pypdf. Nunca usa credenciales ni consulta Supabase.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import shutil
import sys
import unicodedata
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from bs4 import BeautifulSoup, NavigableString, Tag
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[2]
DOMAIN = "https://consultoradiagonales.com.ar"
MANIFEST = ROOT / "assets/data/radiografias-publicas.json"
CONFIDENTIAL = re.compile(r"\bconfidencial(?:es|idad)?\b|\b(?:documento|informe|informaci[oó]n|uso)\s*:?\s+(?:estrictamente\s+)?(?:reservad[oa]s?|intern[oa]s?|restringid[oa]s?|clasificad[oa]s?)\b|\bversi[oó]n\s*:\s*borrador\s+para\s+correcci[oó]n\b", re.I)
EXCLUDED_IDS = {
    "07cade09-406c-4a10-8d25-5084c92e1735",  # fuente reservada
    "834c68b2-b312-42e1-91eb-8d3a76fba4c5",  # fuente reservada
    "fa7ff5ca-959f-4330-a94b-3836eb6303da",  # fuente reservada
    "3f0121f8-b0db-4371-b833-cffe76058521",  # PDF confidencial
    "4609048b-a8f5-40cb-8f77-cf51e6096bc9",  # PDF reservado
    "739b5882-a7a0-4a2c-aa0c-97d14f26f9dc",  # PDF reservado
    "76524ab5-975a-4f57-9341-4d7d65ecfdb4",  # PDF confidencial
    "dda4317f-39e2-49e4-a4ca-69bf5ed01363",  # PDF confidencial
    "cf1aabf5-8b5b-4189-b9bd-3d8b4b3fab0a",  # uso reservado para destinatario específico
    "aac97a51-c4bf-4834-96dc-39ac7fd4403b",  # uso interno
    "0bc2cba2-8195-4869-a75a-744b2ad0509c",  # versión marcada como borrador para corrección
}
INLINE_BLOCKS = {"p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "table", "div", "section", "article", "blockquote", "pre"}


def compact(value: str) -> str:
    return re.sub(r"\s+", " ", value or "").strip()


def slugify(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", value).strip("-")[:75].rstrip("-") or "radiografia"


def esc(value: object) -> str:
    return html.escape(str(value or ""), quote=True)


def pdf_text(path: Path) -> str:
    reader = PdfReader(str(path))
    if reader.is_encrypted:
        raise ValueError("PDF cifrado")
    return "\n\n".join(page.extract_text() or "" for page in reader.pages)


def html_source(path: Path) -> tuple[BeautifulSoup, str]:
    soup = BeautifulSoup(path.read_bytes(), "html.parser")
    for tag in soup.select("script, style, noscript, svg, canvas, iframe, nav, footer, button, form, template"):
        tag.decompose()
    body = soup.body or soup
    return soup, compact(body.get_text(" ", strip=True))


def inline_markup(node: Tag | NavigableString) -> str:
    if isinstance(node, NavigableString):
        return esc(str(node))
    if not isinstance(node, Tag):
        return ""
    children = "".join(inline_markup(child) for child in node.children)
    if node.name == "br":
        return " ".join([children, " "])
    if node.name == "a":
        href = str(node.get("href") or "").strip()
        try:
            parsed = urlsplit(href)
            sensitive = {"token", "access_token", "signature", "sig", "apikey", "api_key"}
            if parsed.scheme.lower() == "https" and parsed.hostname and not parsed.username and not parsed.password and not (sensitive & {key.lower() for key in parse_qs(parsed.query)}):
                return f'<a href="{esc(href)}" rel="noopener noreferrer">{children}</a>'
        except ValueError:
            pass
        return children
    if node.name in {"strong", "b"}:
        return f"<strong>{children}</strong>"
    if node.name in {"em", "i"}:
        return f"<em>{children}</em>"
    return children


def table_markup(table: Tag) -> str:
    rows = []
    for row in table.find_all("tr"):
        cells = []
        for cell in row.find_all(["td", "th"], recursive=False):
            value = compact(cell.get_text(" ", strip=True))
            if value:
                name = "th" if cell.name == "th" else "td"
                cells.append(f"<{name}>{inline_markup(cell)}</{name}>")
        if cells:
            rows.append("<tr>" + "".join(cells) + "</tr>")
    if not rows:
        return ""
    caption = table.find("caption")
    title = f"<caption>{esc(compact(caption.get_text(' ', strip=True)))}</caption>" if caption else ""
    return '<div class="report-table"><table>' + title + "".join(rows) + "</table></div>"


def html_blocks(soup: BeautifulSoup, title: str) -> tuple[list[str], list[str]]:
    body = soup.body or soup
    for tag in body.select("header, [role=navigation]"):
        tag.decompose()
    blocks: list[str] = []
    texts: list[str] = []
    for tag in body.find_all(["h1", "h2", "h3", "h4", "h5", "h6", "p", "ul", "ol", "table", "blockquote", "pre", "div"]):
        if tag.find_parent(["table", "ul", "ol", "li", "p", "blockquote", "pre"]):
            continue
        if tag.name == "div" and tag.find(INLINE_BLOCKS):
            continue
        value = compact(tag.get_text(" ", strip=True))
        if len(value) < 3 or value.casefold() in {"ordenar", "índice", "indice", "en esta nota", "índice de la nota", "abrir menú", "cerrar menú"} or (tag.name == "h1" and value.casefold() == compact(title).casefold()):
            continue
        if tag.name == "table":
            markup = table_markup(tag)
            if not markup:
                continue
        elif tag.name in {"ul", "ol"}:
            items = [item for item in tag.find_all("li", recursive=False) if compact(item.get_text(" ", strip=True))]
            if not items:
                continue
            markup = f"<{tag.name}>" + "".join(f"<li>{inline_markup(item)}</li>" for item in items) + f"</{tag.name}>"
        elif tag.name.startswith("h") and len(tag.name) == 2:
            level = "h2" if tag.name in {"h1", "h2"} else "h3"
            markup = f"<{level}>{inline_markup(tag)}</{level}>"
        else:
            markup = f"<p>{inline_markup(tag)}</p>"
        blocks.append(markup)
        texts.append(value)
    return blocks, texts


def pdf_blocks(text: str) -> tuple[list[str], list[str]]:
    initial = [compact(part) for part in re.split(r"\n\s*\n|\f", text)]
    paragraphs = []
    for part in initial:
        if len(part) < 8:
            continue
        sentences = re.split(r"(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡])", part)
        current = ""
        for sentence in sentences:
            if current and len(current) + len(sentence) > 500:
                paragraphs.append(current)
                current = sentence
            else:
                current = f"{current} {sentence}".strip()
        if current:
            paragraphs.append(current)
    return [f"<p>{esc(part)}</p>" for part in paragraphs], paragraphs


def description(title: str, texts: list[str]) -> str:
    text = next((part for part in texts if len(part) >= 90), f"{title}. Análisis de Consultora Diagonales.")
    if len(text) > 155:
        text = text[:152].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"
    return text


def render(record: dict, slug: str, blocks: list[str], texts: list[str], pdf: bool) -> str:
    title = record["titulo"]
    canonical = f"{DOMAIN}/radiografias/{slug}/"
    desc = description(title, texts)
    date = compact(record.get("fecha", ""))
    place = compact(record.get("localidad") or record.get("provincia") or "")
    metadata = " · ".join(filter(None, [place, date]))
    actions = []
    if pdf:
        actions.append(f'<a href="/radiografias/{esc(slug)}/informe.pdf">Descargar PDF: {esc(title)}</a>')
    if record.get("html_url"):
        actions.append(f'<a href="/radiografias/ver.html?report={esc(record["id"])}" target="_blank" rel="noopener noreferrer">Abrir gráficos originales en otra pestaña</a>')
    return f'''<!doctype html>
<html lang="es-AR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{esc(title)} | Consultora Diagonales</title>
  <meta name="description" content="{esc(desc)}">
  <link rel="canonical" href="{esc(canonical)}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="{esc(title)} | Consultora Diagonales">
  <meta property="og:description" content="{esc(desc)}">
  <meta property="og:url" content="{esc(canonical)}">
  <meta property="og:image" content="{DOMAIN}/assets/img/logo-completo.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/assets/img/logo-32.png">
  <link rel="stylesheet" href="/assets/css/radiografias-publicas.css?v=20261204">
</head>
<body>
  <header class="site-bar"><div class="site-bar__inner"><a href="/" aria-label="Consultora Diagonales: inicio"><img src="/assets/img/logo-completo.png" alt="Consultora Diagonales"></a><a href="/repositorio/">Volver al repositorio</a></div></header>
  <main>
    <div class="report-hero"><div class="report-hero__inner"><p class="eyebrow">Radiografías · Consultora Diagonales</p><h1>{esc(title)}</h1><p class="report-meta">{esc(metadata)}</p><div class="report-actions">{''.join(actions)}</div></div></div>
    <article class="report-body">{''.join(blocks)}</article>
  </main>
  <footer class="report-footer">Consultora Diagonales · Inteligencia territorial para decidir con evidencia. <a href="/repositorio/">Explorar todas las radiografías</a>.</footer>
</body>
</html>
'''


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalogo", type=Path)
    args = parser.parse_args()
    source_dir = args.catalogo.resolve().parent
    records = json.loads(args.catalogo.read_text(encoding="utf-8-sig"))
    if not isinstance(records, list):
        raise ValueError("El catálogo debe ser un arreglo JSON")
    if MANIFEST.exists():
        raise ValueError("Ya existe un manifiesto: revisar manualmente las publicaciones anteriores antes de regenerar")
    published, skipped = [], []
    for row in records:
        rid = str(row.get("id") or "")
        try:
            uuid.UUID(rid)
            if row.get("is_private") is not False or row.get("publication_state") != "public":
                raise ValueError("privacidad o estado no públicos")
            if rid in EXCLUDED_IDS:
                raise ValueError("fuente marcada como confidencial")
            if not compact(row.get("titulo") or ""):
                raise ValueError("sin título")
            html_path = source_dir / f"{rid}.html"
            pdf_path = source_dir / f"{rid}.pdf"
            if row.get("html_url") and not html_path.is_file():
                raise ValueError("falta HTML de origen")
            if row.get("pdf_url") and not pdf_path.is_file():
                raise ValueError("falta PDF de origen")
            soup, source_text = html_source(html_path) if row.get("html_url") else (None, "")
            text_pdf = pdf_text(pdf_path) if row.get("pdf_url") else ""
            if row.get("pdf_url") and len(compact(text_pdf)) < 150:
                raise ValueError("PDF sin texto verificable")
            if CONFIDENTIAL.search(source_text) or CONFIDENTIAL.search(text_pdf):
                raise ValueError("la fuente contiene una marca de confidencialidad")
            blocks, texts = html_blocks(soup, row["titulo"]) if soup else pdf_blocks(text_pdf)
            if sum(map(len, texts)) < 300:
                raise ValueError("contenido textual insuficiente")
            slug = f'{slugify(row["titulo"])}-{rid[:8]}'
            if not re.fullmatch(r"[a-z0-9-]+", slug):
                raise ValueError("slug inválido")
            out_dir = ROOT / "radiografias" / slug
            page = out_dir / "index.html"
            pdf_out = out_dir / "informe.pdf"
            if page.exists() or pdf_out.exists():
                raise ValueError("el destino ya existe; no se sobrescribe")
            out_dir.mkdir(parents=True, exist_ok=True)
            page.write_text(render(row, slug, blocks, texts, bool(row.get("pdf_url"))), encoding="utf-8")
            if row.get("pdf_url"):
                shutil.copyfile(pdf_path, pdf_out)
            published.append({"id": rid, "titulo": row["titulo"], "fecha": row.get("fecha"), "territorio": row.get("localidad") or row.get("provincia") or "", "is_private": False, "publication_state": "public", "html": f"/radiografias/{slug}/", "pdf": f"/radiografias/{slug}/informe.pdf" if row.get("pdf_url") else None})
        except Exception as error:
            skipped.append({"id": rid, "titulo": row.get("titulo"), "motivo": str(error)})
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text(json.dumps(published, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    sitemap = ROOT / "sitemap.xml"
    ns = "http://www.sitemaps.org/schemas/sitemap/0.9"
    ET.register_namespace("", ns)
    tree = ET.parse(sitemap)
    urlset = tree.getroot()
    existing = {node.text for node in urlset.findall(f"{{{ns}}}url/{{{ns}}}loc")}
    for record in published:
        location = DOMAIN + record["html"]
        if location not in existing:
            url = ET.SubElement(urlset, f"{{{ns}}}url")
            ET.SubElement(url, f"{{{ns}}}loc").text = location
    ET.indent(tree, space="  ")
    tree.write(sitemap, encoding="utf-8", xml_declaration=True)
    print(json.dumps({"publicadas": len(published), "omitidas": skipped}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
