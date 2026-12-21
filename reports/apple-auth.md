# Ҳисоботи иловаи Sign in with Apple

## Амалӣ шуд

- Тугмаи `Continue with Apple` баъд аз GitHub ва пеш аз Email илова шуд.
- Нишони Apple ҳамчун SVG-и маҳаллӣ дар `frontend/public/assets/brands/apple.svg` ҷойгир
  шуд; тугма бо дигар provider-ҳо як андоза ва як тарҳи Login дорад.
- Backend route-ҳои `GET /api/auth/apple/start` ва `GET/POST /api/auth/apple/callback`
  илова шуданд.
- Authorization Code Flow бо `state`, `nonce`, PKCE (`S256`) ва `response_mode=form_post`
  истифода мешавад.
- `client_secret` дар backend динамикӣ бо ES256 аз `.p8` месозад ё аз
  `APPLE_CLIENT_SECRET` мехонад; frontend ба калид дастрасӣ надорад.
- Code ба `https://appleid.apple.com/auth/token` иваз мешавад.
- ID Token аз JWKS-и Apple бо санҷиши имзо, `iss`, `aud`, `exp` ва `nonce` санҷида мешавад.
- `_provider_user` identity-и мавҷударо аз рӯйи `provider_user_id` меёбад; барои вуруди аввал
  корбар ва `AuthIdentity(provider="apple")` сохта мешавад.
- `Last used` барои `apple` дар `localStorage` кор мекунад.
- Ҳангоми бекоркунӣ ё хатогӣ callback ба `/login?error=apple` мегузарад; JSON-и техникӣ ба
  корбар нишон дода намешавад.

## Танзимоти ҳатмӣ аз Apple Developer

Дар `backend/.env` ин арзишҳоро бо маълумоти воқеии Apple пур кардан лозим аст:

```env
APPLE_CLIENT_ID=<Services ID>
APPLE_TEAM_ID=<Team ID>
APPLE_KEY_ID=<Key ID>
APPLE_PRIVATE_KEY=-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----
APPLE_REDIRECT_URI=https://dcn709.dcn.tj/api/auth/apple/callback
```

Дар Apple Developer барои ҳамон Services ID домени `dcn709.dcn.tj` ва Return URL-и болоиро
сабт кунед. Бе ин credential-ҳо тугма қасдан ба хатои фаҳмо бармегардад; авторизатсияи
қалбакӣ истифода нашудааст.

## Санҷиш

- `python -m compileall -q backend/app` — гузашт.
- `npm run build` — гузашт.
- `npm test -- --runInBand` — 3/3 гузашт.
- Тести воқеии Apple ID то ворид шудани credential-ҳои Apple иҷро карда намешавад.

## Манбаъҳои расмӣ

- https://developer.apple.com/documentation/signinwithapplerestapi/request-an-authorization-to-the-sign-in-with-apple-server
- https://developer.apple.com/documentation/signinwithapple/verifying-a-user
- https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple/
