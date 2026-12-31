# Free Fire B2B — санҷиши интерфейс

## Натиҷа

Ба каталоги муштарӣ саҳифаи ҷудогонаи `/game/free-fire-b2b` илова карда шуд. Манбаи
маълумоти он танҳо маҳсулоти `provider=toplane` аст. Саҳифаи `/game/free-fire`
ва маҳсулоти Firelot дастнорас монданд.

Дар саҳифаи B2B:

- сарлавҳа `Toplane B2B` аст;
- иконка ва заминаи бозӣ ҳамон Free Fire-и маҳаллӣ мебошанд;
- шумораи гурӯҳи алмосҳо ҳамчун `6 Маҳсулот` нишон дода мешавад;
- табҳо `Алмосҳо 6` ва `Дигар 2` мебошанд;
- гурӯҳи «Алмосҳо» шаш маҳсулоти воқеии Toplane-ро мегирад, гурӯҳи «Дигар» ду
  ваучери воқеиро мегирад.

## Инвентаризатсияи бозиҳо

Рӯйхати `/api/games?lang=tj` ҳангоми санҷиш 18 сабт баргардонд. Иконкаи ҳар бозӣ
аз майдони `thumb` (файли маҳаллии `/thumbs/*-144.webp`) гирифта мешавад:

| slug | ном |
|---|---|
| `free-fire` | Free Fire |
| `free-fire-b2b` | Free Fire (вуруди нави B2B) |
| `telegram` | Telegram |
| `arena-breakout` | Arena Breakout |
| `roblox` | Roblox |
| `pubg-mobile` | PUBG Mobile |
| `blood-strike` | Blood Strike |
| `arena-breakout-infinite` | Arena Breakout: Infinite |
| `honor-of-kings` | Honor of Kings |
| `marvel-rivals` | Marvel Rivals |
| `mobile-legends` | Mobile Legends: Bang Bang (CIS) |
| `delta-force` | Delta Force |
| `8-ball-pool` | 8 Ball Pool |
| `super-sus` | Super Sus |
| `identity-v` | Identity V |
| `bigo-live` | Bigo Live |
| `codm` | Call of Duty Mobile |
| `ea-fc-mobile` | EA FC Mobile |

Дар интихоби бозӣ ду вуруди Free Fire бо номи бозӣ ва иконкаи яксон, вале бо
нишонаи ҷудокунандаи `Firelot` ва `B2B` нишон дода мешаванд. Ин нишонаҳо танҳо
барои фарқ кардани ду манбаъ ҳастанд; номҳои база ва slug-ҳои дигар бетағйир
монданд.

## Маълумоти воқеии B2B

Санҷиши `GET /api/games/free-fire-b2b?lang=tj` чунин 8 маҳсулоти фаъолро
баргардонд. Нархҳо аз API хонда шудаанд, на аз код сохта.

| id | ном | amount | нарх |
|---:|---|---:|---:|
| 6650 | 100 алмос | 100 | 7,16 сомонӣ |
| 6651 | 310 алмос | 310 | 21,76 сомонӣ |
| 6652 | 520 алмос | 520 | 35,42 сомонӣ |
| 6653 | 1060 алмос | 1060 | 71,03 сомонӣ |
| 6654 | 2180 алмос | 2180 | 142,05 сомонӣ |
| 6655 | 5600 алмос | 5600 | 359,75 сомонӣ |
| 6656 | Ваучер на Неделю | 0 | 14,22 сомонӣ |
| 6657 | Ваучер на Месяц | 0 | 51,15 сомонӣ |

Се номинали дар супориш/скриншот намоён — 100, 310 ва 520 алмос — бо ҳамин
нархҳои API нишон дода мешаванд. Номиналҳои боқимонда ва ду ваучер бе ихтирои
ном, нарх ё иконка аз ҷавоби B2B гирифта мешаванд.

## Файлҳои тағйирёфта

- `frontend/src/components/OrderForm.tsx` — гурӯҳбандии махсуси B2B ба алмосҳо
  ва дигар маҳсулот, табҳо ва шумораи гурӯҳи алмосҳо.
- `frontend/src/components/GameCard.tsx` — нишон додани `Firelot`/`B2B` танҳо
  барои ду вуруди Free Fire дар интихоби бозӣ.
- `frontend/src/pages/GameDetail.tsx` — сарлавҳаи `Toplane B2B` барои slug-и B2B.
- `frontend/src/utils/productArt.ts` — истифодаи ҳамон харитаи иконкаҳои маҳаллии
  Free Fire барои `free-fire-b2b`.

## Ҷуфткунии дақиқи номинал ва иконка

Иконкаҳои B2B дигар аз иконкаҳои Firelot қарз гирифта намешаванд:

| каталог | номинал/маҳсулот | файли иконка |
|---|---|---|
| Firelot | 110 алмос | `frontend/public/assets/ff/diamond-110.webp` |
| Firelot | 341 алмос | `frontend/public/assets/ff/diamond-341.webp` |
| Firelot | 572 алмос | `frontend/public/assets/ff/diamond-572.webp` |
| Firelot | 1 166 алмос | `frontend/public/assets/ff/diamond-1166.webp` |
| Firelot | 2 398 алмос | `frontend/public/assets/ff/diamond-2398.webp` |
| Firelot | 6 160 алмос | `frontend/public/assets/ff/diamond-6160.webp` |
| B2B | 100 алмос | `frontend/public/images/ff/dia-100.webp` |
| B2B | 310 алмос | `frontend/public/images/ff/dia-310.webp` |
| B2B | 520 алмос | `frontend/public/images/ff/dia-520.webp` |
| B2B | 1 060 алмос | `frontend/public/images/ff/dia-1060.webp` |
| B2B | 2 180 алмос | `frontend/public/images/ff/dia-2180.webp` |
| B2B | 5 600 алмос | `frontend/public/images/ff/dia-5600.webp` |
| B2B | Ваучер на Неделю | `frontend/public/images/ff/voucher-week.webp` |
| B2B | Ваучер на Месяц | `frontend/public/images/ff/voucher-month.webp` |

Харита дар код аввал аз `product.id` ва баъд аз `amount` истифода мебарад; бинобар
ин ҷойи маҳсулот дар рӯйхат дигар иконкаро иваз карда наметавонад. Барои маҳсулоти
B2B-и ҳозира fallback-и тасодуфии алмос истифода намешавад.

## Санҷиш

- `npm run build` — PASS (TypeScript ва Vite бомуваффақият; огоҳии қаблан мавҷуди
  калон будани bundle боқӣ мондааст).
- `npm test` — PASS, 3/3.
- `npm run check:no-emoji` — PASS.
- API-и live — PASS: B2B = 8 маҳсулот, Firelot ва B2B ҷудо; се нархи талабшуда
  7.16 / 21.76 / 35.42 аз API тасдиқ шуданд.
- Барои паҳноии 320px табҳо `overflow-x-auto` доранд ва карточкаҳои мавҷудаи
  `PackList` бо тарҳи мобилӣ истифода мешаванд; тағйири layout-и Firelot анҷом
  нашудааст.

Скриншоти замимашуда дар муҳити файлҳои лоиҳа дастрас набуд, бинобар ин матни
намоёни супориш ва ҷавоби воқеии API ҳамчун манбаи санҷиш истифода шуд. Барои
санҷиши визуалии ниҳоӣ дар браузер бояд `/game/free-fire-b2b`-ро дар viewport-и
`320×700` кушода, мавҷудияти ду таб, се нархи боло ва иконкаҳои маҳаллиро бинед.
