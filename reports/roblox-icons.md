# Ҳисоботи иконкаҳои Roblox

Ветка: `feature/roblox-icons`  
Ҳолат: ислоҳҳо дар веткаи `feature/roblox-icons` иҷро шуданд. Дар иҷрои ҷории ин вазифа
production deploy анҷом дода нашуд; тағйироти қаблии сервер ба ин аудит дохил карда
намешаванд.

## Ҷадвали маҳсулот

Иконкаҳои маҳсулоти Robux дар ҷадвали поёнӣ аз `/icons-fallback/roblox` ва нусхаи
истифодашаванда дар `frontend/public/assets/roblox` мебошанд; онҳо барои ҳар номинал
муваққатан нигоҳ дошта шудаанд. Барои иконкаи асосии худи бозӣ манбаи иҷозатдодашудаи
Wikimedia Commons истифода шуд (нигаред ба бахши поёнӣ). Ҳеҷ расми маҳсулот аз Google,
сайти рақиб, marketplace ё боти дигар гирифта нашудааст.

| Маҳсулот | Иконка | Манбаъ ва шарти истифода | Ҳолат |
|---|---|---|---|
| 10 Robux | `/assets/roblox/roblox-robux-10.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 20 Robux | `/assets/roblox/roblox-robux-20.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 30 Robux | `/assets/roblox/roblox-robux-30.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 40 Robux | `/assets/roblox/roblox-robux-40.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 50 Robux | `/assets/roblox/roblox-robux-50.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 100 Robux | `/assets/roblox/roblox-robux-100.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 200 Robux | `/assets/roblox/roblox-robux-200.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 300 Robux | `/assets/roblox/roblox-robux-300.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 400 Robux | `/assets/roblox/roblox-robux-400.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 500 Robux | `/assets/roblox/roblox-robux-500.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 600 Robux | `/assets/roblox/roblox-robux-600.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 700 Robux | `/assets/roblox/roblox-robux-700.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 800 Robux | `/assets/roblox/roblox-robux-800.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 900 Robux | `/assets/roblox/roblox-robux-900.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 1000 Robux | `/assets/roblox/roblox-robux-1000.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 2000 Robux | `/assets/roblox/roblox-robux-2000.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |
| 5000 Robux | `/assets/roblox/roblox-robux-5000.png` | fallback-и аслии лоиҳа, истифодаи дохилӣ | муваққатӣ |

## Санҷишҳо

- 17/17 файл: `256×256`, `RGBA`, фон шаффоф.
- 17/17 файл: PNG ва вазн аз 30 KB камтар (2,315–2,867 B).
- 17/17 файл: hash-ҳо гуногун; ҳар номинал рақами худ ва баландии стеки худро дорад.
- Иконкаи худи бозӣ маҳаллӣ шуд: `/assets/roblox/roblox-logo-2025-256.png` ва
  `/assets/roblox/roblox-logo-2025-512.png`.
- `productArt.ts` ID-ҳои 193–209-ро мустақим ба номинал пайваст мекунад; пайвастшавӣ
  аз тартиби рӯйхат вобаста нест.
- `PackList` аллакай `object-fit: contain`, `loading="lazy"`, `width/height` ва
  `alt` дорад. Мавзӯи зимистона ва CSS-и умумӣ тағйир дода нашуданд.
- Ҷустуҷӯи код нишон дод, ки барои маҳсулоти Roblox дигар URL-и тасвирии беруна
  илова нашудааст; ҳамаи роҳҳои нав `/assets/...` мебошанд.

## Сверкаи маълумот

Snapshot-и база барои 17 маҳсулот пеш аз тағйир хонда шуд. Номҳо, SKU, нархҳо,
`provider=aluu`, `amount`, `is_active` ва `sort_order` дар файлҳои база тағйир
дода нашуданд. Дархостҳо, пардохт, API ва дигар бозиҳо даст нарасиданд.

## Build ва тестҳо

- `npm run build` — бомуваффақият (TypeScript + Vite).
- `npm test` — 3 тест гузашт, 0 хато.
- `npm run check:no-emoji` — бомуваффақият.
- Production deploy — қасдан иҷро нашуд.

## Скриншотҳо

