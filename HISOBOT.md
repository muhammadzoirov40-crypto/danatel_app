# Ҳисоботи кори мустақилона

Сана: 24.12.2026  
Branch: `feature/autonomous-20-functions`  
Deploy: баъд аз дархости ҷудогона иҷро шуд; server commit `aea91dd0`-ро
хидматрасонӣ мекунад. `main` merge нашуд.

## Хулосаи кӯтоҳ

Дар лоиҳа аксари 20 функсия пештар мавҷуд буданд. Ман онҳоро аз нав насохтам;
бо code review тасдиқ кардам ва танҳо камбудиҳои воқеии бехатарро пур кардам:

- фармоишҳо акнун `Idempotency-Key` ва `X-Idempotency-Key`-ро ҳам қабул мекунанд;
- retry-и ҳамзамон бо `UNIQUE(client_token)` ба ҳамон фармоиш бармегардад ва
  пардохт/баланс дубора тағйир намеёбад;
- барои админ `GET /api/admin/providers/health` илова шуд. Он танҳо конфигуратсияро
  мехонад, credential ё ҷавоби провайдерро нишон намедиҳад ва ба API-и воқеӣ
  муроҷиат намекунад;
- ба ҳар ҷавоби backend `X-Request-ID` илова шуд. Хатои коркарднашуда бо ҳамин ID
  ва танҳо method/path дар log сабт мешавад; body, query ва token сабт намешаванд.

## Вазъи 20 функсия

| № | Функсия | Вазъ | Далели аудит |
|---:|---|---|---|
| 1 | Ҷустуҷӯ ва филтри бозӣ/маҳсулот/SKU | Мавҷуд | `Home`, `GameDetail`, `admin/Products`, API-и games/products |
| 2 | Санҷиши Player ID | Мавҷуд | `lookup.py`, `PlayerIdInput.tsx`, тестҳои lookup |
| 3 | Раванди checkout-и равшан | Мавҷуд | `OrderForm`, `components/checkout/*`, endpoint-и orders |
| 4 | пайгирии ҳолати фармоиш | Мавҷуд | `OrderPage`, `/api/orders/{id}/status`, webhook/delivery |
| 5 | таърихи фармоиш ва филтр | Мавҷуд | `MyOrders.tsx`, `/api/orders/my` |
| 6 | бонусҳо ва таърих | Мавҷуд | `bonus.py`, `topup_bonus.py`, `BonusHistory`, ledger-и unique |
| 7 | ID-ҳои нигоҳдошташуда | Мавҷуд | `game_ids.py`, `usePlayerIdHistory`, CRUD-и ownership |
| 8 | Email OTP/Google/Telegram/GitHub | Мавҷуд, E2E тасдиқ нашуд | `auth_unified.py`, `Login.tsx`, docs/auth setup; credential-и воқеӣ истифода нашуд |
| 9 | огоҳиномаҳо | Мавҷуд | Toast, realtime admin, Telegram/email service |
| 10 | дастгирӣ ва FAQ | Мавҷуд | `SupportSheet`, `About`, `OrderSearchModal` |
| 11 | ҳамоҳангсозии каталог/нарх | Мавҷуд | `catalog_sync.py`, `alu_sync.py`, FireLoot/ALU admin pages |
| 12 | ҳолати API-и провайдерҳо | Такмил шуд | `provider_health.py`, endpoint-и config-only + тест |
| 13 | муҳофизат | Мавҷуд ва санҷида шуд | rate limit, state/nonce, HMAC webhook, CSP/CORS/security headers |
| 14 | audit log-и админ | Мавҷуд | `AuditLog`, сабти амалҳо дар topups/delivery/ALU |
| 15 | идемпотентӣ ва refund | Такмил шуд | header-и идемпотентӣ, catch-и race, refund-и delivery бо ledger-и unique |
| 16 | loading/empty/error state | Мавҷуд | Skeleton, EmptyState, ErrorState, `ErrorBoundary` |
| 17 | responsive UI | Дар код мавҷуд, browser-test нашуд | CSS-и mobile/admin, bottom navigation, media rules |
| 18 | PWA/cache/chunk recovery | Мавҷуд | `manifest`, `sw.js`, `retryImport.ts`, update toast |
| 19 | SEO | Мавҷуд | `SeoBlock`, `sitemap.xml`, `robots.txt`, meta/OG assets |
| 20 | пайгирии хатогиҳо | Такмил шуд | `X-Request-ID` middleware + `ErrorBoundary`; Sentry пайваст нест |

