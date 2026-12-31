# Аудити суръати Donatshop

Санаи аудит: 2027-01-01. Аудит аз рӯи коди branch-и `feature/free-fire-b2b` гузаронда шуд.
Пеш аз тағйирот build-и фронтенд ва тарзи дархостҳои воқеии код тафтиш гардид. Дар ин
қадам ба базаи воқеӣ, API-и таъминкунандагон, нарх, баланс ё фармоиш даст нарасид.

## Хулосаи кӯтоҳ

Дар лоиҳа як қисми оптимизатсияҳо аллакай татбиқ шудаанд: catalog-и умумӣ SWR-кеш ва
dedupe дорад, расмҳои каталоги бозӣ thumbnail-и маҳаллии WebP доранд, маршрутҳо lazy-load
мешаванд, аксари экранҳо skeleton доранд, endpoint-ҳои админ pagination доранд ва
дархостҳои таъминкунандагон timeout доранд. Чор масъалаи тасдиқшудаи таъсирбахш дар
frontend ислоҳ карда мешаванд: такрори боргирии Home, такрори эҳтимолии `/reviews`,
набудани debounce дар ҷустуҷӯ ва eager бор шудани ҳамаи слайдҳои баннер.

## Рӯйхати 31 банд

| № | Банд | Вазъият пеш аз ислоҳ | Далел дар код | Қарор |
|---:|---|---|---|---|
| 1 | Skeleton ҳангоми боргирӣ | Қисман ҳаст | `Home.tsx` skeleton барои games дорад; `App.tsx` fallback-и холӣ (`app-suspense-fb`) аст | Skeleton-и умумии Suspense илова шуд/мешавад |
| 2 | WebP/AVIF барои расмҳо | Қисман ҳаст | `public/thumbs` WebP дорад; fallback-ҳои PNG дар `public/images` ҳастанд | Thumbnail-и мавҷударо нигоҳ медорем; конверсияи хатарноки манбаъҳои истифоданашуда анҷом намедиҳем |
| 3 | Lazy-load расмҳои поён | Нопурра | `GameLogo` lazy аст, вале `PromoCarousel.tsx` ҳамаи banner ва tile-ҳоро `loading="eager"` мекунад | Танҳо active/adjacent слайд бор мешавад |
| 4 | Манъи дархости такрорӣ | Нопурра | `client.ts` танҳо `/games`, game detail, summary ва stats-ро dedupe мекунад; `Home.tsx` effect бо `error, loading` аз нав иҷро мешавад; `/reviews` uncached аст | Dependency-и Home ва reviews dedupe ислоҳ мешавад |
| 5 | Debounce-и ҷустуҷӯ | Нест | `Home.tsx` ҳангоми ҳар `onChange` `setSearch` мекунад | Debounce-и 150ms барои филтр илова мешавад |
| 6 | Code splitting | Қисман ҳаст | `App.tsx` ҳамаи саҳифаҳои калонро бо `lazy` меорад; Home eager аст ва `Admin.tsx` саҳифаҳои админро static import мекунад | Route splitting нигоҳ дошта мешавад; ҷудокунии иловагӣ танҳо баъди ченкунӣ |
| 7 | Нест кардани пакетҳои истифоданашуда | Ислоҳ шуд | Ҷустуҷӯи source нишон дод, ки `@vladmandic/face-api` ва `simple-icons` import надоранд | Ҳар ду аз `package.json` ва lock хориҷ шуданд; build-и баъди хориҷкунӣ бояд тасдиқ шавад |
| 8 | SSR/SSG | Нест | Vite SPA + FastAPI static serving; SSR framework нест | Барои ин PWA-и дорои auth/баланс ҳоло зарур нест |
| 9 | Скриптҳои беруна баъдтар | Қисман ҳаст | Дар `index.html` скрипти берунии JS нест; Google Fonts бо `media="print"` defer шудааст | Бетағйир; font-и беруна дар audit ҳамчун маҳдудияти инфрасохтор мемонад |
| 10 | Virtualization-и рӯйхатҳои дароз | Нест | catalog-и муштарӣ thumbnail/lazy дорад, virtualization надорад | Ҳоло зарур нест; рӯйхати админ бояд баъди profiling ҷудо санҷида шавад |
| 11 | Render-и зиёдатӣ | Нопурра | dependency-и Home бо state-и худ effect-ро такрор мекунад | Ислоҳи effect ва memo-ҳои мавҷударо нигоҳ медорем |
| 12 | Шрифтҳои маҳаллӣ/сабук | Нест | `index.html` Google Fonts Onest-ро истифода мебарад | Ҳоло бе гирифтани файли иҷозадор ба assets кӯчонида намешавад; масъалаи инфрасохторӣ аст |
| 13 | Optimistic UI | Қасдан истифода нашудааст | пардохт/баланс дар `AppContext`, `OrderForm`, profile аз сервер хонда мешаванд | Барои пул истифода намешавад |
| 14 | Намоиши калима ба калимаи AI | Нолозим | Дар frontend/Backend AI endpoint ёфт нашуд | Илова намешавад |
| 15 | Pagination-и API | Қисман/ҳаст | `admin.py`, `admin_details.py`, `admin_toplane.py`, `topup_bonus.py` `limit/offset` доранд; `/games` catalog-и хурди пурра медиҳад | Барои catalog-и 167-элемента ҳоло тағйир намедиҳем, то UI/сорт вайрон нашавад |
| 16 | CDN | Нест | static аз ҳамон server дода мешавад | Барои як server ва ҳаҷми ҳозира ҳатмӣ нест; қарор серверӣ аст |
| 17 | Browser cache | Қисман ҳаст | `frontend/nginx.conf` барои assets immutable, index/SW no-cache дорад; header-и live nginx пурра тасдиқ нашудааст | Конфиг дар repo дуруст мемонад; reload-и nginx кори deploy аст |
| 18 | Brotli/Gzip | ҳаст | `frontend/nginx.conf`: `gzip on` ва `gzip_types` | Бетағйир |
| 19 | Job queue | Қисман ҳаст | `celery` ва `tasks/` мавҷуд; sync/корҳои вазнин дар backend job истифода мебаранд | Барои request-и одии catalog кори нав лозим нест |
| 20 | Timeout API-и беруна | ҳаст | `httpx.AsyncClient(timeout=...)` дар lookup/delivery/toplane ва дигар service-ҳо | Бетағйир |
| 21 | Дархостҳои мустақил ҳамзамон | Қисман ҳаст | `asyncio.gather` дар pricing/lookup/ALU ва `Promise.allSettled` дар Home refresh | Бетағйир; race-и Home ислоҳ мешавад |
| 22 | Як минтақаи server/DB | Тасдиқ нашудааст | Ин аз deployment provider вобаста аст, дар repo далел нест | TODO инфрасохторӣ, код тағйир намеёбад |
| 23 | Load balancer | Нолозим ҳоло | Лоиҳа як instance-и FastAPI дорад | Танҳо ҳангоми афзоиши сарборӣ |
| 24 | N+1 query | Қисман ислоҳ шудааст | `selectinload` дар `games.py`, `admin.py`; join дар `admin_details.py` | N+1 тасдиқшудаи роҳи асосӣ ёфт нашуд |
| 25 | Redis cache | Қисман ҳаст | `ratelimit_redis.py` ва cache-и service-ҳои bonus ҳаст; cache-и баланс нест | Cache-и нав барои баланс/пардохт илова намешавад |
| 26 | Index-и ҷустуҷӯ | Қисман ҳаст | `User`, `Game`, `Product` ва foreign key/status-ҳо `index=True` доранд | Барои query-и тасдиқшудаи суст index-и нав лозим нест |
| 27 | Танҳо сутунҳои лозим | Қисман | list-и catalog бо `select(Game)` ва `selectinload(Game.products)` пурра мехонад | Бо назардошти ҳисоб/филтрҳои provider ҳоло бе profiling тағйир намедиҳем |
| 28 | Connection pool | ҳаст барои PostgreSQL | `create_engine(... pool_pre_ping=True, pool_size=10, max_overflow=20)`; SQLite fallback timeout/WAL дорад | Бетағйир |
| 29 | OpenTelemetry | Нест | dependency/config-и OTel ёфт нашуд | Ҳоло илова намешавад; барои production instrumentation-и алоҳида лозим аст |
| 30 | Ченкунии воқеии корбар | Нест | RUM/Web Vitals collector ёфт нашуд | Ба TODO гузошта шуд; бе интихоби нигоҳдории telemetry фаъол намекунам |
| 31 | Санҷиши телефон/интернети суст | Қисман | Network Information дар prefetch тафтиш мешавад; тестҳои автоматии viewport нестанд | Build/test ва санҷиши source-level анҷом мешавад; санҷиши Slow 3G бо браузери GUI дар ин муҳит маҳдуд аст |

