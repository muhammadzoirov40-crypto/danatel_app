# Аудити аутентификатсия

Санаи санҷиш: 2026-12-21. Аудит дар branch-и `feature/auth-simplify` иҷро шуд.

## Ҳолати пешина

| Усул | Ҷойи истифода | Шумори сабтҳо дар snapshot |
|---|---|---:|
| Телефон + password | `frontend/src/pages/Login.tsx`, `backend/app/routers/auth.py` (`/api/auth/login`) | 8 корбар бо phone, 9 бо `password_hash` |
| Телефон + password барои бақайдгирӣ | ҳамон экран (`?register=1`), `/api/auth/register` | 9 корбар бо `password_hash` |
| Telegram ID-и бот | `backend/app/bot/bot.py` ва `users.telegram_id` | 0 сабти Telegram ID дар DB-и локалӣ |
| Email | майдони `users.email`, асосан барои огоҳинома | 0 сабт |
| Google / GitHub / Telegram Login Widget | дар frontend/backend-и ҷорӣ ёфт нашуд | 0 |
| SMS, Facebook, magic-link | дар frontend/backend-и ҷорӣ ёфт нашуд | 0 |

Дар UI-и пешина ду ҳолат (Login/Register), phone selector, password, full name ва
referral code нишон дода мешуданд. Ин бо талаботи Login-и ягона мухолиф буд. Backend
ҳам `/api/auth/login`, `/api/auth/register` ва `/api/auth/password/change`-ро барои
password нигоҳ медошт. Admin LoginGate низ phone/password истифода мебурд.

## Ҳифзи маълумот

Snapshot-и сохторӣ дар `reports/auth-db-schema.md` аст. Дар DB-и локалии snapshot:

- users: 10, admins: 1;
- orders: 11;
- balance_transactions: 13;
- users бо email: 0; users бо password hash: 9.

Ҳеҷ email, phone, token, password ё маълумоти шахсӣ ба гузориш дохил нашудааст.
Ҳамаи migration-ҳои нав additive мебошанд: users, orders, balances ва roles нест карда
намешаванд.

## Нақшаи нав

`email_login_challenges` танҳо hash-и коди 6-рақамаро нигоҳ медорад (TTL 10 дақиқа,
5 кӯшиш, lock 15 дақиқа, rate limit 5 дар як соат барои email ва IP). `auth_identities`
пайвасти provider-и тасдиқшуда ба ҳамон user-ро нигоҳ медорад. Password ва phone дигар
дар Login UI истифода намешаванд; endpoint-и кӯҳна баъди фаъол шудани feature бо
`410 auth_method_disabled` баста мешавад. Барои бот ва order/payment маълумоти мавҷуда
тағйир дода намешавад.

## Допущения

1. SMTP-и мавҷуда (`app/services/email_service.py`) ҳамчун канали email истифода мешавад.
2. OAuth танҳо ҳангоми пур будани env-и provider фаъол мешавад; бе client secret
   redirect endpoint хато медиҳад ва ба provider маълумоти сохта фиристода намешавад.
3. Барои корбарони кӯҳна email identity танҳо баъди тасдиқи email сохта мешавад.
4. Telegram Login Widget ва Mini App ҳарду server-side signature санҷида мешаванд;
   маълумоти unsigned аз client қабул намешавад.

## Навсозии frontend

Login бо фонҳои оригиналии CSS/SVG-и кайҳонӣ, тугмаҳои provider дар сутуни марказии
то 420px ва bottom sheet-и email-code нав карда шуд. Нишонаҳои Google, Telegram ва
GitHub локалӣ дар `frontend/public/assets/brands/` нигоҳ дошта мешаванд. `Last used`
танҳо номи provider-ро дар `localStorage` нигоҳ медорад; маълумоти корбар сабт намешавад.

`/privacy` ва `/terms` ҳамчун саҳифаҳои placeholder илова шуданд. Матни онҳо бояд пеш
аз нашри production аз ҷониби ҳуқуқшинос санҷида ва тасдиқ шавад.
