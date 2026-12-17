"""Produce the exact per-game table and explicit per-product exceptions."""
import csv
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NAMES = {
 'uniqueness': 'Беназирӣ', 'locality': 'Маҳаллӣ дар assets/', 'format': 'PNG/WebP',
 'transparency': 'Фони шаффоф', 'dimensions': '256×256', 'weight': 'То 30 KB',
 'responsive': 'Мутобиқати 375px ва 1366px', 'license': 'Манбаи тасдиқшуда',
}
REASONS = {
 'uniqueness': 'Тасвир бо маҳсулоти дигар якхела аст; барои фарқи сунъӣ ID ё ранги тасодуфӣ илова нашудааст.',
 'license': 'Файл аз icons-source иҷозат дода шудааст, аммо ҳуҷҷати манбаи ношир/провайдер пешниҳод нашудааст.',
 'responsive': 'Санҷиши ҳар ду паҳно нагузашт ё далели намоиши пурра дастрас нест.',
 'locality': 'Расми маҳаллии дохили assets/ тасдиқ нашуд.',
 'format': 'PNG/WebP тасдиқ нашуд.', 'transparency': 'Фони шаффоф тасдиқ нашуд.',
 'dimensions': 'Андоза 256×256 нест.', 'weight': 'Вазн аз 30000 байт зиёд аст.',
}