## Қоидаҳои пулӣ

Дар ин кор `balance`, `payments`, `bonus` ва `order status` ба cache гузошта намешаванд.
Барои пардохт ва баланс optimistic UI илова намешавад. Timeout-и order/payment бо retry-и
кӯр такрор намешавад; идемпотентии мавҷудаи фармоиш нигоҳ дошта мешавад.

## Натиҷаи пешбинишудаи қадами аввал

Қадами аввал танҳо frontend-и бехатарро тағйир медиҳад: кам шудани дархостҳои такрорӣ,
кам шудани зеркашии баннерҳои ғайринамоён, ҷустуҷӯи оромтар ва нишон додани skeleton
ҳангоми иваз шудани route. Нарх, SKU, фармоиш, баланс, API-и таъминкунандагон ва база
тағйир дода намешаванд.
## Натиҷаҳои баъди ислоҳ

Чор масъалаи тасдиқшуда татбиқ шуданд: effect-и Home дигар бо `error/loading` такрор
намешавад, `GET /reviews` dedupe мегирад, ҷустуҷӯ 150ms debounce дорад ва
`PromoCarousel` танҳо слайди фаъол/ҳамсояро бор мекунад. Барои lazy route-ҳо
`RouteSkeleton` илова шуд. Dependency-ҳои истифоданашудаи `@vladmandic/face-api` ва
`simple-icons` аз `package.json`/lock хориҷ шуданд.

