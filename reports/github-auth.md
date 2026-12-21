# Ҳисоботи GitHub OAuth

Сана: 2026-12-21

## Ислоҳҳо

- Тугмаи мавҷудаи `Continue with GitHub` нигоҳ дошта шуд; дизайн ва дигар provider-ҳо
  тағйир наёфтанд.
- Барои GitHub route-и алоҳидаи start/callback илова шуд, то хатогиҳо JSON набошанд.
- `state` бо JWT-и имзошуда ва cookie-и HttpOnly-и 10-дақиқаина яккарата санҷида мешавад.
- Authorization Code ба endpoint-и расмии GitHub иваз мешавад; Client Secret танҳо backend аст.
- Scope: `read:user user:email`.
- Аз `/user` `id`, `login`, `name`, `avatar_url` гирифта мешаванд.
- Аз `/user/emails` танҳо email-и `primary` ва `verified` қабул мешавад.
- `AuthIdentity(provider="github", provider_user_id=<GitHub id>)` аккаунтро ба GitHub ID
  мепайвандад; вуруди аввал аккаунт месозад, вуруди баъдӣ ҳамон аккаунтро мекушояд.
- `Last used` аз UI-и мавҷуда истифода мебарад.

## Чаро ҳоло production фаъол карда нашуд

Дар муҳити backend `GITHUB_CLIENT_ID` ва `GITHUB_CLIENT_SECRET`-и воқеӣ дастрас нестанд.
Код, build ва тестҳо омодаанд, аммо ман credential-и сохта истифода намекунам. Пас аз
сохтани OAuth App дар GitHub, се env-и болоиро дар сервер гузоред ва service-ро restart
кунед.

## Санҷиш

- `python -m compileall -q backend/app` — гузашт.
- `npm run build` — гузашт.
- `npm test -- --runInBand` — 3/3 гузашт.
- GitHub callback-и воқеӣ то ворид шудани Client ID/Secret санҷида намешавад.

## Манбаъҳо

- https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps
- https://docs.github.com/en/rest/users/emails
- https://docs.github.com/en/rest/users/users
