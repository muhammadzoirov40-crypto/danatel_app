"""Measure every catalog record. Missing evidence always fails, never leaves the denominator."""
import argparse
import hashlib
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
METRICS = ['uniqueness', 'locality', 'format', 'transparency', 'dimensions', 'weight', 'responsive', 'license']

def percentage(passed, total):
    return (passed * 10000 // total) / 100 if total else None

def describe(url):
    if not url:
        return {'exists': False, 'reason': 'inline artwork; no audited raster file', 'path': None}
    relative = url.split('?')[0]
    if not relative.startswith('/') or relative.startswith('//'):
        return {'exists': False, 'reason': 'external image is not downloaded by this audit', 'path': url}
    file = ROOT / 'frontend/public' / relative.lstrip('/')
    if not file.is_file():
        return {'exists': False, 'reason': 'file not found', 'path': relative}
    try:
        with Image.open(file) as image:
            rgba = image.convert('RGBA')
            extrema = rgba.getchannel('A').getextrema()
            return {
                'exists': True, 'path': relative, 'bytes': file.stat().st_size,
                'width': image.width, 'height': image.height, 'format': image.format,
                'hasAlpha': 'A' in image.getbands(),
                'transparent': extrema[0] == 0 and extrema[1] > 0,
                'contentBounds': rgba.getchannel('A').getbbox(),
                'sha256': hashlib.sha256(file.read_bytes()).hexdigest(),
                'pixelSha256': hashlib.sha256(str(image.size).encode() + rgba.tobytes()).hexdigest(),
            }
    except Exception as error:
        return {'exists': False, 'path': relative, 'reason': type(error).__name__}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('phase', choices=['before', 'after'])
    args = parser.parse_args()
    rows = json.loads((ROOT / 'audit/resolved-before.json').read_text(encoding='utf-8'))
    mapping_file = ROOT / 'frontend/src/data/product-images.json'
    mapping = json.loads(mapping_file.read_text(encoding='utf-8')) if args.phase == 'after' else {}
    provenance_file = ROOT / 'audit/image-provenance.json'
    provenance = json.loads(provenance_file.read_text(encoding='utf-8')) if provenance_file.exists() else {}
    responsive_file = ROOT / f'audit/responsive-{args.phase}.json'
    responsive = json.loads(responsive_file.read_text(encoding='utf-8')) if responsive_file.exists() else {}
    cache = {}
    source_cache = {}
    for row in rows:
        key = f"{row['game']}/{row['productId']}"
        url = mapping.get(key, row['image']) if args.phase == 'after' else row['image']
        if url not in cache:
            cache[url] = describe(url)
        row['image'] = url
        row['file'] = cache[url]
        f = row['file']
        evidence = provenance.get(f.get('path'), {})
        source_key = evidence.get('source')
        if source_key and source_key not in source_cache:
            source = (ROOT / source_key).resolve()
            allowed = any(source.is_relative_to((ROOT / folder).resolve()) for folder in ['icons-source', 'icons-fallback'])
            source_cache[source_key] = allowed and source.is_file() and hashlib.sha256(source.read_bytes()).hexdigest() == evidence.get('sourceSha256')
        row['provenance'] = evidence or {'verified': False, 'reason': 'No confirmed permitted source for the rendered file.'}
        checks = responsive.get(key, {})
        row['responsiveEvidence'] = checks
        row['checks'] = {
            'locality': f['exists'] and f.get('path', '').startswith('/assets/'),
            'format': f['exists'] and f.get('format') in ['PNG', 'WEBP'],
            'transparency': f['exists'] and f.get('transparent', False),
            'dimensions': f['exists'] and (f.get('width'), f.get('height')) == (256, 256),
            'weight': f['exists'] and f.get('bytes', 30001) <= 30000,
            'license': bool(evidence.get('verified')) and source_cache.get(source_key, False) and evidence.get('outputSha256') == f.get('sha256'),
            'responsive': all(
                checks.get(str(w), {}).get('passed') is True
                and (ROOT / checks[str(w)].get('screenshot', '__missing__')).is_file()
                and (args.phase == 'before' or f.get('path') in checks[str(w)].get('imagePaths', []))
                for w in [375, 1366]
            ),
        }
    def summarize(items):
        counts = Counter(r['file'].get('pixelSha256') for r in items if r['file']['exists'])
        passed = {m: sum(bool(r['checks'].get(m)) for r in items) for m in METRICS}
        passed['uniqueness'] = sum(r['file']['exists'] and counts[r['file']['pixelSha256']] == 1 for r in items)
        return {m: {'passed': passed[m], 'total': len(items), 'percent': percentage(passed[m], len(items))} for m in METRICS}
    global_hashes = Counter(r['file'].get('pixelSha256') for r in rows if r['file']['exists'])
    for r in rows:
        r['checks']['uniqueness'] = r['file']['exists'] and global_hashes[r['file']['pixelSha256']] == 1
    games = {slug: summarize([r for r in rows if r['game'] == slug]) for slug in dict.fromkeys(r['game'] for r in rows)}
    result = {
        'phase': args.phase, 'measuredAt': datetime.now(timezone.utc).isoformat(),
        'methodology': {
            'denominator': 'Every catalog product, including hidden/inactive products; never only image files.',
            'uniqueness': 'Decoded RGBA pixel hash; each game independently and all products globally. Missing images fail.',
            'weight': '30 KB = 30000 bytes, not 30720.',
            'transparency': 'At least one fully transparent pixel and one nontransparent pixel; alpha channel alone does not pass.',
            'responsive': 'Both 375px and 1366px require per-product browser evidence and screenshots.',
            'license': 'Confirmed source with an exact output file hash. Folder name alone is insufficient.',
            'rounding': 'Percentages are truncated to two decimals, never rounded upward.',
        },
        'overall': summarize(rows),
        'allMetricsPassed': {
            'passed': sum(all(r['checks'].values()) for r in rows),
            'total': len(rows),
            'percent': percentage(sum(all(r['checks'].values()) for r in rows), len(rows)),
        },
        'games': games, 'products': rows,
    }
    (ROOT / f'audit/{args.phase}.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'phase': args.phase, 'games': len(games), 'products': len(rows), 'metrics': result['overall']}))

if __name__ == '__main__':
    main()
