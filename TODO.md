# TODO — кори мустақилонаи `feature/autonomous-20-functions`

1. **Тестҳои кӯҳнаи auth-ро навсозӣ кардан.** Қисми зиёди `backend/tests/` ҳоло
   `/api/auth/register` ва `/api/auth/login` бо phone/password-ро мехонад. Ин
   endpoint-ҳо дар лоиҳа қасдан `410 auth_method_disabled` бармегардонанд, зеро
   Login-и ягонаи Email OTP/OAuth фаъол аст. Тестҳо бояд ба `/api/auth/unified/*`
   ва mock-и провайдерҳо гузаронда шаванд; auth-и паролӣ барқарор нашавад.
2. **Санҷиши воқеии провайдерҳо.** Барои probe-и FireLoot, ALU, Leak Studio ва
   DC Wallet credential-и sandbox ва endpoint-и mock лозим аст. Дар ин давр
   бо сабаби маҳдудияти қатъӣ танҳо ҳолати конфигуратсия санҷида шуд; ба API-и
   воқеӣ дархост нафиристода шуд.
3. **SMTP/OAuth end-to-end.** Барои санҷиши пурраи Email OTP, Google, Telegram ва
   GitHub credential-и тестӣ лозим аст. Калид ё маълумоти шахсӣ талаб карда
   намешавад; ин санҷиш дар production иҷро нашуд.
4. **Санҷиши визуалӣ.** Скриншотҳои DevTools дар 320/375/390/430/768/1440px
   ва санҷиши retina дар ин муҳит иҷро нашуд; барои ин browser automation лозим аст.
5. **Мониторинги беруна.** `X-Request-ID` ва `ErrorBoundary` омодаанд, аммо
   Sentry/хидмати беруна пайваст нест. Пеш аз пайваст кардан сиёсати махфият,
   sampling ва нигоҳдории log-ҳоро тасдиқ кунед.
6. **Migration.** Барои тағйироти ин branch migration зарур нест: сутуни
   `orders.client_token` аллакай `UNIQUE` ва indexed аст. Ягон migration ба
   базаи воқеӣ иҷро карда нашуд.
