# Ҳисоботи ислоҳи огоҳии навсозӣ

Санаи санҷиш: 01.01.2027
Branch: `feature/update-banner-fix`
Commit-и эҳтиётӣ пеш аз кор: `645e0742 chore: backup before update banner fix`

## Сабаби тасдиқшуда

Огоҳӣ аз `frontend/src/components/UpdateToastV2.tsx` меояд ва дар
`frontend/src/App.tsx` як маротиба ҳамчун `UpdateToast` истифода мешавад. Сабаби асосии
такрор чунин буд:

1. Ҳангоми пахши тугма, агар `registration.waiting` ҳанӯз омода набошад, код танҳо
   `window.location.reload()` мекард. Ин навсозиро фаъол намекард ва ҳангоми гирифтани
   `index.html`-и кӯҳна ҳамон build боз бармегашт.
2. Компоненти огоҳӣ баъзан пеш аз ба охир расидани сабти Service Worker фаъол мешуд.
   Дар ин ҳолат registration ёфт намешуд ва равиши `waiting -> SKIP_WAITING ->
   controllerchange` иҷро намегардид.
3. Listener-и `updatefound` ва `statechange` ба ҳар worker илова мешуд, вале ҳамаи
   listener-ҳо ҳангоми тоза кардани компонент бардошта намешуданд. Дар remount-и
   React ин метавонад огоҳии дуюм ё reload-и такрорӣ диҳад.
4. Санҷиши қаблии dialog ҳар элементи пинҳониро «кори нопурра» ҳисоб мекард. Аз ҳамин
   сабаб навсозӣ баъзан бе зарурат баста мешуд.

Нишонаи инфрасохторӣ низ сабаби эҳтимолии баргаштани build-и кӯҳна буд: дар санҷиши
қаблии сервер барои `/sw.js` `Cache-Control: max-age=86400` дида шуд, дар ҳоле ки
`index.html` ва `/version.json` сарлавҳаи равшани `no-cache` надоштанд. Дар repository
ин қоидаҳо аллакай дар `frontend/nginx.conf` ҳастанд, вале онҳоро бояд дар nginx-и
сервери воқеӣ татбиқ кард.

`frontend/src/components/UpdateToast.tsx` ҳанӯз дар repository ҳаст, аммо дар runtime
истифода намешавад: танҳо `UpdateToastV2.tsx` аз `App.tsx` import мешавад. Аз ин рӯ
он сабаби ду огоҳии фаъол нест.

## Чӣ ислоҳ шуд

Тағйирот дар `frontend/src/components/UpdateToastV2.tsx`:

- Барои ҳар build танҳо як target нигоҳ дошта мешавад ва guard-и модулӣ аз mount-и
  дуюм ва listener-и дуюм муҳофизат мекунад.
- Listener-и доимии `updatefound` бардошта шуд. Ҳангоми пахши «Навсозӣ кардан»
  registration-и воқеӣ аз браузер гирифта мешавад ва танҳо дар ҳамон лаҳза listener-и
  кӯтоҳмуддат барои пайдо шудани `waiting worker` сабт мешавад; баъд аз анҷом ҳамаи
  listener-ҳо тоза мешаванд.
- Равиши навсозӣ чунин аст: `waiting worker` -> `SKIP_WAITING` -> як
  `controllerchange` -> як reload. Таймери 10-сония аз loop-и беохир муҳофизат мекунад.
- Агар Service Worker дастрас набошад ё worker дар муҳлати 8 сония пайдо нашавад,
  fallback-и воқеӣ иҷро мешавад: танҳо cache-ҳои `donatshop-*` тоза мешаванд ва URL бо
  query-и якдафъаинаи build нав карда мешавад. `localStorage` ва `sessionStorage` (аз
  ҷумла login ва cart) тоза намешаванд.
- Маркери `reload` барои як build якдафъаина аст. Пас аз ба даст омадани build-и нав
  он тоза мешавад; агар навсозӣ воқеан ноком шавад, тугмаи «Дубора кӯшиш кунед» кӯшиши
  навро иҷозат медиҳад.
- «Баъдтар» танҳо hash-и ҳамон build-ро нигоҳ медорад. Огоҳӣ барои ҳамон build дигар
  намеояд, вале ҳангоми пайдо шудани build-и нав боз нишон дода мешавад.
- Суроғаи муваққатии cache-busting баъди кушодан бо `history.replaceState` пинҳон
  мешавад, бинобар ин он ба роутинг, login ё cart таъсир намекунад.
- `hasUnsavedWork` акнун танҳо dialog-и воқеан намоён, майдони фаъол ё маълумоти
  пуршудаи формаро муҳофизат мекунад. Ҳангоми пардохт ва фармоиши кушода reload намешавад.
- Санҷиши версия ҳамоно бо `/version.json` ва `cache: "no-store"` иҷро мешавад;
  caching хомӯш карда нашуд, танҳо metadata-и версия ҳамеша нав санҷида мешавад.

## Файлҳои тағйирёфта

- `frontend/src/components/UpdateToastV2.tsx` — мантиқи яккаратаи update, waiting worker,
  cache-busting fallback ва муҳофизат аз listener/reload-и такрорӣ.
