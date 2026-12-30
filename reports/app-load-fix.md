# Исправление сбоя загрузки приложения

Дата: 31.12.2026  
Branch: `fix/app-load-failure`  
Production deploy: **не выполнялся**

## Что исправлено

1. Добавлен `frontend/src/utils/assetRecovery.ts`: одноразовая очистка Cache Storage и регистраций SW с флагом в `sessionStorage`, cache-busting URL и защитой от бесконечной перезагрузки.
2. В ранний shell `frontend/index.html` добавлен recovery до загрузки React: ошибки module script, stylesheet и dynamic import очищают кэш и делают одну перезагрузку. Кнопка «Аз нав кӯшиш кунед» теперь реально делает recovery; добавлена «Тоза кардани кэш».
3. `StartupScreen` получил две рабочие кнопки восстановления.
4. `retryImport` обрабатывает `vite:preloadError` и `unhandledrejection` для `ChunkLoadError`/dynamic import; после успешного запуска recovery-флаг удаляется.
5. Регистрация SW унифицирована на `sw.js?rev=48`.
6. `frontend/public/sw.js` обновлён до bounded cache `donatshop-v49`: свежий network-first для HTML/version/manifest, очистка старых кэшей при activate, kill-switch `sw.js?kill=1` и сообщение `DISABLE_SW`.
7. `frontend/nginx.conf` получил no-cache правила для `/sw.js`, `/version.json`, manifest; `/assets/*` по-прежнему отдаётся через `try_files ... =404`, без SPA fallback.

## Проверки

| Проверка | Результат | Доказательство |
|---|---|---|
| TypeScript + Vite build | PASS | `npm.cmd run build`; 2446 модулей, `✓ built in 33.23s` |
| Frontend tests | PASS | `npm.cmd test`; 3/3 теста прошли |
| Hash assets в текущем build | PASS | `dist/index.html` ссылается на реально созданный `index-CLpH1_Y8.js` и `index-D9fqoV1f.css` |
| `/assets/*` настоящий 404 | PASS по конфигу | `location ^~ /assets/` + `try_files $uri =404` |
| Боевой `curl -I` | BLOCKED | сеть sandbox не подключилась к `dcn709.dcn.tj:443`; production не трогался |
| Реальный Slow 3G/PWA/DevTools screenshot | BLOCKED | в среде нет браузерного DevTools/эмулятора |

## Что осталось

Нужна проверка на сервере после ручной публикации по инструкции `docs/deploy-notes.md`: заголовки, реальный список `assets`, очистка CDN и сценарий старой вкладки.
