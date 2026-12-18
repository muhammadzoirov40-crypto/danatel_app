"""Build local product artwork from allowed sources only; no network requests.

Simple, project-owned vector icons are native code assets, not publisher artwork.
The existing owner-supplied root FF pack is allowed but has no independent publisher
license document: its license metric deliberately remains unverified.
"""
import base64
import hashlib
import html
import io
import json
import re
import textwrap
from pathlib import Path
from PIL import Image, ImageFont
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
BLUE = '#2563eb'
DARK = '#153b78'
PALE = '#dbeafe'
# Original geometric paths for this project. No vendor/library icon paths.
SHAPES = {
 'diamond': '<path d="M52 83 85 42h86l33 41-76 77Z" fill="#60a5fa" stroke="#1d4ed8" stroke-width="5"/><path d="m85 42 21 41 22 77 24-77 19-41M52 83h152" fill="none" stroke="#eff6ff" stroke-width="4"/><path d="m106 83 22-41 24 41Z" fill="#bfdbfe"/>',
 'coins': '<path d="M62 91v39c0 30 132 30 132 0V91" fill="#60a5fa" stroke="#1d4ed8" stroke-width="5"/><ellipse cx="128" cy="91" rx="66" ry="25" fill="#dbeafe" stroke="#1d4ed8" stroke-width="5"/><path d="M63 110c22 24 108 24 130 0M63 129c22 24 108 24 130 0" fill="none" stroke="#1d4ed8" stroke-width="4"/><path d="m128 76 17 15-17 15-17-15Z" fill="#2563eb"/>',
 'cash': '<rect x="42" y="61" width="172" height="94" rx="14" fill="#dbeafe" stroke="#2563eb" stroke-width="6"/><rect x="56" y="75" width="144" height="66" rx="9" fill="none" stroke="#60a5fa" stroke-width="3"/><circle cx="128" cy="108" r="23" fill="#2563eb"/><path d="M69 108h15m88 0h15" stroke="#2563eb" stroke-width="6" stroke-linecap="round"/>',
 'ticket': '<path d="M49 54h158v34a20 20 0 0 0 0 40v34H49v-34a20 20 0 0 0 0-40Z" fill="#dbeafe" stroke="#2563eb" stroke-width="6"/><path d="M163 65v86" stroke="#60a5fa" stroke-width="4" stroke-dasharray="8 7"/><path d="m105 80 8 16 18 3-13 13 3 18-16-9-16 9 3-18-13-13 18-3Z" fill="#2563eb"/>',
 'box': '<path d="m54 74 74-33 74 33v66l-74 34-74-34Z" fill="#93c5fd" stroke="#1d4ed8" stroke-width="5"/><path d="m54 74 74 34 74-34M128 108v66M91 57l74 34v34" fill="none" stroke="#eff6ff" stroke-width="5"/>',
 'heart': '<path d="M128 163 61 100c-39-43 21-91 67-43 46-48 106 0 67 43Z" fill="#34d399" stroke="#047857" stroke-width="5"/><path d="M76 76c2-12 15-19 27-12" fill="none" stroke="#d1fae5" stroke-width="7" stroke-linecap="round"/>',
 'star': '<path d="m128 36 24 43 49 9-35 36 5 50-43-22-43 22 5-50-35-36 49-9Z" fill="#93c5fd" stroke="#1d4ed8" stroke-width="5"/><path d="m128 61 12 26 28 7-21 21 1 28-20-12" fill="#dbeafe"/>',
 'clock': '<circle cx="128" cy="106" r="62" fill="#dbeafe" stroke="#2563eb" stroke-width="6"/><path d="M128 64v42l29 18M79 106h7m84 0h7M128 148v7" fill="none" stroke="#2563eb" stroke-width="6" stroke-linecap="round"/>',
}

def category(row):
    kind = row['parsed']['type']
    if row['group'] == 'likes': return 'heart'
    if kind == 'cash': return 'cash'
    if kind in ('diamonds', 'gems', 'crystal', 'shards'): return 'diamond'
    if kind in ('days', 'day', 'time', 'months'): return 'clock'
    if kind in ('voucher','vouchers','pass','tickets','scratchers','coupons','card','lvl'): return 'ticket'
    if kind in ('shots','spin','star','stars','rewards','deal'): return 'star'
    if kind in ('uc','coins','gold','robux','tokens','points','lattice','bonds','токен','cp','credits','silver','vp','rp'): return 'coins'
    return 'box'

def svg_for(row):
    kind = category(row)
    name = row['parsed']['rest'] or row['name']
    # Preserve semantic quantity, duration and package tier; do not add artificial IDs.
    name = re.sub(r'\s+', ' ', name).strip()
    lines = textwrap.wrap(name, width=25, break_long_words=True, break_on_hyphens=False)
    size = 19
    if len(lines) > 3:
        lines = textwrap.wrap(name, width=32, break_long_words=True, break_on_hyphens=False)
        size = 15
    font = ImageFont.truetype('arialbd.ttf', size)
    if len(lines) > 4 or any(font.getlength(line) > 224 for line in lines):
        # Fit actual glyph widths, not a guessed character count (wide capitals differ).
        for size in (19, 17, 15, 13):
            font = ImageFont.truetype('arialbd.ttf', size)
            lines, line = [], ''
            for word in name.split():
                if line and font.getlength(line + ' ' + word) > 224:
                    lines.append(line)
                    line = ''
                for char in ((' ' if line else '') + word):
                    if line and font.getlength(line + char) > 224:
                        lines.append(line)
                        line = ''
                    line += char
            if line: lines.append(line)
            if len(lines) <= (3 if size >= 17 else 4): break
    def line_svg(i, line):
        # System fallback fonts for CJK have different widths than Arial's missing-glyph boxes.
        fitting = ''
        if any(ord(char) >= 0x3000 for char in line):
            width = min(224, sum(size if ord(char) >= 0x3000 else size * .55 for char in line))
            fitting = f' textLength="{width:.2f}" lengthAdjust="spacingAndGlyphs"'
        return f'<tspan x="128" dy="{size+2 if i else 0}"{fitting}>{html.escape(line)}</tspan>'
    label = ''.join(line_svg(i, line) for i,line in enumerate(lines[:4]))
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><title>{html.escape(name)}</title>{SHAPES[kind]}<text x="128" y="188" text-anchor="middle" font-family="Arial,sans-serif" font-size="{size}" font-weight="700" fill="{DARK}">{label}</text></svg>'

