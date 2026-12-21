# Танзими Sign in with Apple

Backend ҷараёни воқеии Authorization Code-ро истифода мебарад: `state`, `nonce`, PKCE,
`response_mode=form_post`, мубодилаи code дар `https://appleid.apple.com/auth/token`
ва санҷиши имзои ID Token аз JWKS-и Apple. Калидҳои махфӣ танҳо дар `backend/.env`
мемонанд.

Callback-и production:

```text
https://dcn709.dcn.tj/api/auth/apple/callback
```

Дар Apple Developer:

1. `Certificates, Identifiers & Profiles` → `Identifiers` → `+` → `Services IDs` созед.
2. Барои Service ID қобилияти `Sign in with Apple`-ро фаъол кунед.
3. Дар `Configure` домени `dcn709.dcn.tj` ва Return URL-и болоиро илова кунед.
4. Дар `Keys` калиди нав созед, `Sign in with Apple`-ро фаъол кунед ва файли `.p8`-ро
   як бор зеркашӣ кунед. `Team ID`, `Key ID` ва `Services ID`-ро нигоҳ доред.
5. Дар `backend/.env` инҳоро пур карда, service-ро restart кунед:

```env
APPLE_CLIENT_ID=com.example.donatshop.web
APPLE_TEAM_ID=TEAM_ID
APPLE_KEY_ID=KEY_ID
APPLE_PRIVATE_KEY=-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----
APPLE_REDIRECT_URI=https://dcn709.dcn.tj/api/auth/apple/callback
```

Ба ҷойи `APPLE_PRIVATE_KEY` метавонед `APPLE_CLIENT_SECRET`-и бо ES256 сохташударо гузоред.
Frontend калидҳоро намебинад. Агар танзимот пур набошад, тугма ба Login бо паёми фаҳмо
бармегардад ва авторизатсияи қалбакӣ иҷро намешавад.

Манбаъҳои расмӣ:

- https://developer.apple.com/documentation/signinwithapplerestapi/request-an-authorization-to-the-sign-in-with-apple-server
- https://developer.apple.com/documentation/signinwithapple/verifying-a-user
- https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple/
