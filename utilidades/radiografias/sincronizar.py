#!/usr/bin/env python3
"""Sincroniza los enlaces estáticos del catálogo y su mapa JS, sin red."""
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / 'assets/data/radiografias-publicas.json'
CATALOG = ROOT / 'repositorio/index.html'
SCRIPT = ROOT / 'assets/js/radiografias-publicas.js'
START = '<!-- RADIOGRAFIAS_PUBLICAS:INICIO -->'
END = '<!-- RADIOGRAFIAS_PUBLICAS:FIN -->'


def escape(value):
    return html.escape(str(value or ''), quote=True)


def main():
    rows = json.loads(MANIFEST.read_text(encoding='utf-8'))
    mapping = {}
    cards = []
    for row in rows:
        if row.get('is_private') is not False or row.get('publication_state') != 'public':
            raise ValueError('El manifiesto contiene una pieza no pública')
        href, pdf, original = row['html'], row.get('pdf'), row.get('original')
        if not href.startswith('/radiografias/') or not href.endswith('/') or '..' in href:
            raise ValueError('Ruta de radiografía inválida')
        if pdf and (not pdf.startswith(href) or not pdf.endswith('.pdf') or '..' in pdf):
            raise ValueError('Ruta de PDF inválida')
        if original and original != href + 'original.html':
            raise ValueError('Ruta de original inválida')
        if not (ROOT / href.lstrip('/') / 'index.html').is_file():
            raise ValueError('Falta HTML: ' + href)
        if pdf and not (ROOT / pdf.lstrip('/')).is_file():
            raise ValueError('Falta PDF: ' + pdf)
        if original and not (ROOT / original.lstrip('/')).is_file():
            raise ValueError('Falta original: ' + original)
        mapping[row['id']] = {'html': href, 'pdf': pdf, 'original': original}
        title = escape(row['titulo'])
        date = escape(row.get('fecha'))
        place = escape(row.get('territorio'))
        actions = f'<a href="{escape(href)}" target="_blank" rel="noopener noreferrer">Ver radiografía: {title}</a>'
        if pdf:
            actions += f'<a href="{escape(pdf)}" target="_blank" rel="noopener noreferrer">Descargar PDF: {title}</a>'
        cards.append(f'<article class="repo-list-item"><time datetime="{date}">{date}</time><span class="repo-list-copy"><strong>{title}</strong><small>{place} · Acceso público</small></span><div class="repo-list-actions">{actions}</div></article>')
    document = CATALOG.read_text(encoding='utf-8')
    if document.count(START) != 1 or document.count(END) != 1:
        raise ValueError('Marcadores del catálogo ausentes o duplicados')
    before, rest = document.split(START, 1)
    _, after = rest.split(END, 1)
    CATALOG.write_text(before + START + '\n' + '\n'.join(cards) + '\n            ' + END + after, encoding='utf-8')
    serialized = json.dumps(mapping, ensure_ascii=False, indent=2).replace('</', '<\\/')
    SCRIPT.write_text('// Generado localmente desde el manifiesto de publicaciones verificadas.\nwindow.CD_PUBLIC_REPORT_PAGES = Object.freeze(' + serialized + ');\n', encoding='utf-8')
    print(f'{len(rows)} publicaciones sincronizadas')


if __name__ == '__main__':
    main()
