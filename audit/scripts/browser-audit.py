"""Render the real game page using frozen catalog batches; never submit an order.

Each batch contains one actual region/group/type so every product is visible through
the unchanged storefront filters. Hidden products are tested in this isolated browser
fixture, not enabled on the production server. Screenshots are retained per game/batch.
"""
import argparse
import asyncio
import json
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]

async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('phase', choices=['before', 'after'])
    parser.add_argument('--base', default='http://127.0.0.1:4173')
    parser.add_argument('--limit', type=int, default=0)
    parser.add_argument('--resume', action='store_true')
    parser.add_argument('--retry-games', default='')
    args = parser.parse_args()
    catalog = json.loads((ROOT / 'audit/catalog.json').read_text(encoding='utf-8'))
    rows = json.loads((ROOT / 'audit/resolved-before.json').read_text(encoding='utf-8'))
    resolved = {(r['game'], r['productId']): r for r in rows}
    if args.limit:
        catalog = catalog[:args.limit]
    out = ROOT / 'audit/screenshots' / args.phase
    out.mkdir(parents=True, exist_ok=True)
    result_file = ROOT / f'audit/responsive-{args.phase}.json'
    results = json.loads(result_file.read_text(encoding='utf-8')) if args.resume and result_file.exists() else {}
    failures = []
    semaphore = asyncio.Semaphore(4)
    finished = 0
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel='chrome', headless=True)
        available = asyncio.Queue()
        async def make_slot():
            context = await browser.new_context(viewport={'width': 375, 'height': 900}, reduced_motion='reduce')
            await context.add_init_script("localStorage.setItem('danatel_lang','tj');")
            state = {'payload': {}}
            async def api_route(route):
                path = urlparse(route.request.url).path
                if path.startswith('/api/games/'):
                    await route.fulfill(json=state['payload'])
                elif path == '/api/games':
                    await route.fulfill(json=[{k: v for k, v in g.items() if k not in ('products', 'public')} for g in catalog])
                else:
                    await route.fulfill(status=200, json={})
            await context.route('**/api/**', api_route)
            return (context, await context.new_page(), state)
        for _ in range(4):
            await available.put(await make_slot())

        async def game_audit(game, width):
            nonlocal finished
            checks = [results.get(f"{game['slug']}/{product['id']}", {}).get(str(width)) for product in game['products']]
            if args.resume and game['slug'] not in args.retry_games.split(',') and checks and all(c is not None and not any('Error' in i for i in c.get('issues', [])) for c in checks):
                finished += 1
                return
            async with semaphore:
                context, page, state = await available.get()
                await page.set_viewport_size({'width': width, 'height': 900})
                groups = defaultdict(list)
                for product in game['products']:
                    r = resolved[(game['slug'], product['id'])]
                    groups[(product.get('region') or '', r['group'], r['parsed']['type'])].append(product)
                batches = [(key, items[start:start+24]) for key, items in groups.items() for start in range(0, len(items), 24)]
                for index, ((region, group, kind), products) in enumerate(batches):
                    file = out / f"{game['slug']}-{width}-{index:03}.jpg"
                    payload = {**{k: v for k, v in game.items() if k not in ('public', 'products')}, **(game.get('public') or {}), 'products': products, 'regions': [region] if region else []}
                    state['payload'] = payload
                    try:
                        stage = 'navigation'
                        suffix = '?group=likes' if group == 'likes' else ''
                        url = '/game/' + game['slug'] + suffix
                        if page.url == 'about:blank':
                            await page.goto(args.base + url, wait_until='domcontentloaded')
                        else:
                            await page.evaluate("() => { history.pushState({}, '', '/login'); dispatchEvent(new PopStateEvent('popstate')); }")
                            await page.locator('[data-product-id]').first.wait_for(state='detached')
                            await page.evaluate("url => { history.pushState({}, '', url); dispatchEvent(new PopStateEvent('popstate')); }", url)
                        stage = 'cards'
                        await page.locator('[data-product-id]').first.wait_for(timeout=25000)
                        stage = 'loading-overlay'
                        await page.locator('[role="status"].fixed').wait_for(state='hidden', timeout=25000)
                        await page.locator('[data-product-id] img').evaluate_all("els => els.forEach(e => e.loading = 'eager')")
                        stage = 'images'
                        await page.wait_for_function("Array.from(document.querySelectorAll('[data-product-id] img')).every(e => e.complete)", timeout=45000, polling=100)
                        await page.screenshot(path=str(file), full_page=True, type='jpeg', quality=60, animations='disabled')
                        observed = await page.locator('[data-product-id]').evaluate_all("""(cards, phase) => cards.map(card => {
                          const box = card.getBoundingClientRect();
                          const issues = [];
                          if (!box.width || !box.height) issues.push('hidden-card');
                          if (document.querySelector('[role="status"].fixed')) issues.push('loading-overlay');
                          if (box.left < -1 || box.right > innerWidth + 1) issues.push('card-outside-viewport');
                          if (card.scrollWidth > card.clientWidth + 2) issues.push('card-overflow');
                          const name = card.querySelector('.pk-name');
                          const price = card.querySelector('.pk-price');
                          if (name && price) {
                            const range = document.createRange(); range.selectNodeContents(name);
                            if (range.getBoundingClientRect().right > price.getBoundingClientRect().left + 1) issues.push('name-overlaps-price');
                          }
                          const images = Array.from(card.querySelectorAll('img'));
                          if (phase === 'after' && !images.length) issues.push('missing-product-image');
                          for (const img of images) {
                            if (!img.complete || !img.naturalWidth) issues.push('image-failed');
                            const r = img.getBoundingClientRect();
                            if (r.width < 1 || r.height < 1) issues.push('image-hidden');
                            if (getComputedStyle(img).objectFit !== 'contain') issues.push('image-not-contained');
                          }
                          if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('page-overflow');
                          return {id: card.dataset.productId, issues, passed: issues.length === 0,
                            imagePaths: images.map(img => new URL(img.src).pathname)};
                        })""", args.phase)
                        by_id = {int(r['id']): r for r in observed}
                        for product in products:
                            key = f"{game['slug']}/{product['id']}"
                            check = by_id.get(product['id'], {'passed': False, 'issues': ['not-rendered']})
                            results.setdefault(key, {})[str(width)] = {**check, 'screenshot': file.relative_to(ROOT).as_posix(), 'scope': 'real game page; frozen catalog batch; isolated API fixture'}
                    except Exception as error:
                        details = await page.locator('[data-product-id] img').evaluate_all("imgs => imgs.map(i => ({path:new URL(i.src).pathname,complete:i.complete,width:i.naturalWidth,loading:i.loading,top:i.getBoundingClientRect().top}))") if stage == 'images' else []
                        failures.append({'game': game['slug'], 'width': width, 'batch': index, 'stage': stage, 'error': type(error).__name__, 'images': details})
                        for product in products:
                            results.setdefault(f"{game['slug']}/{product['id']}", {})[str(width)] = {'passed': False, 'issues': [stage + ':' + type(error).__name__]}
                await available.put((context, page, state))
                finished += 1
                if finished % 10 == 0:
                    print(json.dumps({'phase': args.phase, 'gamesWidthsFinished': finished, 'total': len(catalog)*2, 'percent': finished*10000//(len(catalog)*2)/100}), flush=True)
                (ROOT / f'audit/responsive-{args.phase}.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
        await asyncio.gather(*(game_audit(g, width) for g in catalog for width in [375, 1366]))
        await browser.close()
    (ROOT / f'audit/browser-errors-{args.phase}.json').write_text(json.dumps(failures, indent=2), encoding='utf-8')
    print(json.dumps({'phase': args.phase, 'products': len(results), 'bothWidthsPassed': sum(all(v.get(str(w), {}).get('passed') for w in [375,1366]) for v in results.values()), 'browserErrors': len(failures)}))

if __name__ == '__main__':
    asyncio.run(main())
