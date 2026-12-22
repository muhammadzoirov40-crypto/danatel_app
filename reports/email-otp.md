# Ҳисоботи OTP-и email

## Вазъият

Кор дар branch-и `feature/email-otp` иҷро шуд. Пеш аз тағйирот commit-и backup
`fb255740` сохта шуд. Ба production deploy карда нашуд.

## Чӣ сохта шуд

- Коди 6-рақама бо `secrets.randbelow()` сохта мешавад; сифрҳои аввал нигоҳ дошта
  мешаванд.
- Дар база танҳо HMAC-и код бо `AUTH_EMAIL_CODE_SECRET`/`SECRET_KEY` нигоҳ дошта
  мешавад. Худи код ба база ё log навишта намешавад.
- Муҳлати код 10 дақиқа, яккарата ва бо constant-time `hmac.compare_digest` санҷида
  мешавад.
- Пас аз 5 коди нодуруст email 15 дақиқа баста мешавад; дар ин муддат дархости коди
  нав ҳам баста аст.
- Дархости нав пешинаашро бо интихоби охирин challenge беэътибор мекунад.
- Challenge-и пешина пеш аз сохтани challenge-и нав `used=True` мешавад; агар фиристодани
  коди нав ноком шавад ҳам, коди кӯҳна дубора фаъол намешавад.
- Лимитҳо: 5 дархост дар як соат барои email, 30 дархост дар як соат барои IP ва
  60 сония байни resend.
- Ҷавоби request барои корбари мавҷуд ва нав яксон аст.
- SMTP дар `run_in_threadpool` иҷро мешавад, timeout 15 сония дорад ва то 3 маротиба
  кӯшиш мекунад. Агар фиристодан ноком шавад, challenge пок карда мешавад, то лимит
  беҳуда пур нашавад.

## Хидмати почта ва муҳит

Хидмати мавҷудаи SMTP нигоҳ дошта шуд; провайдери API-и нав илова нашуд. Номҳои
тағйирёбандаҳои `.env`:

```text
SMTP_HOST
SMTP_PORT
SMTP_USERNAME
SMTP_PASSWORD
SMTP_FROM_EMAIL
SMTP_FROM_NAME
AUTH_PUBLIC_BASE_URL
FRONTEND_URL
TEST_EMAIL
```

`SMTP_PASSWORD` ва дигар сиррҳо ба Git дохил намешаванд. `TEST_EMAIL` ихтиёрӣ аст ва
дар муҳити маҳаллӣ барои санҷиши воқеӣ гузошта мешавад.

## Шаблон ва дизайн

- `backend/app/templates/email/otp.html` — table layout, inline styles, responsive,
  fallback барои тасвир, code-cell-ҳои алоҳида ва `prefers-color-scheme: dark`.
- `backend/app/templates/email/otp.txt` — нусхаи plain-text бо ҳамон маъно ва коди
  пайдарпай.
- `backend/app/i18n/email.py` — матнҳои `tj`, `ru`, `en`, `uz`.
- Логотип аз `AUTH_PUBLIC_BASE_URL/icons/donatshop-logo.png` бо HTTPS истифода мешавад;
  агар URL набошад, номи матнии `Donatshop` нишон дода мешавад.
- Код дар HTML ҳамчун `aria-label` ва матни пайдарпай ҳам ҳаст, то нусхабардорӣ ва
  хондан бе CSS/тасвир кор кунад.

## Пешнамоиш

Дар `development`, `test`, `dev` ё `local`:

```text
GET /api/auth/dev/email/otp-preview?language=tj
```

Пешнамоиш коди `123456`-ро нишон медиҳад ва email намефиристад. Дар production ин
endpoint бо `404` пӯшида мешавад.

## Файлҳои тағйирёфта

- `backend/app/services/email_service.py`
- `backend/app/routers/auth_unified.py`
- `backend/app/schemas/__init__.py`
- `backend/app/config.py`
- `backend/app/i18n/email.py`
- `backend/app/templates/email/otp.html`
- `backend/app/templates/email/otp.txt`
- `frontend/src/api/client.ts`
- `frontend/src/pages/Login.tsx`
- `backend/tests/test_email_otp.py`
- `docs/email-setup.md`
- `.env.example`

## Санҷишҳо

- `python -m compileall -q backend/app backend/tests/test_email_otp.py` — гузашт.
- `pytest -q backend/tests/test_email_otp.py` — **10 passed**; як warning-и мавҷудаи
  `httpx`/`starlette` боқӣ монд.
- `npm.cmd --prefix frontend test -- --runInBand` — **3 passed**.
- `npm.cmd --prefix frontend run build` — build бо муваффақият анҷом ёфт.
- Санҷида шуд: қабулкунандаи динамикӣ, HTML + text/plain, retry-и SMTP, resend-и
  60-сония, лимити соатӣ, expiry, 5 кӯшиши нодуруст, lock ва истифодаи яккарата.
- Скриншоти почта дар ин муҳит гирифта нашуд, зеро browser/headless runner насб нест;
  барои он endpoint-и preview тайёр аст.

## Корҳои боқимонда барои deploy

1. Дар панели провайдери почта доменро тасдиқ кунед.
2. Record-ҳои SPF, DKIM ва DMARC-ро танҳо аз ҳамон панел гирифта, ба DNS гузоред;
   қиматҳои record-ро аз худ ихтироъ накунед.
3. Дар `.env` ҳамаи `SMTP_*`, `AUTH_PUBLIC_BASE_URL` ва `FRONTEND_URL`-ро пур кунед.
4. Бо email-и худ санҷиши воқеӣ гузаронед ва Spam/Promotions-ро низ санҷед.

## Допущения

- SMTP-и мавҷуда ҳамчун провайдери содда ва дастрас интихоб шуд; API-и Resend,
  SendGrid ё Mailgun бе credential-и алоҳида илова нашуд.
- Барои email-и корбари нав забони фиристодан аз `language` ё `Accept-Language` гирифта
  мешавад; агар муайян нашавад, `tj` истифода мешавад.
- Додаҳо, нархҳо, SKU, фармоишҳо, пардохт ва баланс тағйир дода нашуданд.
