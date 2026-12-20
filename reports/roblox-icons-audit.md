# Аудити иконкаҳои Roblox

## Хулоса

Аудит дар веткаи `feature/roblox-icons` иҷро шуд. Дар базаи санҷишӣ бозии `roblox`
17 маҳсулоти фаъол дорад: 10, 20, 30, 40, 50, 100, 200, 300, 400, 500, 600,
700, 800, 900, 1000, 2000 ва 5000 Robux. Нархҳо, SKU, номҳо, провайдери `aluu`
ва мантиқи фармоиш тағйир дода нашуданд.

Дар `/icons-source` файли тасдиқшудаи Roblox ё Robux ёфт нашуд. Аз ин сабаб манбаи
иҷозатдодашудаи беруна истифода нашуд. Иконкаҳои нави `/icons-fallback/roblox` —
расми аслии дохилии лоиҳа мебошанд: шакли танга, алмоси кабуд ва рақами номинал
бо графикаи одии худи лоиҳа. Аз сайтҳои рақиб, Google, wiki, fan-site ё marketplace
ягон файл гирифта нашудааст.

## Пеш аз ислоҳ

Ҳамаи 17 файл дар `frontend/public/assets/products/` ҷой доштанд ва аз ҷиҳати техникӣ
256×256 WebP бо шаффофият ва вазни 5.2–5.6 KB буданд. Файлҳо аз рӯи hash якхела
набуданд, аммо қолаби визуалӣ барои ҳамаи номиналҳо як буд: ҳамон як танга ва танҳо
матни хурди номинал. Аз ин сабаб дар экранҳои хурд фарқияти номиналҳо суст ва матн
хира менамуд. Пайвастшавӣ дар `product-images.json` буд, вале роҳи махсуси Roblox
дар `productArt` вуҷуд надошт.

| Маҳсулот | SKU | Иконкаи пешина | Андоза | Формат | Мушкилот |
|---|---|---|---:|---|---|
| 10 Robux | `rubolx|10 Robux` | `/assets/products/96293da6c04f47b3b1b4.webp` | 256×256, 5,254 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 20 Robux | `rubolx|20 Robux` | `/assets/products/01d2072d34913cdfd8c6.webp` | 256×256, 5,322 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 30 Robux | `rubolx|30 Robux` | `/assets/products/eb23a21d22b2871663e5.webp` | 256×256, 5,318 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 40 Robux | `rubolx|40 Robux` | `/assets/products/7bad746e1f2f877bf627.webp` | 256×256, 5,290 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 50 Robux | `rubolx|50 Robux` | `/assets/products/66938e01b8f80ff41169.webp` | 256×256, 5,322 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 100 Robux | `rubolx|100 Robux` | `/assets/products/0c57b9783f6db1f69095.webp` | 256×256, 5,346 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 200 Robux | `rubolx|200 Robux` | `/assets/products/bdabfb31139b67f5338d.webp` | 256×256, 5,408 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 300 Robux | `rubolx|300 Robux` | `/assets/products/c89813ab7f04c05bbd67.webp` | 256×256, 5,394 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 400 Robux | `rubolx|400 Robux` | `/assets/products/dd8f6e4c380ec2b37710.webp` | 256×256, 5,364 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 500 Robux | `rubolx|500 Robux` | `/assets/products/d00f215fe1300098ef61.webp` | 256×256, 5,410 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 600 Robux | `rubolx|600 Robux` | `/assets/products/87adfa45f04f87271ad6.webp` | 256×256, 5,404 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 700 Robux | `rubolx|700 Robux` | `/assets/products/6a862313ec0058b5a7a6.webp` | 256×256, 5,378 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 800 Robux | `rubolx|800 Robux` | `/assets/products/5a8a1ccbef5e42d15831.webp` | 256×256, 5,398 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 900 Robux | `rubolx|900 Robux` | `/assets/products/e4db71b57021858a6315.webp` | 256×256, 5,398 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 1000 Robux | `rubolx|1000 Robux` | `/assets/products/94102f99ab952b60688e.webp` | 256×256, 5,518 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 2000 Robux | `rubolx|2000 Robux` | `/assets/products/e1d850809bad3f1d5e8e.webp` | 256×256, 5,566 B | WebP, alpha | Қолаби яксон, рақам хурд |
| 5000 Robux | `rubolx|5000 Robux` | `/assets/products/719685cd695cd7424a56.webp` | 256×256, 5,556 B | WebP, alpha | Қолаби яксон, рақам хурд |

