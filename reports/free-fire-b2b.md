# Ҷудокунии Free Fire барои Firelot ва B2B

## Натиҷа

Дар branch-и `feature/free-fire-b2b` як роҳи алтернативии каталоги Free Fire илова шуд:

| Намоиш | Роҳ | Нишона | Маҳсулоти иҷозатдодашуда | Иконка |
|---|---|---|---|---|
| Firelot | `/game/free-fire` | `Free Fire · Firelot` | ҳама маҳсулоти қаблии Free Fire, ғайр аз `provider=toplane` | ҳамон иконкаи Free Fire |
| B2B | `/game/free-fire-b2b` | `Free Fire · B2B` | танҳо маҳсулоти мавҷудаи `provider=toplane` | ҳамон иконкаи Free Fire |

Нусхаи B2B виртуалӣ аст: сабти нави `Game` ё `Product` дар база сохта нашуд. Ҳар ду
роҳ аз ҳамон `game_id` ва маҳсулоти мавҷуда истифода мебаранд. Барои ҳамин SKU, ном,
нарх, фармоишҳои кӯҳна ва пайвасти таъминкунанда тағйир дода нашуданд.

## Тағйирёфтаҳо

- `backend/app/services/game_aliases.py` — харитаи alias, тамға ва филтри provider.
- `backend/app/routers/games.py` — иловаи виртуалии `free-fire-b2b` ба рӯйхати бозиҳо,
  филтри ҷудогона дар detail ва ҳисобкунии шумора/нархи ҳамон намоиш.
- `backend/app/routers/orders.py` — санҷиши серверӣ, ки маҳсулоти Firelot аз роҳи B2B
  ва маҳсулоти B2B аз роҳи асосӣ қабул нашавад.
- `backend/app/routers/lookup.py` — санҷиши ID-и B2B танҳо тавассути Toplane; fallback-и
  FireLoot барои ин роҳ истифода намешавад.
- `backend/app/schemas/__init__.py` — майдони ихтиёрии `catalog_label`.
- `frontend/src/types/index.ts` — типи `catalog_label`.
- `frontend/src/components/GameCard.tsx` ва `frontend/src/pages/Home.tsx` — ду плитка
  дар интихоби бозиҳо ва ҷустуҷӯи тамға.
- `frontend/src/components/GameLogo.tsx` — B2B ҳамон thumbnail-и локалии Free Fire-ро
  истифода мебарад; тасвири беруна ё asset-и нусхагӣ илова нашуд.
- `frontend/src/pages/GameDetail.tsx` — ҳамон layout, theme ва `OrderForm` барои alias.
- `backend/tests/test_free_fire_b2b.py` — санҷиши ҷудо будани маҳсулот, ном ва иконка.

## Санҷиш

- `backend/tests/test_free_fire_b2b.py`, `test_game_thumbs.py`, `test_toplane_sync.py`:
  **11 гузашт**.
- `backend: python -m compileall -q backend/app`: **гузашт**.
- `frontend: tsc -b`: **гузашт**.
- `frontend: npm test`: **3/3 гузашт**.
- `frontend: npm run check:no-emoji`: **гузашт**.
- `frontend: npm run build`: **гузашт** (2453 module; танҳо огоҳии мавҷудаи chunk-и калон).
- Тамоми suite-и кӯҳнаи backend иҷро шуд, аммо бисёр тестҳои қаблӣ аз сабаби
  `auth_method_disabled` дар branch-и ҳозира (login-и кӯҳна қасдан хомӯш шудааст)
  ноком шуданд; ин ба ҷудокунии Free Fire дахл надорад. Санҷишҳои махсуси ин тағйирот
  бе хато гузаштанд.

## Санҷиши базаи маҳаллӣ ва маҳдудият

Дар snapshot-и маҳаллии `backend/danatel.db` маҳсулоти `provider=toplane` барои Free Fire
вуҷуд надошт; бинобар ин дар ин snapshot рӯйхати B2B холӣ буд. Тести махсус як
маҳсулоти mock-и Toplane-ро танҳо дар базаи озмоишӣ ворид карда, тасдиқ кард, ки он дар
B2B дида мешавад ва дар Firelot дида намешавад. Дар production бояд синхронизатсияи
мавҷудаи Toplane пеш аз истифода маҳсулотро дошта бошад; ин кор маҳсулоти навро аз
тарафи ин тағйирот худсарона илова намекунад.

## Deploy

Deploy ба сервер 31.12.2026 иҷро шуд. Дар сервер branch-и
`release/free-fire-b2b-20261231161314` бо backup-и пешакӣ сохта шуд, frontend build
гузашт, `danatel.service` фаъол аст ва `backend/scripts/healthcheck.sh` муваффақ шуд.
Санҷиши зинда нишон дод: Firelot — 19 маҳсулот, B2B — 8 маҳсулот; дар Firelot маҳсулоти
Toplane ва дар B2B маҳсулоти ғайри-Toplane дида намешавад. Нарх, SKU ва номи маҳсулот
тағйир дода нашуд.
