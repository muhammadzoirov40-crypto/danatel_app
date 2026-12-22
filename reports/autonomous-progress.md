# Ҳисоботи такмилдиҳии мустақил

Санаи санҷиш: 23.12.2026

## Тағйироти анҷомшуда

- Сессияи корбарӣ ба `HttpOnly` cookie бо номи `danatshop_session` гузаронида шуд. `localStorage` дигар JWT-и сессияро нигоҳ намедорад.
- `Authorization` аз frontend барои сессияи асосӣ истифода намешавад; `credentials: include` истифода мешавад.
- `logout` cookie-ро аз сервер пок мекунад.
- WebSocket дигар JWT-ро дар query string қабул намекунад; танҳо cookie-и сессияро истифода мебарад. Барои пайвасти бе иҷозат handshake қабул шуда, бо `4401` баста мешавад.
- Дар production оғозёбӣ `AUTH_PUBLIC_BASE_URL` акнун ҳатман бояд `https://` бошад, то cookie-и сессия бе `Secure` тасодуфан фаъол нашавад.
- Нақши admin танҳо аз `/api/auth/me` гирифта мешавад, на аз `localStorage`.
- Telegram Login Widget callback ислоҳ шуд: fragment-и `tgAuthResult` дигар гум намешавад, ба `/auth/telegram/callback`-и frontend мегузарад ва `state`/`next` нигоҳ дошта мешаванд.
- Хатои Telegram Mini App дигар номи техникии `telegram_auth_invalid`-ро нишон намедиҳад; ба корбар паёми тарҷумашудаи фаҳмо дода мешавад.
- Матнҳои Login ва OTP ба `i18n` пайваст шуданд: номи усулҳои вуруд, email, код, timer, resend ва паёмҳои хатогӣ.
- Барои номиналҳои deal-и Blood Strike интихоби иконка илова шуд, то маҳсулоти `deal` иконкаи мувофиқ гирад.

## Санҷишҳо

- `npm.cmd --prefix frontend run build` — муваффақ.
- `npm.cmd --prefix frontend test` — 3/3 муваффақ.
- `npm.cmd --prefix frontend run check:no-emoji` — муваффақ.
- `python -m compileall -q backend/app` — муваффақ.
- `backend/tests/test_email_otp.py` — 10/10 муваффақ.
- `backend/tests/test_realtime.py -k "no_token or bad_token"` — 2/2 муваффақ.
- `backend/tests/test_telegram_callback.py` — 2/2 муваффақ.
- `git diff --check` — бе хатои формат.

## Қарзҳои санҷишӣ ва маҳдудиятҳо

- Баъзе тестҳои кӯҳнаи `backend/tests/test_auth.py` ва тестҳои вобаста ба он ҳоло ҳам login/register бо телефон ва паролро талаб мекунанд. Ин endpoint-ҳо мувофиқи сиёсати нави authentication бо `410 auth_method_disabled` баста шудаанд; тестҳо бояд ба email/OAuth нав карда шаванд.
- Санҷиши воқеии Google, GitHub, Telegram ва пардохт дар муҳити production иҷро нашуд: барои он credential ва амали беруна лозим аст.
- Санҷиши визуалӣ бо браузер дар ҳамаи андозаҳо дар ин муҳит дастрас набуд.
- `productArt` ва CSS ҳанӯз калонанд; ҷудокунии харитаи иконкаҳо ва кам кардани CSS беҳбудии навбатӣ мебошад.

## Қарорҳои эҳтиёткорона

- Production deploy иҷро нашуд.
- API, нархҳо, SKU, фармоишҳо, баланс ва маълумоти корбарон тағйир дода нашуданд.
- JWT дар fragment барои callback-ҳои кӯҳна ҳанӯз муваққатан баргардонида мешавад, аммо frontend онро нигоҳ намедорад; ин барои мутобиқат бо build-ҳои қаблӣ нигоҳ дошта шуд.