Дар муҳити иҷрошаванда браузери headless барои гирифтани viewport-и 320, 375 ва
1366 px дастрас набуд, бинобар ин скриншоти пурраи саҳифаи пеш/пас тавлид нашуд.
Файли PNG-и 5000 Robux бо `view_image` санҷида шуд; asset-ҳои навро build ба
бандл пайваст кард. Барои гирифтани се скриншоти viewport дар мошини таҳиягар
`npm run dev`-ро оғоз карда, `/game/roblox`-ро дар Chrome бо паҳноҳои дархостшуда
кушоед.

## Файлҳои тағйирёфта

- `frontend/src/utils/productArt.ts`
- `frontend/src/components/GameLogo.tsx`
- `frontend/src/components/PromoCarousel.tsx`
- `frontend/src/data/product-images.json`
- `frontend/scripts/generate_roblox_icons.py`
- `frontend/scripts/render_roblox_logo_2025.py`
- `frontend/public/assets/roblox/*.png`
- `frontend/public/assets/roblox/roblox-logo-2025.svg`
- `frontend/public/assets/roblox/roblox-logo-2025-256.png`
- `frontend/public/assets/roblox/roblox-logo-2025-512.png`
- `icons-fallback/roblox/*.png`
- `icons-source/roblox/roblox-logo-2025.svg`
- `reports/roblox-icons-audit.md`
- `reports/roblox-icons.md`

## Иконкаи асосии бозӣ (плитка, шапка ва баннер)

Пас аз санҷиши Wikimedia Commons дар 20 декабри 2026 манбаи мувофиқ ёфт шуд:

- Саҳифаи файл: https://commons.wikimedia.org/wiki/File:Roblox_Corporation_2025_logo.svg
- Манбаи аслӣ: https://upload.wikimedia.org/wikipedia/commons/7/70/Roblox_Corporation_2025_logo.svg
- Номи файл: `Roblox Corporation 2025 logo.svg`.
- Литсензия: **Public domain**; саҳифа мегӯяд, ки тасвир аз шаклҳои геометрӣ/матн
  иборат буда, ба threshold of originality намерасад ва дар public domain аст.
- Нишони иловагӣ: **Trademarked**; ҳуқуқи истифода бояд риоя шавад ва Donatshop
  набояд худро шарики Roblox нишон диҳад.
- PNG-и `Roblox Logo 2025.png` дар саҳифа танҳо `400×400` аст, бинобар ин истифода
  ё upscale нашуд. SVG-и аслӣ 512×512 номиналӣ ва 243 B мебошад.

SVG-и аслӣ дар `icons-source/roblox/roblox-logo-2025.svg` нигоҳ дошта шуд ва аз
геометрияи ҳамон SVG ду PNG-и маҳаллӣ рендер карда шуданд:

| Файл | Андоза | Вазн | Истифода |
|---|---:|---:|---|
| `roblox-logo-2025-256.png` | 256×256 | 2,792 B | плитка ва баннери хурд |
| `roblox-logo-2025-512.png` | 512×512 | 6,050 B | шапка ва баннери калон |

Ҳар ду файл мустақилона аз примитивҳои векторӣ рендер шудаанд; 512px аз 256px
upscale нашудааст. `GameLogo` бо `srcset` ва `sizes` пайваст шудааст, `PromoCarousel`
ҳам барои баннер ва ҳам барои иконкаи дохилии баннер ҳамин манбаи маҳаллиро истифода
мебарад. Рамка, радиус ва сояи умумии плиткаҳо тағйир дода нашуданд; қабати зимистона
ба болои иконка мемонад ва онро пӯшонида наметавонад.

Огоҳии ҳуқуқӣ дар footer илова шуд: `Roblox является товарным знаком Roblox
Corporation. Donatshop не связан с Roblox Corporation.`

## Файлҳои ҳанӯз норасида

Барои иваз кардани ҳолати «муваққатӣ» ба «иҷозатдодашуда» аз провайдер ё Roblox
Corporation маҷмӯаи расмии иконкаҳо ва шарти хаттии истифода дар мағоза лозим аст.
То гирифтани чунин маҷмӯа, fallback-и дохилии лоиҳа қасдан нигоҳ дошта мешавад.

Рӯйхати файлҳои лозим аз манбаи расмӣ:

- `roblox-robux-10` то `roblox-robux-5000` (17 вариант барои ҳамин каталоги мавҷуда);
- иконкаҳои `giftcard` ё `premium` ҳоло лозим нестанд, чун чунин маҳсулот дар
  каталоги Roblox-и база вуҷуд надорад ва маҳсулоти зиёдатӣ илова карда нашуд.
