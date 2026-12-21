# Танзими GitHub OAuth барои Donat.shop

Лоиҳа аз Web application flow-и ройгони GitHub OAuth App истифода мебарад. Барои ин
GitHub Pro ё ягон обунаи пулакӣ лозим нест.

## Сохтани OAuth App

1. Ба GitHub дароед: `Settings` → `Developer settings` → `OAuth Apps` → `New OAuth App`.
2. Формаро чунин пур кунед:

```text
Application name: Donat.shop
Homepage URL: https://dcn709.dcn.tj
Application description: Donat.shop account sign-in
Authorization callback URL: https://dcn709.dcn.tj/api/auth/github/callback
```

3. `Register application`-ро пахш кунед.
4. `Client ID`-ро нусха гиред ва дар backend гузоред.
5. `Generate a new client secret`-ро пахш кунед. Secret-ро танҳо дар `backend/.env`
   нигоҳ доред; ба frontend, Git ва чат нафиристед.

## Танзими backend

```env
AUTH_PUBLIC_BASE_URL=https://dcn709.dcn.tj
GITHUB_CLIENT_ID=<Client ID>
GITHUB_CLIENT_SECRET=<Client Secret>
GITHUB_REDIRECT_URI=https://dcn709.dcn.tj/api/auth/github/callback
```

Пас аз тағйири `.env` backend-ро restart кунед. Frontend танҳо ба
`/api/auth/github/start` мегузарад ва Client Secret-ро намебинад.

## Амнияти ҷараён

- `state` бо имзои сервер сохта шуда, дар HttpOnly cookie барои 10 дақиқа нигоҳ дошта
  мешавад ва дар callback яккарата муқоиса/нест мешавад.
- Code танҳо дар backend ба `https://github.com/login/oauth/access_token` иваз мешавад.
- Scope-ҳо танҳо `read:user user:email` мебошанд.
- Email танҳо аз рӯйхати GitHub бо `primary=true` ва `verified=true` қабул мешавад.
- GitHub `id`, `login`, `name` ва `avatar_url` гирифта мешаванд; `id` дар
  `auth_identities`, номи корбар ва avatar дар профили корбар нигоҳ дошта мешаванд.
- Бекоркунӣ, state-и нодуруст ва хатои API ба `/login?error=github` мераванд.

Манбаъҳои расмӣ:

- https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps
- https://docs.github.com/en/rest/users/emails
- https://docs.github.com/en/rest/users/users