- `reports/update-banner-fix.md` — ин ҳисобот.

`frontend/public/sw.js`, API, пардохт, фармоиш, нарх, SKU ва маълумоти корбар тағйир
дода нашудаанд.

## Санҷишҳо

| Санҷиш | Натиҷа |
|---|---|
| `cd frontend; npm.cmd test` | PASS — 3 санҷиш гузашт |
| `cd frontend; npm.cmd run check:no-emoji` | PASS |
| `cd frontend; npm.cmd run build` | PASS — `tsc -b` ва `vite build` бе хато |
| `python -m compileall -q backend/app` | PASS |
| `git diff --check` | PASS |
| Тафтиши import-и огоҳӣ дар App | PASS — танҳо `UpdateToastV2.tsx` фаъол аст |
| A/B build бо браузери воқеӣ ва Service Worker | Иҷро нашуд: дар муҳит browser automation/Playwright насб нест |

Build бо 2456 module-ҳо анҷом ёфт. Танҳо warning-и мавҷудаи Vite барои chunk-ҳои калон
боқӣ монд; он ба update banner вобаста нест.

## Рӯйхати санҷиши дастӣ дар сервер

1. Build-и A-ро кушоед, баъд build-и B-ро ба ҳамон папка гузоред. Пас аз пайдо шудани
   огоҳӣ «Навсозӣ кардан»-ро як бор пахш кунед. Дар DevTools бояд як `controllerchange`
   ва як navigation бошад; баъд `version.json` ва номи `assets/index-*.js` бояд як build
   бошанд ва огоҳӣ дигар намоён нашавад.
2. «Баъдтар»-ро пахш кунед: огоҳӣ барои B то пайдо шудани C набояд баргардад.
3. Ҳангоми offline ё 502 тугмаи «Дубора кӯшиш кунед»-ро санҷед: loop набояд пайдо шавад;
   баъди баргаштани шабака update аз нав санҷида мешавад.
4. Дар `/order/...`, ҳангоми пур кардани Player ID/маблағ ва ҳангоми кушода будани
   modal навсозиро пахш кунед: reload бояд баста шавад ва маълумот нопадид нашавад.
5. Дар телефони 375px ва дар ду tab як огоҳӣ ва як reload-ро санҷед.

## Deploy ва қадами боқимонда дар сервер

## Натиҷаи deploy бо дархости ҷудогона

Пас аз анҷоми санҷишҳо ва дархости ҷудогонаи корбар deploy иҷро шуд.

- Branch-и корӣ ба `origin/feature/update-banner-fix` push шуд.
- Frontend build-и commit-и `6297cc83` ба document root нусха шуд ва backup сохта шуд.
- Ҳангоми санҷиш маълум шуд, ки live сайт аз `frontend/dist`-и repository-и FastAPI
  хизмат мегирад; ҳамин папка низ бо backup-и ҷудогона нав карда шуд.
- Backup-и live document root: `/var/www/dcn709/data/www/dcn709.dcn.tj.backup-update-banner-20270101101154`.
- Backup-и build-и FastAPI: `/var/www/dcn709/data/donatshop/frontend/dist.backup-update-banner-20270101101740`.
- `danatel.service` restart шуд; `http://127.0.0.1:8899/api/health` ва
  `https://dcn709.dcn.tj/api/health` ҷавоби `200` ва `ok=true` доданд.
- Live `index.html` ҳоло ба `assets/index-C6HtbFqX.js` ишора мекунад ва asset `200` медиҳад;
  `/version.json` низ `{"build":"index-C6HtbFqX.js"}` бармегардонад.

Ин deploy танҳо frontend аст; backend, база, API, нарх, SKU, фармоиш ва пардохт тағйир
наёфтанд. `nginx` reload нашуд, зеро корбари deploy ҳуқуқи `root` надорад.

Барои конфиги cache дар nginx, баъд аз дастрасии администратор иҷро кунед:

```bash
nginx -t && systemctl reload nginx
```

Барои `/`, `/index.html`, `/sw.js`, `/version.json` ва manifest бояд
`Cache-Control: no-cache` ё `no-store` бошад. Барои `/assets/*` бо hash бояд
`public, max-age=31536000, immutable` монад. Пеш аз иваз кардани `index.html` ҳамаи
asset-ҳои build-и навро нусха кунед ва asset-ҳои ду-се build-и пешинаро фавран нест
накунед. Агар CDN истифода шавад, cache-и `index.html`, `sw.js` ва `version.json`-ро
purge кунед.

## Маҳдудият ва хатарҳои боқимонда

- Равиши пурраи ду build дар браузери воқеӣ дар ин муҳит автоматӣ иҷро нашуд; он бояд
  дар сервер/Chrome ва PWA-и телефон санҷида шавад.
- Агар nginx/CDN қоидаҳои cache-и repository-ро истифода набарад, browser метавонад
  ҳанӯз `index.html`-и кӯҳнаро гирад. Инро танҳо бо татбиқи конфиг ва purge-и CDN пурра
  бартараф кардан мумкин аст.
