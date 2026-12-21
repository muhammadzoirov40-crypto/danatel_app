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

## Эзоҳи амниятӣ

`Client Secret`, SMTP password ва дигар secret-ҳоро дар Git ё чат нагузоред.
Баъди илова кардани онҳо service-ро restart карда, `GET /api/health` ва login-и
Google-ро санҷед.
