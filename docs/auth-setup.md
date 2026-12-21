# Танзими воридшавӣ бо провайдерҳо

## Google OAuth барои production

1. Дар [Google Cloud Credentials](https://console.cloud.google.com/apis/credentials)
   `Configure consent screen`-ро кушоед. Агар Google аввал Branding талаб кунад,
   ба `Branding` гузаред, номи `Donatshop` ва email-и лоиҳаро ворид карда `Save`
   кунед.
2. `Create credentials` → `OAuth client ID` → `Application type: Web application`.
3. Номро `Donatshop Web` гузоред.
4. Дар `Authorized JavaScript origins` танҳо ин origin-ро илова кунед:

   ```text
   https://dcn709.dcn.tj
   ```

5. Дар `Authorized redirect URIs` ин суроғаи дақиқро илова кунед:

   ```text
   https://dcn709.dcn.tj/api/auth/google/callback
   ```

   Ин route аз `backend/app/routers/auth_unified.py` меояд: `GET /api/auth/{provider}/callback`.
6. `Create`-ро пахш кунед ва `Client ID` ва `Client Secret`-ро нигоҳ доред.

Дар `backend/.env`:

```env
AUTH_PUBLIC_BASE_URL=https://dcn709.dcn.tj
GOOGLE_CLIENT_ID=<client-id>
GOOGLE_CLIENT_SECRET=<client-secret>
GOOGLE_REDIRECT_URI=https://dcn709.dcn.tj/api/auth/google/callback
```

Барои local development callback чунин аст:

```text
http://localhost:8000/api/auth/google/callback
```

## Telegram Login Widget

Ин лоиҳа ҷараёни Widget-ро истифода мебарад: Telegram натиҷаи имзошударо дар
`#tgAuthResult` ба callback-и frontend мефиристад. Frontend fragment-ро фавран
аз URL тоза карда, payload-ро ба `POST /api/auth/telegram` мефиристад.

Callback-и Telegram бояд ба frontend ишора кунад:

```text
https://dcn709.dcn.tj/auth/telegram/callback
```

Дар `@BotFather` бо `/setdomain` домени `dcn709.dcn.tj`-ро пайваст кунед. Дар
`backend/.env`:

```env
TELEGRAM_LOGIN_BOT_ID=<bot-id>
TELEGRAM_LOGIN_REDIRECT_URI=https://dcn709.dcn.tj/auth/telegram/callback
```

`GET /api/auth/telegram/start` барои ҳар кӯшиши вуруд `state`-и криптографии яккарата
месозад, онро дар cookie-и HttpOnly барои 10 дақиқа нигоҳ медорад ва ба `return_to`
мефиристад. Callback-и frontend fragment-ро фавран бо `history.replaceState` тоза карда,
`tgAuthResult` ва `state`-ро ба `POST /api/auth/telegram` мефиристад. Backend аввал
`state`-ро муқоиса карда cookie-ро нест мекунад, баъд имзои Telegram, `auth_date` ва
муҳофизати такрориро месанҷад. Fragment ҳеҷ гоҳ log ё analytics намешавад.

Санҷиши имзо, `auth_date` ва replay дар backend иҷро мешавад; fragment ва
payload дар frontend log ё analytics сабт намешавад.

## Эзоҳи амниятӣ

`Client Secret`, SMTP password ва дигар secret-ҳоро дар Git ё чат нагузоред.
Баъди илова кардани онҳо service-ро restart карда, `GET /api/health` ва login-и
Google-ро санҷед.