def main():
    before = json.loads((ROOT / 'audit/before.json').read_text(encoding='utf-8'))
    after = json.loads((ROOT / 'audit/after.json').read_text(encoding='utf-8'))
    table = []
    for game in ['Ҳамаи бозиҳо', *after['games']]:
        old = before['overall'] if game == 'Ҳамаи бозиҳо' else before['games'][game]
        new = after['overall'] if game == 'Ҳамаи бозиҳо' else after['games'][game]
        for key, name in NAMES.items():
            table.append([game, name, old[key]['percent'], new[key]['percent'], old[key]['passed'], new[key]['passed'], new[key]['total']])
    with (ROOT / 'audit/metrics.csv').open('w', newline='', encoding='utf-8-sig') as f:
        writer = csv.writer(f)
        writer.writerow(['Бозӣ', 'Меъёр', 'Пеш %', 'Пас %', 'Пеш гузашт', 'Пас гузашт', 'Ҳамагӣ'])
        writer.writerows(table)
    game_counts = Counter((p['game'], p['file'].get('pixelSha256')) for p in after['products'])
    exceptions = []
    for product in after['products']:
        failed = [m for m, ok in product['checks'].items() if not ok]
        if not failed: continue
        reasons = [REASONS[m] for m in failed]
        if 'responsive' in failed and any('not-rendered' in e.get('issues', []) for e in product['responsiveEvidence'].values()):
            reasons[failed.index('responsive')] = 'Корт аз тарафи филтрҳои мавҷудаи интерфейс намоиш дода нашуд. Барои баланд кардани фоиз мантиқи филтр ва маълумоти маҳсулот тағйир дода нашудааст.'
        exceptions.append({
            'game': product['game'], 'productId': product['productId'], 'name': product['name'],
            'region': product['region'], 'image': product['image'],
            'failed': failed, 'reasons': reasons,
            'duplicateWithinGame': game_counts[(product['game'], product['file'].get('pixelSha256'))] > 1,
            'responsiveEvidence': product['responsiveEvidence'],
        })
    (ROOT / 'audit/exceptions.json').write_text(json.dumps(exceptions, ensure_ascii=False, indent=2), encoding='utf-8')
    with (ROOT / 'audit/exceptions.csv').open('w', newline='', encoding='utf-8-sig') as f:
        writer = csv.writer(f)
        writer.writerow(['Бозӣ', 'ID', 'Маҳсулот', 'Минтақа', 'Меъёрҳои нагузашта', 'Сабаб'])
        for p in exceptions:
            writer.writerow([p['game'], p['productId'], p['name'], p['region'], ', '.join(NAMES[m] for m in p['failed']), ' '.join(p['reasons'])])
    lines = [
        '# Аудити расмҳои маҳсулоти Donatshop', '',
        f"Феҳрист: **{len(after['games'])} бозӣ, {len(after['products'])} маҳсулот**. Махраҷи ҳамаи фоизҳо маҳсулот аст, на шумораи файлҳо.", '',
        f"Ҳамаи ҳашт меъёрро ҳамзамон **{after['allMetricsPassed']['passed']} маҳсулот ({after['allMetricsPassed']['percent']:.2f}%)** гузаштанд. Ин нишондиҳанда миёнаи арифметикӣ нест.", '',
        'Нархҳо, SKU, номҳои маҳсулот, API ва мантиқи фармоиш тағйир дода нашуданд. Маҳсулот илова ё фаъол карда нашуд.', '',
        '## Тарзи санҷиш', '',
        '- Манбаи феҳрист: API-и хондани ҳамаи бозиҳо ва маҳсулоти панели идора, бо маълумоти API-и оммавӣ пурра карда шудааст.',
        '- Пеш/пас аз ҳамон нусхаи феҳрист ҳисоб шудаанд. Маҳсулоти пинҳон низ аз махраҷ хориҷ нашудааст.',
        '- Беназирӣ: SHA-256-и пикселҳои RGBA, на ном ё URL-и файл. Дар сатри бозӣ муқоиса дар дохили ҳамон бозӣ; дар сатри умумӣ байни ҳамаи маҳсулот.',
        '- Вазн: ҳадди 30000 байт. Шаффофият: пикселҳои воқеии шаффоф, на танҳо мавҷуд будани alpha.',
        '- Фоизҳо то ду рақам ба поён бурида шудаанд; шумораи дақиқ дар CSV ва JSON ҳаст.',
        '- Chrome: саҳифаи воқеии GameDetail ва OrderForm, 375px ва 1366px. Маълумот дар браузер аз феҳристи собит, бо гурӯҳҳои то 24 маҳсулоти як минтақа/категория дода мешавад. Ин санҷиши маҳаллӣ аст, на санҷиши ҳамаи маҳсулоти сайти нашршуда.',
        '- Барои маҳсулоти пинҳон танҳо санҷиши ҷудошудаи намоиш иҷро шуд. Дар сервер ҳеҷ чиз фаъол нашуд.',
        '- Санҷиши экран: бор шудани расм, contain, берун нарафтани корт ва матн, барнахӯрдани ном ба нарх, набудани пардаи боргирӣ. Screenshot барои ҳар гурӯҳ нигоҳ дошта шудааст.',
        '- Иконкаҳои аслии SVG дар icons-fallback нигоҳ дошта шудаанд. Онҳо расми расмии бозӣ нестанд. Файлҳои бе ҳуҷҷати манбаъ дар меъёри иҷозатнома нагузаштаанд.', '',
        '## Ҷадвали ҳамаи бозиҳо', '',
        '| Бозӣ | Меъёр | Пеш % | Пас % |', '|---|---|---:|---:|',
    ]
    lines += [f'| {g} | {m} | {old:.2f} | {new:.2f} |' for g,m,old,new,*_ in table]
    lines += ['', '## Маҳсулоти боқимонда', '',
        f'**{len(exceptions)} маҳсулот** ҳадди ақал як меъёри нагузашта дорад. Номи ҳар маҳсулот, ID, минтақа ва сабаб дар [exceptions.csv](exceptions.csv) ва [exceptions.json](exceptions.json) оварда шудааст.', '',
        '## Файлҳои далел', '',
        '- [Пеш аз тағйир](before.json) · [Пас аз тағйир](after.json)',
        '- [Ҷадвали CSV](metrics.csv) · [Манбаъҳо ва hash](image-provenance.json)',
        '- [Далелҳои экран — пеш](responsive-before.json) · [Далелҳои экран — пас](responsive-after.json)',
        '- Screenshot-ҳо дар `audit/screenshots/before/` ва `audit/screenshots/after/` маҳаллӣ нигоҳ дошта шудаанд; ба Git дохил намешаванд.', '',
        'Build-и frontend иҷро шуд. Нашр дар сервер қисми ин ҳисоботи маҳаллӣ нест.', '',
    ]
    (ROOT / 'audit/REPORT.md').write_text('\n'.join(lines), encoding='utf-8')
    print(json.dumps({'games': len(after['games']), 'products': len(after['products']), 'exceptions': len(exceptions), 'metrics': after['overall']}))

if __name__ == '__main__':
    main()
