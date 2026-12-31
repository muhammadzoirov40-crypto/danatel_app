# Ислоҳи баннери такрории навсозӣ

## Сабаби тасдиқшуда

Механизми фаъол UpdateToastV2 дар frontend/src/components/UpdateToastV2.tsx буд.
UpdateToast.tsx дар App.tsx истифода намешавад.

Сабабҳои даври такрорӣ:

1. Effect-и UpdateToastV2 ба inspect вобаста буд, вале inspect ба pathname вобаста
   буд. Ҳангоми гузаштани корбар ба роҳи дигар сабти санҷиши service worker аз нав
   иҷро мешуд ва якчанд санҷиш ё навсозии параллелӣ ба вуҷуд меомад.
2. Версияи нав бо build-и мушаххас нигоҳ дошта намешуд: «Баъдтар» танҳо «1»-ро
   дар sessionStorage мегузошт. Ин бо reload ё бо build-и нав робитаи дақиқ надошт.
3. Ҳангоми баъзе ҳолатҳои waiting worker-ро бе гузоштани ҳолати applying ба
   SKIP_WAITING мефиристод. Аз ин сабаб controllerchange на ҳамеша reload-и
   назоратшавандаро иҷро мекард.
4. Сабти service worker ҳам дар App.tsx ва ҳам дар toast иҷро мешуд. Гарчанде
   браузер registration-и якхеларо муттаҳид мекунад, ин ду манбаи updatefound ва
   reg.update()-и нолозим дошт.

## Ислоҳҳо

- UpdateToastV2 акнун танҳо registration-и аллакай сабтшударо мегирад; сабти SW
  дар App.tsx ягона мемонад.
- Ҳолати «Баъдтар» бо номи build сабт мешавад
  (donatshop:update-dismissed-build:v2), бинобар ин танҳо ҳамон версия пинҳон
  мешавад. Вақте build-и навтар меояд, баннер боз иҷозат дорад.
- Ҳар кӯшиши reload бо build-и ҳадаф сабт мешавад
  (donatshop:update-reload-build:v2). Пас аз reload-и номуваффақ баннер ба ҳолати
  хато мегузарад, вале loop оғоз намешавад; «Дубора кӯшиш кунед» танҳо бо пахши
  корбар кӯшиши нав мекунад.
- controllerchange танҳо баъд аз пахши «Навсозӣ кардан» reload мекунад ва
  reloadStarted/marker дубора reload-ро манъ мекунад.
- Санҷишҳои версия якбора иҷро мешаванд, то visibilitychange, online, poll ва
  updatefound баннерҳои такрорӣ насозанд.
- Вақте `version.json` build-и навро нишон медиҳад, `registration.update()` танҳо
  як бор барои ҳамон build даъват мешавад, то waiting worker омода шавад.
- Сарлавҳаи тарҷумаҳо ба матни бетараф иваз шуд: пеш аз пахш «Версияи нав мавҷуд
  аст» нишон дода мешавад; «Нав шуда истодааст…» танҳо баъди пахши навсозӣ меояд.
- Токенҳои login ва маълумоти сабади харид дастнорас мемонанд: ҳангоми навсозӣ
  танҳо location.reload() иҷро мешавад, localStorage/sessionStorage пурра тоза
  намешавад.

## Файлҳои тағйирёфта

- frontend/src/components/UpdateToastV2.tsx
- frontend/src/i18n/index.ts (сарлавҳаи пеш аз пахш бе ваъдаи автоматии навсозӣ)
- reports/update-toast-fix.md

## Санҷиш

- npm test -- --run: 3/3 тест гузашт.
- npm run build: гузашт; танҳо warning-и мавҷудаи bundle-и калон боқӣ монд.
- git diff --check: гузашт.
- Санҷиши статикӣ тасдиқ кард, ки:
  - «Баъдтар» барои build-и ҷорӣ як бор нигоҳ дошта мешавад;
  - controllerchange бе пахши корбар reload намекунад;
  - marker-и reload барои як build як маротиба истифода мешавад;
  - version.json бо cache: no-store хонда мешавад.

## Чӣ бояд дар браузер санҷида шавад

1. Варақаи A-ро кушоед, баъд build-и B-ро ҷойгир кунед: танҳо як баннер пайдо
   шавад.
2. «Баъдтар»-ро пахш кунед: баннер то build-и C дигар пайдо нашавад.
3. Дар build-и B «Навсозӣ кардан»-ро пахш кунед: worker як бор SKIP_WAITING
   мегирад, controllerchange як reload мекунад ва баннер пас аз build-и нав
   нест мешавад.
4. Дар /order/:id ё ҳангоми пур кардани input навсозиро пахш накунед: ҳолати
   хато нишон дода мешавад ва маълумот гум намешавад.

## Натиҷаи deploy

- Frontend build ба `dcn709.dcn.tj` гузошта шуд; backend, база ва API-ҳои таъминкунанда
  тағйир дода нашуданд.
- Backup-и document root: `/var/www/dcn709/data/www/dcn709.dcn.tj.backup-20261231204331`.
- Backup-и каталоги frontend, ки FastAPI барои `/` истифода мебарад:
  `/var/www/dcn709/data/donatshop/frontend/dist.backup-20261231204826`.
- Дар live-и `/` ва `/index.html` ҳоло `assets/index-bqyV8GBa.js` истифода мешавад;
  `/version.json` ҳамин build-ро бармегардонад.
- `/` → HTTP 200, `/api/health` → HTTP 200, asset-и вуҷуднадошта → HTTP 404.
- Санҷиши bundle-и live marker-ҳои build-specific, `SKIP_WAITING` ва
  `controllerchange`-ро тасдиқ кард.
- `sw.js` дар nginx ҳоло `max-age=86400` дорад. Сабти барнома `updateViaCache: "none"`
  истифода мебарад, бинобар ин навсозии service worker аз cache-и HTTP вобаста нест;
  барои ҳифзи иловагӣ администратори сервер бояд қоидаи `Cache-Control: no-cache`
  аз `frontend/nginx.conf`-ро дар nginx фаъол кунад.