def normalized_source(file):
    with Image.open(file) as im:
        im = im.convert('RGBA')
        box = im.getchannel('A').getbbox()
        if box: im = im.crop(box)
        im.thumbnail((224,224), Image.Resampling.LANCZOS)
        canvas = Image.new('RGBA', (256,256))
        canvas.alpha_composite(im, ((256-im.width)//2, (256-im.height)//2))
        output = io.BytesIO()
        canvas.save(output, 'WEBP', quality=88, method=6)
        return output.getvalue()

def main():
    rows = json.loads((ROOT / 'audit/resolved-before.json').read_text(encoding='utf-8'))
    out = ROOT / 'frontend/public/assets/products'
    fallback = ROOT / 'icons-fallback/catalog'
    out.mkdir(parents=True, exist_ok=True)
    fallback.mkdir(parents=True, exist_ok=True)
    mapping, provenance, cache = {}, {}, {}
    provenance_path = ROOT / 'audit/image-provenance.json'
    previous = json.loads(provenance_path.read_text(encoding='utf-8')) if provenance_path.exists() else {}
    by_source = {v['sourceSha256']: (url, v) for url, v in previous.items()}
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        page = browser.new_page()
        for index, row in enumerate(rows):
            existing = (row['image'] or '').split('?')[0]
            candidate = ROOT / 'icons-source' / Path(existing).name
            owner_source = existing.startswith('/assets/ff/') and candidate.is_file()
            if owner_source:
                source = candidate
                source_bytes = source.read_bytes()
                cache_key = 'source:' + str(source)
            else:
                svg = svg_for(row)
                source_bytes = svg.encode('utf-8')
                digest = hashlib.sha256(source_bytes).hexdigest()[:20]
                source = fallback / (digest + '.svg')
                if not source.exists(): source.write_bytes(source_bytes)
                cache_key = digest
            if cache_key not in cache:
                reusable = by_source.get(hashlib.sha256(source_bytes).hexdigest())
                if reusable and (ROOT / 'frontend/public' / reusable[0].lstrip('/')).is_file():
                    data = (ROOT / 'frontend/public' / reusable[0].lstrip('/')).read_bytes()
                    assert hashlib.sha256(data).hexdigest() == reusable[1]['outputSha256']
                elif owner_source:
                    data = normalized_source(source)
                else:
                    encoded = base64.b64encode(source_bytes).decode()
                    result = page.evaluate("""async b64 => {
                      const img = new Image(); img.src = 'data:image/svg+xml;base64,' + b64;
                      await img.decode(); const canvas = document.createElement('canvas');
                      canvas.width = canvas.height = 256;
                      canvas.getContext('2d').drawImage(img, 0, 0);
                      return canvas.toDataURL('image/webp', .88).split(',')[1];
                    }""", encoded)
                    data = base64.b64decode(result)
                assert len(data) <= 30000, f'Asset exceeds 30KB: {source.name}'
                sha = hashlib.sha256(data).hexdigest()
                target = out / (sha[:20] + '.webp')
                target.write_bytes(data)
                url = '/assets/products/' + target.name
                provenance[url] = {
                    'source': source.relative_to(ROOT).as_posix(),
                    'sourceSha256': hashlib.sha256(source_bytes).hexdigest(),
                    'outputSha256': sha,
                    'kind': 'owner-supplied-file' if owner_source else 'original-project-vector',
                    'verified': not owner_source,
                    'reason': 'Owner allowed icons-source; no publisher/provider license document supplied.' if owner_source else 'Original geometric SVG authored in this project; editable source and generator retained.',
                    'publisherArtwork': False,
                }
                cache[cache_key] = url
            mapping[f"{row['game']}/{row['productId']}"] = cache[cache_key]
            if (index+1) % 500 == 0:
                print(json.dumps({'prepared': index+1, 'total': len(rows), 'percent': (index+1)*10000//len(rows)/100}), flush=True)
        browser.close()
    data_dir = ROOT / 'frontend/src/data'
    data_dir.mkdir(exist_ok=True)
    mapping_path = data_dir / 'product-images.json'
    if mapping_path.exists():
        previous_mapping = json.loads(mapping_path.read_text(encoding='utf-8'))
        changed = [key for key, value in mapping.items() if previous_mapping.get(key) != value]
        (ROOT / 'audit/image-fixes.json').write_text(json.dumps({'products': changed, 'games': sorted({k.split('/')[0] for k in changed})}, indent=2), encoding='utf-8')
    (data_dir / 'product-images.json').write_text(json.dumps(mapping, ensure_ascii=False, indent=2), encoding='utf-8')
    (ROOT / 'audit/image-provenance.json').write_text(json.dumps(provenance, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'mappedProducts': len(mapping), 'uniqueFiles': len(provenance), 'originalFiles': sum(p['verified'] for p in provenance.values())}))

if __name__ == '__main__':
    main()