## Баъд аз ислоҳ

- Барои ҳамаи 17 ID-и маҳсулот mapping-и мустақим дар `productArt.ts` илова шуд.
- Файлҳои нав: `icons-fallback/roblox/roblox-robux-<amount>.png` ва ҳамон файлҳо
  дар `frontend/public/assets/roblox/`.
- Номиналҳо аз рӯи ID/SKU пайваст мешаванд, на аз рӯи ҷойи маҳсулот дар рӯйхат.
- Ҳар иконка 256×256 RGBA PNG, фон шаффоф ва вазнаш 2,009–2,670 B аст.
- Ҳамаи 17 файл локалӣ ва дар Git пайгирӣ мешаванд; `.gitignore` папкаҳои
  `icons-fallback` ва `frontend/public/assets`-ро маҳкам намекунад.
- `PackList` аллакай `object-fit: contain`, `loading="lazy"`, `decoding="async"`,
  `width/height` ва `alt` аз номи маҳсулот дорад; барои CLS ва дастрасӣ тағйири
  дигар лозим нашуд.

### Метрикаи тасдиқшудаи баъд аз ислоҳ

| Метрика | Натиҷа |
|---|---:|
| Маҳсулот бо иконкаи локалӣ | 17/17 = 100% |
| PNG ё WebP | 17/17 = 100% |
| Андозаи ягона 256×256 | 17/17 = 100% |
| Фони шаффоф | 17/17 = 100% |
| Вазн ≤ 30 KB | 17/17 = 100% |
| Дубликати byte-for-byte | 0/17; ҳамаи hash-ҳо фарқ мекунанд |
| Манбаи расмии беруна бо иҷозатномаи санҷидашуда | 0/17 |
| Манбаи дохилии fallback-и лоиҳа | 17/17 = 100% |

## Файлҳои тағйирёфта

- `frontend/scripts/generate_roblox_icons.py`
- `frontend/src/data/product-images.json`
- `frontend/src/utils/productArt.ts`
- `frontend/public/assets/roblox/*.png` (17 файл)
- `icons-fallback/roblox/*.png` (17 файл)
- `reports/roblox-icons-audit.md`

## Допущения ва маҳдудиятҳо

1. Дар `/icons-source` манбаи расмии Roblox набуд, бинобар ин истифодаи logo/арт-и
   соҳибони дигар манъ карда шуд ва танҳо fallback-art-и дохилӣ сохта шуд.
2. Дар базаи snapshot маҳсулоти Roblox ID-ҳои 193–209 ва SKU-ҳои дар ҷадвал будаанд;
   ҳеҷ маҳсулоти нав илова нашуд.
3. Санҷиши визуалии браузер дар ин қадам иҷро нашуд; санҷиши андоза, шаффофият,
   формат, hash ва вазни ҳамаи файлҳо иҷро шуд. Production deploy қасдан иҷро нашуд.

## Иконкаи асосии бозӣ — санҷиши иловагӣ

Барои иконкаи плитка, шапка ва баннер танҳо файли иҷозатдодашудаи Wikimedia Commons
истифода шуд:

- Саҳифа: https://commons.wikimedia.org/wiki/File:Roblox_Corporation_2025_logo.svg
- Файли аслӣ: https://upload.wikimedia.org/wikipedia/commons/7/70/Roblox_Corporation_2025_logo.svg
- Литсензия: `Public domain` аз рӯи threshold of originality; саҳифа ҳамзамон
  огоҳии `Trademarked` дорад.
- Ассети маҳаллӣ: `frontend/public/assets/roblox/roblox-logo-2025-256.png` ва
  `frontend/public/assets/roblox/roblox-logo-2025-512.png`.
- SVG-и манбаъ дар `icons-source/roblox/roblox-logo-2025.svg` нигоҳ дошта шудааст.

Ин манбаъ танҳо барои иконкаи асосии бозӣ аст. 17 иконкаи маҳсулоти Robux ҳанӯз
fallback-и аслии лоиҳа мебошанд, чун барои онҳо файли иҷозатдодашудаи Roblox
надорем. Дар snapshot-и база маҳсулоти `gift card` ва `Premium` пайдо нашуданд;
онҳо илова карда нашуданд.
