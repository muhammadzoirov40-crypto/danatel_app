# Танзими email-и Donatshop

## Хидмати интихобшуда

Лоиҳа SMTP-ро истифода мебарад, зеро он аллакай дар backend мавҷуд буд ва барои
OTP хидмати иловагии пулакӣ талаб намекунад. Фиристодан дар `run_in_threadpool`
иҷро мешавад, то event loop баста нашавад. Барои қатъшавии муваққатӣ то се кӯшиш
бо timeout-и 15-сония иҷро мешавад.

## Тағйирёбандаҳои муҳит

Дар `.env`-и backend арзишҳоро аз панели почтаи худ гузоред. Қиматҳои зерин танҳо
мисоланд ва сирри воқеиро ба Git commit накунед:

```dotenv
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USERNAME=noreply@example.com
SMTP_PASSWORD=<app-password-or-smtp-password>
SMTP_FROM_EMAIL=noreply@example.com
SMTP_FROM_NAME=Donatshop
AUTH_PUBLIC_BASE_URL=https://your-domain.example
FRONTEND_URL=https://your-domain.example
```

Барои Gmail бояд `SMTP_HOST`, порт, username ва App Password-ро аз танзимоти худи
Google гиред. Пароли оддии ҳисоби Google-ро истифода набаред.

## SPF, DKIM ва DMARC

1. Дар панели провайдери email доменро илова ва тасдиқ кунед.
2. Аз ҳамон панел номи пурраи DNS record-и `SPF`-ро нусхабардорӣ карда, ба DNS-и
   домен ҳамчун `TXT` гузоред. Қимати SPF-ро аз худ ихтироъ накунед.
3. Дар панели провайдер `DKIM`-ро фаъол кунед ва record-и пешниҳодшудаи `TXT` ё
   `CNAME`-ро айнан ба DNS гузоред.
4. Барои `DMARC` аввал сиёсати назоратӣ дар панели провайдер созед ва record-и
   пешниҳодшудаи он панелро истифода баред. Пас аз ҷамъ шудани ҳисобот сиёсати
   сахттарро интихоб кунед.
5. Паҳншавии DNS-ро интизор шуда, дар панели провайдер тасдиқи доменро дубора
   иҷро кунед.

Номи record, host ва value байни провайдерҳо фарқ мекунад; бинобар ин танҳо
маълумоти худи панели провайдер эътибор дорад. Барои санҷиши deliverability як
email-и тестӣ ба суроғаи худ фиристед ва натиҷаро дар `mail-tester.com` ё абзори
монанди провайдер бинед. Ин санҷишро аз ҳисоби воқеӣ иҷро кунед, на бо OTP-и
истифодабарандаи дигар.

## Пешнамоиши dev

Ҳангоми `ENVIRONMENT=development` ё `ENVIRONMENT=test` ин endpoint кор мекунад:

```text
GET /api/auth/dev/email/otp-preview?language=tj
```

Он танҳо HTML-и коди намунавии `123456`-ро нишон медиҳад ва ҳеҷ email намефиристад.
Дар production endpoint бо `404` баста аст.
