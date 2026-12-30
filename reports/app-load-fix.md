# Исправление сбоя загрузки приложения

Дата: 31.12.2026  
Branch: `fix/app-load-failure`  
Production deploy: **выполнен после явного подтверждения пользователя 31.12.2026**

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
| Боевой `curl -I` | PASS с ограничением | с сервера: index/entry/CSS/SW/version отвечают; cache headers требуют root-настройки nginx |
| Реальный Slow 3G/PWA/DevTools screenshot | BLOCKED | в среде нет браузерного DevTools/эмулятора |

## Результат live deploy

- Document root: `/var/www/dcn709/data/www/dcn709.dcn.tj`.
- Branch/commit на сервере: `fix/app-load-failure` / `7c01cdeb`.
- Backup создан: `/var/www/dcn709/data/www/dcn709.dcn.tj.backup-20261230152248`.
- Новый `index.html` ссылается на `index-jt5vpmbj.js` и `index-D9fqoV1f.css`; оба ответа `200 OK`.
- Старый `index-tKGuqGj-.js` также отдаётся `200 OK`, потому что старые assets сохранены для открытых вкладок.
- Несуществующий `/assets/not-existing-app-load-test.js` отдаёт настоящий `404`.
- `/api/health` отвечает `200`.

## Что осталось

Активный nginx на сервере отдаёт `Cache-Control: max-age=86400` для `sw.js` и hashed assets; для `index.html` no-cache явно не установлен. Repository-конфигурация исправлена в `frontend/nginx.conf`, но пользователь `dcn709` не входит в `sudoers`, поэтому reload nginx из этой сессии невозможен. Администратор сервера должен применить конфигурацию с правами root и выполнить `nginx -t && systemctl reload nginx`. Точная инструкция — `docs/deploy-notes.md`.
