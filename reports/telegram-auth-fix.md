# Ҳисоботи ислоҳи вуруди Telegram

Санаи санҷиш: 2026-12-21

## Сабаби хатогӣ

Frontend натиҷаи Telegram Login Widget-ро дар fragment-и URL бо номи `tgAuthResult`
мегирифт. Fragment ба HTTP-сервер фиристода намешавад. Дар айни замон route-и умумии
`GET /api/auth/{provider}/callback` пеш аз route-и Telegram меомад ва барои
`/api/auth/telegram/callback` параметрҳои `code` ва `state` талаб мекард. Аз ин сабаб
сервер ба ҷойи идомаи вуруд хатои JSON-и `Field required` бармегардонд.

## Ҷараёни ягонаи нав

Лоиҳа варианти Telegram Login Widget-ро истифода мебарад:

1. `GET /api/auth/telegram/start` `state`-и тасодуфии криптографӣ месозад, онро дар
   HttpOnly cookie барои 10 дақиқа нигоҳ медорад ва ба `oauth.telegram.org` равона мекунад.
2. Telegram ба `https://dcn709.dcn.tj/auth/telegram/callback?state=...#tgAuthResult=...`
   бармегардонад.
3. `TelegramCallback.tsx` fragment-ро фавран бо `history.replaceState` нест мекунад,
   онро log ё analytics намефиристад, JSON-ро мехонад ва `state`-ро ба
   `POST /api/auth/telegram` мефиристад.
4. Backend `state`-ро бо cookie муқоиса карда, cookie-ро яккарата нест мекунад;
   баъд имзои Telegram, `auth_date` (то 5 дақиқа) ва replay protection-и мавҷударо
   месанҷад ва сессия месозад.
5. Ҳангоми хатогӣ корбар ба `/login?error=telegram` меравад ва паёми фаҳмо мебинад.

Вуруди Telegram Mini App бо `init_data` бетағйир мондааст: он signature-и худро дар
backend месанҷад ва `state`-и Widget ба он татбиқ намешавад.

## Файлҳои тағйирёфта

- `backend/app/routers/auth_unified.py` — тартиби route-ҳо, state cookie ва callback-и
  бехатар.
- `frontend/src/pages/TelegramCallback.tsx` — коркарди fragment ва фиристодани state.
- `frontend/src/api/client.ts` — методи `telegramWidgetLogin`.
- `frontend/src/App.tsx` — route-и frontend callback.
- `frontend/src/pages/Login.tsx` — паёми хатои одамфаҳм.
- `docs/auth-setup.md`, `.env.example` — redirect URI ва дастури BotFather.

## Санҷиши воқеӣ

- `python -m compileall -q backend/app` — гузашт.
- `npm run build` — гузашт (Vite, 2079 module).
- `npm test -- --runInBand` — 3/3 тест гузашт.
- `GET /api/health` дар production — `200`.
- `GET /api/auth/telegram/start` — `307` ба Telegram бо `return_to` ва `state`.
- `GET /api/auth/telegram/callback` бе fragment — `307` ба `/login?error=telegram`, дигар
  хатои JSON-и `code/state` нест.
- `danatel.service` — `active (running)`.

Скриншоти автоматии browser дар ин муҳит дастрас набуд; санҷиши ниҳоии пахши тугма ва
тасдиқи Telegram бояд дар браузер иҷро шавад. Домен `dcn709.dcn.tj` дар BotFather бо
`/setdomain` сабт шудааст.
