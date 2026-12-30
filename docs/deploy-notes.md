# Инструкция публикации исправления загрузки

Эта ветка не деплоится автоматически. Перед production обязательно сделать резервную копию текущего `dist`.

## Правильный порядок

1. Собрать frontend (`npm ci`, затем `npm run build`).
2. Загрузить **новые и хешированные файлы из `frontend/dist/assets/`**, не удаляя минимум 2–3 предыдущих набора.
3. После этого заменить `frontend/dist/index.html`, `sw.js`, `version.json` и manifest-файлы.
4. Перечитать конфигурацию nginx и проверить `nginx -t`, затем выполнить reload. Не использовать очистку всех пользовательских данных.
5. Если есть CDN, выполнить purge только для `/`, `/index.html`, `/sw.js`, `/version.json`, `/manifest.json`, `/manifest.webmanifest`. Hashed `/assets/*` не нужно purge-ить.

## Обязательные заголовки

```text
curl -I https://dcn709.dcn.tj/index.html
curl -I https://dcn709.dcn.tj/sw.js
curl -I https://dcn709.dcn.tj/version.json
curl -I https://dcn709.dcn.tj/assets/<актуальный-файл>.js
curl -I https://dcn709.dcn.tj/assets/not-existing.js
```

Ожидается:

- `index.html`, `sw.js`, `version.json`: `Cache-Control: no-store` или `no-cache, must-revalidate`;
- hashed assets: `Cache-Control: public, max-age=31536000, immutable`;
- несуществующий asset: HTTP `404`, не HTML с HTTP `200`;
- navigation route вроде `/game/free-fire`: может получать `index.html`, но `/assets/*` никогда не должен получать SPA fallback.

## Проверка старой вкладки

Открыть сайт до публикации, опубликовать новую сборку, обновить старую вкладку и убедиться, что новый `index.html` и его assets загружаются без ручной очистки. При отказе entry должен произойти только один recovery reload. При необходимости kill-switch: открыть `/sw.js?kill=1`, после чего проверить, что регистрации и Cache Storage удалены.
