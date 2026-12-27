# Заметки для deployment

Для корректной работы обновления PWA сервер/CDN должен выставлять:

```nginx
location = /sw.js { add_header Cache-Control "no-cache, no-store, must-revalidate" always; }
location = /index.html { add_header Cache-Control "no-cache, no-store, must-revalidate" always; }
location = /version.json { add_header Cache-Control "no-cache, no-store, must-revalidate" always; }
location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable" always; }
```

Хешированные файлы в `assets/` можно кэшировать надолго, потому что их имя меняется при
каждой сборке. `index.html`, `sw.js` и `version.json` нельзя отдавать из старого CDN
кэша. После изменения nginx/CDN проверьте `curl -I https://<домен>/sw.js` и убедитесь,
что `Cache-Control` содержит `no-cache` или `no-store`.

В текущем проекте `version.json` создаётся Vite-плагином из имени entry-бандла. Его
содержимое не содержит секретов.
