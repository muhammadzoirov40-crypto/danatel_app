# Ҳисоботи синхронизатсияи Toplane

## Сабаби набудани маҳсулот

API-и Toplane аз сервер дастрас буд ва каталоги он 1504 категория дошт. Аммо
пештар танҳо endpoint-ҳои хондан ва delivery вуҷуд доштанд; ҳеҷ коде маҳсулоти
каталогро ба ҷадвали `products` ворид намекард. Аз ҳамин сабаб дар саҳифаҳои бозӣ
номиналҳои Toplane намоён намешуданд.

## Чӣ илова шуд

- `backend/app/services/toplane_sync.py` — синхронизатсияи идемпотентии категорияҳои
  мувофиқшуда.
- `backend/sync_toplane_once.py` — фармони якдафъаина барои иҷро дар сервер.
- `POST /api/admin/toplane/sync` — ҳамон амал бо санҷиши ҳуқуқи админ.
- `backend/tests/test_toplane_sync.py` — санҷиши воридкунии такрорнашаванда ва
  ҳифзи нархи фурӯш.
- `docs/toplane-sync.md` — тарзи истифода ва қоидаҳои нарх.

Категорияҳои зерин ба бозӣ пайваст шудаанд: Free Fire, Mobile Legends, PUBG
Mobile, Blood Strike, Arena Breakout, Arena Breakout: Infinite, Honor of Kings ва
Roblox (агар бозӣ дар база бошад). Категорияи ёрирасони `rubolx` агар бозии
мувофиқ надошта бошад, қасдан гузаронида мешавад; маҳсулоти бе бозӣ сохта
намешавад.

## Қоидаҳои бехатар

Маҳсулоти нав `provider=toplane`, SKU-и `categoryId|offerId` ва `cost_tjs`-и
Toplane мегиранд. Нархи фурӯш барои маҳсулоти нав аз арзиши Toplane ҳисоб мешавад
ва наценкаи бозӣ, агар вуҷуд дошта бошад, илова мешавад. Нарх, ном, фаъолият ва
SKU-и маҳсулоти мавҷуда тағйир намеёбанд; танҳо `cost_tjs`-и маҳсулоти Toplane
ҳангоми тағйир ёфтани харид нав мешавад. Фармоишҳои қаблӣ ба ин амал таъсир
намебинанд.

## Натиҷаи санҷиш

- Санҷиши API Toplane аз сервер: `GET /catalog` — муваффақ, 1504 категория.
- Дар сервер барои 8 бозии мавҷуда 137 номинал ворид шуд: Free Fire — 8,
  Mobile Legends — 18, PUBG Mobile — 33, Blood Strike — 24, Arena Breakout — 12,
  Arena Breakout: Infinite — 6, Honor of Kings — 16, Roblox — 20.
- Иҷрои дуюм: `created=0`, `unchanged=137`; яъне дублҳо сохта нашуданд.
- `tests/test_toplane.py` ва `tests/test_toplane_sync.py`: PASS.
- `frontend npm run build`: PASS.
- `frontend npm test`: 3/3 PASS.
- Санҷиши пурраи backend-и мавҷуда дар муҳити маҳаллӣ: FAIL-иҳои қаблӣ аз он
  пайдо шуданд, ки тестҳои кӯҳна ба `/api/auth/login` (логин/пароли ғайрифаъол)
  такя мекунанд; ин тағйирот ба онҳо дахл надорад.
