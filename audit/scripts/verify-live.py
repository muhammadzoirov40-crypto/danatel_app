"""Read-only post-deployment smoke check; real API responses, no fixture routes."""
import asyncio
import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
BASE = 'https://dcn709.dcn.tj'

async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--expected-index-sha', required=True, help='SHA-256 of the verified production build index.html')
    args = parser.parse_args()
    mapping = json.loads((ROOT / 'frontend/src/data/product-images.json').read_text(encoding='utf-8'))
    output = ROOT / 'audit/screenshots/live'
    output.mkdir(parents=True, exist_ok=True)
    report = {'checkedAt': datetime.now(timezone.utc).isoformat(), 'base': BASE, 'mode': 'real-site-read-only', 'pages': [], 'assets': []}
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel='chrome', headless=True)
        context = await browser.new_context(reduced_motion='reduce')
        await context.add_init_script("localStorage.setItem('danatel_lang','tj');")
        response = await context.request.get(BASE + '/?image-deploy-check=1')
        body = await response.body()
        report['index'] = {'status': response.status, 'sha256': hashlib.sha256(body).hexdigest(), 'cacheControl': response.headers.get('cache-control'), 'productionBuildMatches': hashlib.sha256(body).hexdigest() == args.expected_index_sha}
        paths = sorted(set(mapping.values()))
        for path in paths[::max(1,len(paths)//20)]:
            response = await context.request.get(BASE + path)
            data = await response.body()
            expected = (ROOT / 'frontend/public' / path.lstrip('/')).read_bytes()
            report['assets'].append({'path': path, 'status': response.status, 'contentType': response.headers.get('content-type'), 'cacheControl': response.headers.get('cache-control'), 'sha256Matches': data == expected})
        for width in (375, 1366):
            page = await context.new_page()
            await page.set_viewport_size({'width': width, 'height': 900})
            for slug in ('free-fire', 'pubg-mobile', 'blood-strike', 'mobile-legends'):
                errors = []
                def on_error(e): errors.append(str(e))
                page.on('pageerror', on_error)
                row = {'game': slug, 'width': width}
                try:
                    response = await page.goto(BASE + '/game/' + slug, wait_until='domcontentloaded', timeout=60000)
                    row['status'] = response.status
                    await page.locator('[data-product-id]').first.wait_for(timeout=45000)
                    await page.locator('[role="status"].fixed').wait_for(state='hidden', timeout=30000)
                    await page.locator('[data-product-id] img').evaluate_all("els => els.forEach(e => e.loading='eager')")
                    await page.wait_for_function("Array.from(document.querySelectorAll('[data-product-id] img')).every(e=>e.complete && e.naturalWidth>0)", timeout=45000, polling=100)
                    row['cards'] = await page.locator('[data-product-id]').evaluate_all("""els=>els.filter(e=>e.getClientRects().length).map(e=>{const i=e.querySelector('img'),r=e.getBoundingClientRect();return {id:e.dataset.productId,path:i?new URL(i.src).pathname:null,loaded:!!i&&i.complete&&i.naturalWidth===256&&i.naturalHeight===256,contain:!!i&&getComputedStyle(i).objectFit==='contain',withinViewport:r.left>=-1&&r.right<=innerWidth+1}})""")
                    row['horizontalOverflow'] = await page.evaluate('document.documentElement.scrollWidth > innerWidth + 1')
                    row['mappingMatches'] = all(mapping.get(slug+'/'+c['id']) == c['path'] for c in row['cards'])
                    row['passed'] = bool(row['cards']) and row['mappingMatches'] and not row['horizontalOverflow'] and all(c['loaded'] and c['contain'] and c['withinViewport'] for c in row['cards'])
                    await page.screenshot(path=str(output / f'{slug}-{width}.png'), full_page=True)
                except Exception as error:
                    row.update({'passed': False, 'error': str(error)})
                row['browserErrors'] = errors
                page.remove_listener('pageerror', on_error)
                report['pages'].append(row)
                print(json.dumps({k:v for k,v in row.items() if k!='cards'},ensure_ascii=True), flush=True)
            await page.close()
        await browser.close()
    report['passed'] = report['index']['status']==200 and report['index']['productionBuildMatches'] and all(a['status']==200 and a['sha256Matches'] and a['contentType'].startswith('image/webp') for a in report['assets']) and all(r['passed'] and not r['browserErrors'] for r in report['pages'])
    (ROOT / 'audit/deployment-live.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'passed':report['passed'],'pages':len(report['pages']),'assets':len(report['assets']),'index':report['index']}))
    if not report['passed']:
        raise SystemExit(1)

asyncio.run(main())