## Файлҳои тағйирёфта

- `backend/app/routers/orders.py`
- `backend/app/main.py`
- `backend/app/routers/provider_health.py`
- `backend/tests/test_order_idempotency_header.py`
- `backend/tests/test_provider_health.py`
- `backend/tests/test_request_id.py`
- `TODO.md`
- `HISOBOT.md`

## Commit-ҳо

1. `22734033 feat(orders): support idempotency request headers safely`
2. `bddde6a9 feat(admin): add safe provider configuration health view`
3. `04ba7f80 feat(observability): add safe request correlation ids`
4. `e515ded4 test(provider): isolate admin dependency override`

## Санҷишҳо

- `pytest -q tests/test_order_idempotency_header.py tests/test_provider_health.py tests/test_request_id.py tests/test_auth.py::test_order_idempotency tests/test_auth.py::test_security_headers tests/test_auth.py::test_games_and_stats_public tests/test_game_thumbs.py` → **19 passed**.
- `python -m compileall -q backend/app` → **гузашт**.
- `npm test` → **3 passed**.
- `npm run build` → **гузашт**. Vite танҳо огоҳ кард, ки чанд chunk аз 500 kB калон аст; build ноком нашуд.
- `ruff` насб нест, бинобар ин lint-и Ruff иҷро нашуд.
- Full backend suite → **254 failed, 160 passed, 3 skipped, 41 errors**. Нокомии асосӣ аз тестҳои кӯҳнаи phone/password аст, ки endpoint-и қасдан ғайрифаъолшудаи `auth_method_disabled`-ро интизоранд. Инро дар `TODO.md` ҷудо кардам.

## Чӣ иҷро нашуд

Дар вақти таҳия ба базаи воқеӣ, provider API ва маблағ даст нарасид. Баъд аз иҷозаи
ҷудогона deploy ба `dcn709.dcn.tj` иҷро шуд; ба база ва API-и таъминкунандагон
дархости санҷишӣ нафиристода шуд. Migration иҷро нашуд, чун schema-и зарурӣ
(`orders.client_token UNIQUE`) аллакай ҳаст. Санҷиши
воқеии SMTP/OAuth, probe-и провайдерҳо, browser DevTools ва screenshot иҷро нашуд;
барои онҳо муҳити sandbox/credential ва browser automation лозим аст.

## Санҷиши пас аз deploy

- `GET https://dcn709.dcn.tj/api/health` → HTTP 200, `ok=true`.
- `GET /api/admin/providers/health` бе admin → HTTP 401.
- Homepage → HTTP 200 ва `X-Request-ID` дар response header.
- Дар server: frontend build, `npm test` (3 passed), `rsync`, restart ва
  `backend/scripts/healthcheck.sh` бомуваффақият гузаштанд.

## Ба соҳиб чӣ лозим аст

1. Тестҳои кӯҳнаи auth-ро ба unified auth гузаронед.
2. Барои provider probe танҳо credential-и sandbox диҳед; калиди production-ро
   ба branch ё chat нагузоред.
3. Дар CI `npm run build`, `npm test` ва suite-и backend-и навшуда иҷро шавад.
4. Пеш аз merge ба `main` санҷиши визуалӣ ва E2E-и OAuth/SMTP-ро дар муҳити тестӣ
   иҷро кунед.
