# Ислоҳи экрани боргирии Donatshop

Сана: 30.12.2026

## Сабаби аслӣ

1. Watchdog-и `frontend/index.html` ҳар хатои `LINK`-ро ҳамчун шикасти entry-и
   React мешуморид. Нокомии asset-и ихтиёрӣ, аз ҷумла Google Fonts ё favicon,
   метавонист барномаро ба reload-loop ва паёми «Боргирӣ қатъ шуд» барад.
2. Splash-и статикӣ ба натиҷаи воқеии React ё backend пайваст набуд: он баъд аз
   timeout-и кӯтоҳ пинҳон мешуд ё watchdog сабаби хаторо нодуруст муайян мекард.
3. `LoadingScreen` дар `App.tsx` истифода намешуд ва оғози барнома санҷиши
   омодагии API надошт. Дархости `/api/auth/me` барои сессия timeout дошт, вале
   хатои пайвастшавӣ ба корбар ҳамчун ҳолати startup нишон дода намешуд.

## Тағйирот

- `frontend/src/api/client.ts`: `api.health()` бо `AbortController`, timeout-и
  8-сонияина, `cache: no-store` ва гурӯҳбандии хатои timeout/network.
- `frontend/src/context/AppContext.tsx`: ҳолатҳои `checking/ready/error`,
  пешрафти воқеӣ, retry-и ҳамон санҷиши API ва паёмҳои тоҷикӣ.
- `frontend/src/components/StartupScreen.tsx`: экрани responsive бо logo-и
  мавҷуда, progressbar-и воқеӣ ва тугмаи дастрасии 44px.
- `frontend/src/components/LoadingScreen.tsx`: мутобиқати қафо бе fake progress.
- `frontend/src/utils/bootHandshake.ts` ва `frontend/src/main.tsx`: дастфишории
  равшани shell-и HTML бо React.
- `frontend/index.html`: пешрафт дигар худ аз худ аниматсия намешавад; танҳо
  entry-и module назорат мешавад; reload-и автоматии loop-хезанда бардошта шуд;
  timeout ва retry-и shell нигоҳ дошта шуданд; `prefers-reduced-motion` ҳифз
  мешавад.
- `frontend/src/App.tsx`, `frontend/public/sw.js`: версияи Service Worker ба
  `rev=47` / `donatshop-v48` гузаронда шуд, то shell-и кӯҳна ва asset-и номувофиқ
  дар кэш намонад.

## Санҷишҳо

| Санҷиш | Натиҷа | Далел |
|---|---|---|
| TypeScript | PASS | `npx tsc -b --pretty false` |
| Frontend build | PASS | `npx vite build --configLoader runner`, 2442 module, build 29.50s |
| Frontend tests | PASS | `npm test`, 3/3 |
| no-emoji check | PASS | `npm run check:no-emoji` |
| Backend health | PASS | `GET /api/health` → `200 {"ok":true,...}` |
| Static shell ва entry | PASS | `/` → 200, entry-и hashдор → 200 |
| Сервер дастрас | PASS | Chrome headless: `startup-screen`/`.boot` нест, home DOM ҳаст |
| Сервер дастнорас | PASS | Chrome headless: паёми хато ва `Аз нав кӯшиш кунед` ҳаст, home нест |
| Хатои Google Fonts | PASS | бо DNS-и fonts баста ҳам home кушода шуд; watchdog дигар LINK-ро fatal намекунад |
| Auth | PASS | `/api/auth/me` метавонад 401 баргардонад, аммо home кушода мешавад; auth flow тағйир наёфт |
| Reduced motion | PASS | CSS-и shell ва startup transition-ҳо дар `prefers-reduced-motion: reduce` хомӯш мешаванд |

## Натиҷаи локалӣ ва маҳдудиятҳо

Локалӣ саҳифа баъди ҷавоби health ба home кушода шуд. Дар базаи маҳаллии мавҷуда
дархости `/api/public/theme` хатои ҷудогонаи schema дод (`winter_settings.button_caps`
нест); ин ба splash таъсир накард ва migration-и база бе backup/тасдиқи алоҳида
иҷро нашуд. Дар сервери live, аз логҳои пешина, ҳамин endpoint `200 OK` буд.

Дар муҳити sandbox фармони одии Vite баъзан ба маҳдудияти дастрасии esbuild
(`Cannot read directory "../../../.."`) мерасад; build бо
`--configLoader runner` муваффақ шуд. Ин маҳдудияти муҳити санҷиш аст, на хатои
коди барнома.

## Deployment

То санҷиши дастрасии SSH ва гирифтани backup-и бехатар ба production тағйирот
фиристода нашудааст. Баъд аз commit/push, бояд танҳо `frontend` build шуда,
`systemctl --user restart danatel.service` иҷро ва `/api/health` + home санҷида
шаванд; database migration лозим нест.
