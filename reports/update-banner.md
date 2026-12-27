# Аудит и исправление баннера обновления

## Причина

- `frontend/src/components/UpdateToast.tsx` сравнивал только HTML, не использовал
  `registration.waiting`, не посылал waiting worker сообщение `SKIP_WAITING` и не
  слушал `controllerchange`.
- Кнопка вызывала только `window.location.reload()`. Поэтому service worker мог
  остаться waiting, а reload возвращал ту же версию.
- Service worker имел `skipWaiting()` внутри `install`, из-за чего предсказуемого
  состояния waiting не было.
- Версия проверялась по HTML без отдельного `/version.json`; server/CDN cache для
  `sw.js`, HTML и version-файла явно не был описан.
- Баннер содержал spinner постоянно, показывал текст «саҳифа нав мешавад» до клика
  и автоматически перезагружал страницу через таймер.

## Что сделано

- Добавлен `UpdateToastV2`: проверка `/version.json` с `cache: no-store`, период 10
  минут, `visibilitychange` и `online`.
- Добавлен единый flow: waiting worker → `SKIP_WAITING` → `controllerchange` → один
  reload с флагом `sessionStorage`.
- При отсутствии service worker используется обычный `location.reload()`.
- Автоматическая перезагрузка во время заказа, формы, открытой шторки или активного
  поля блокируется; показывается состояние ошибки/повторной попытки.
- Баннер появляется только при отличии build-хеша; на первом открытии без новой версии
  он не показывается.
- Кнопка закрытия скрывает баннер на текущую сессию. `Esc` также закрывает его.
- Spinner крутится только во время применения. Добавлена доступная стеклянная карточка
  с safe-area и отступом над нижней навигацией.
- Service worker теперь ждёт до `SKIP_WAITING`, удаляет старые cache при activate и
  использует cache name `donatshop-v45`.
- Vite после build создаёт `dist/version.json` из имени entry-бандла.

## Изменённые файлы

- `frontend/src/components/UpdateToastV2.tsx`
- `frontend/src/App.tsx`
- `frontend/public/sw.js`
- `frontend/public/version.json`
- `frontend/vite.config.ts`
- `frontend/src/i18n/index.ts`
- `docs/deploy-notes.md`

## Проверка

После доработки `UpdateToastV2` добавлена защита от повторного применения в одной вкладке: `SKIP_WAITING` автоматически отправляется только при новом открытии сессии, если баннер уже был показан раньше. Fallback без service worker также использует одноразовый `reloadOnce()`.

Проверены статически: регистрация SW с `updateViaCache: "none"`, `SKIP_WAITING`,
`controllerchange`, защита session reload, no-store для version fetch и safe-area.
Реальный сценарий двух последовательных production-сборок, скриншоты и DevTools
проверка в этой ветке ещё не выполнены. Production deploy запрещён условиями задачи.

## Что нужно сделать на сервере

Применить правила из `docs/deploy-notes.md` для nginx/CDN и проверить заголовки `sw.js`,
`index.html`, `version.json` через `curl -I`. Хешированные `assets/` должны иметь
`immutable`.

Дополнительная проверка live 27.12.2026 выявила, что production всё ещё отдаёт старый `donatshop-v44`, `sw.js` имеет `Cache-Control: max-age=86400`, а `/version.json` отвечает `404`. В source добавлен `donatshop-v46`, timeout навигации 8 секунд и timeout проверки версии 5 секунд. Для фактического исправления live-сайта нужно развернуть этот build и применить заголовки из `docs/deploy-notes.md`.