Санҷишҳои баъди ислоҳ: `npm run build` PASS (`2455 modules transformed`), `npm test`
PASS (3/3), `npm run check:no-emoji` PASS, `python -m compileall -q backend/app` PASS,
`git diff --check` PASS. `python -m pytest -q` иҷро нашуд, чун дар `.venv` модули
`pytest` насб нест.

Ин қадам ба нарх, SKU, баланс, пардохт, бонус, ҳолати фармоиш, API-и таъминкунандагон
ё база даст нарасонд. Deploy танҳо барои frontend-и сохташуда иҷро шуд; backend тағйир
дода нашуд.

## Ислоҳи иловагӣ

`Admin.tsx` қаблан ҳамаи экранҳои админро static import мекард. Онҳо ба `lazy import`
гузаронида шуданд ва барои вақти боргирӣ `AdminTabSkeleton` илова шуд. Дар build-и нав
бандҳои алоҳидаи `Dashboard`, `Orders`, `Products`, `Users`, `Games`, `Toplane` ва дигар
экранҳо сохта шуданд; бандҳои админӣ дигар ба боргирии аввалини корбар дохил намешаванд.

Logo-и асосӣ барои экранҳои splash, login ва header бо `<picture>` аввал WebP-и маҳаллӣ
(78KB) мегирад ва PNG fallback мемонад. Барои PWA manifest ва fallback-и браузер PNG
қасдан нигоҳ дошта шуд.

Build-и баъди ин тағйирот: PASS, `2455 modules transformed`; бандҳои lazy-и админӣ дар
`dist/assets` пайдо шуданд. Огоҳии боқимонда танҳо дар бораи бандҳои калони мавҷуда аст:
entry-и асосӣ тақрибан 598KB ва `productArt` тақрибан 425KB (пеш аз gzip). Ҷудокунии
бештари `productArt` бе profiling метавонад вақти боргирии маҳсулотро зиёд кунад, бинобар
ин ба қадами ҷудогона гузошта шуд.

## Кеш ва deploy

Дар `frontend/nginx.conf` барои `/icons`, `/thumbs`, `/face-models` ва `/splash` кеши
дарозмуддати immutable, барои `/images` кеши 7-рӯза ва барои gzip `vary`, `min_length`
ва `compression level 5` илова шуд. Ин танҳо конфиг аст ва то `nginx -t` ва reload дар
сервер иҷро нашавад, ба production таъсир намекунад.

## Натиҷаи deploy ва санҷиши live (2027-01-01)

Бо иҷозаи корбар build-и frontend ба сервери `dcn709.dcn.tj` гузошта шуд. Пеш аз
ивазкунӣ нусхаи барқарорсозӣ дар сервер нигоҳ дошта шуд:
`/var/www/dcn709/data/www/donatshop-backup-before-perf-20270101.tar.gz`.
Файлҳои нави `dist` аввал ба staging гузошта шуда, баъд бе `--delete` ба web root ва
ба `frontend/dist` нусхабардорӣ шуданд; бинобар ин ассетҳои кӯҳна барои вкладкаҳои
кушода нигоҳ дошта шуданд.

Санҷиши live PASS:

- `/` ва `/index.html` ҳарду ба `assets/index-BaFJ7FAa.js` ишора мекунанд;
- `/version.json` ҳамин build-ро бармегардонад: `index-BaFJ7FAa.js`;
- ассети нав бо HTTP 200 меояд;
- ассети сохтанашуда HTTP 404 медиҳад, на `index.html`;
- `/api/health` HTTP 200 ва `/api/games?lang=tj` HTTP 200 баргардонд;
- service/backend restart лозим нашуд ва API фаъол монд.

Маҳдудияти инфрасохторӣ: Nginx аз тарафи панели хостинг идора мешавад. Дар live
ҳоло `/` ва `/version.json` header-и `Cache-Control` надоранд, ассетҳои статикӣ
`max-age=86400` мегиранд. `frontend/nginx.conf` дар repository омода аст, вале барои
амалӣ шудан дар сервер администратор бояд онро ба конфиги панели хостинг ворид карда,
`nginx -t && systemctl reload nginx` иҷро кунад. Барои `/index.html`, `/sw.js` ва
`/version.json` `no-cache`, барои `/assets/*` `public, max-age=31536000, immutable`
гузоред. Ин тағйир ба коди барнома ва маълумоти корбарон дахл надорад.

Deploy ба `main` merge нашуд; branch-и корӣ `feature/free-fire-b2b` бо commit-ҳои
локалӣ нигоҳ дошта шуд. Нусхаи backup-и серверро то тасдиқи корбар нест накунед.
