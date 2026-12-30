# Pull-to-refresh мобильной версии Donatshop

## Объём и ограничения

Работа выполнена в ветке `feature/pull-to-refresh`. Production не развёртывался.
Цены, SKU, названия товаров, API поставщиков, заказы, оплата и баланс не изменялись.

## Что было изучено

- Проект использует React + TypeScript + Vite (`frontend/`).
- Корневой layout находится в `frontend/src/App.tsx`. Основной scroll-контейнер — окно
  браузера (`window`/`document.scrollingElement`), отдельного общего внутреннего
  scroll-контейнера у клиентской части нет.
- Мобильная верхняя панель имеет высоту `h-14` (56 px), поэтому индикатор получает
  `topOffset=56`. Нижняя навигация остаётся фиксированной, а индикатор имеет `z-index:50`
  и не перекрывает модальные окна (`z-index` модалок выше).
- Данные экранов загружаются существующими методами `api.games`, `api.game`,
  `api.myOrders`, `refreshUser`, `loadCoins`; новые API-методы и новые эндпоинты не добавлялись.
- `UpdateToastV2` уже регистрирует `/sw.js`, поддерживает `SKIP_WAITING` и
  `controllerchange`. В `public/sw.js` обработчик `SKIP_WAITING` и `clients.claim()` уже
  присутствуют.
- В `MyOrders` до этой задачи существовал отдельный touch-handler. Он удалён, чтобы не
  было двух конкурирующих pull-to-refresh-механизмов.

## Реализовано

### Новые файлы

- `frontend/src/components/pull/ptr.ts` — независимый touch-механизм без зависимостей:
  12 SVG-штрихов, порог 70 px, ограничение растягивания 120 px, таймаут 15 секунд,
  `prefers-reduced-motion`, `touchcancel`, постоянная блокировка повторного запуска.
- `frontend/src/components/pull/ptr.css` — индикатор, `overscroll-behavior-y: contain`,
  safe-area и светлая/тёмная тема.
- `frontend/src/components/pull/PullToRefresh.tsx` — React-обёртка с актуальными callback-
  ref, отключением при открытом `role="dialog"` или `[data-ptr-disabled]`.

### Подключение экранов

- `frontend/src/App.tsx`: общий компонент подключён вокруг `main`; для `/login` и
  `/order/:id` pull отключён. Событие `donatshop:refresh` собирает refresh-обещания
  текущего экрана. Если waiting service worker есть, отправляется `SKIP_WAITING`, затем
  выполняется один reload с защитой `sessionStorage` (`donatshop:update-reload`).
- `frontend/src/pages/Home.tsx`: повторная загрузка игр и отзывов с обновлением существующего
  кэша.
- `frontend/src/pages/GameDetail.tsx`: повторная загрузка текущей игры по `slug`.
- `frontend/src/pages/MyOrders.tsx`: повторная загрузка заказов; ошибка пробрасывается в
  общий обработчик для мягкого уведомления.
- `frontend/src/pages/Profile.tsx`: обновление пользователя и баланса; добавлена доступная
  кнопка `Навсозӣ` как альтернатива жесту.
- `frontend/src/pages/admin/Admin.tsx`: pull вызывает существующий `handleRefresh`,
  поэтому обновляются текущие данные админки без изменения API.
- `frontend/src/components/PromoCarousel.tsx` и `frontend/src/components/OrderForm.tsx`:
  горизонтальные карусели и tablist помечены `data-ptr-ignore`.

## Защиты и поведение

- Жест начинается только при `scrollTop === 0`, движении вниз и вертикальном направлении.
- Не срабатывает на `input`, `textarea`, `select`, `contenteditable`, диалогах, модалках,
  платёжном экране, логине и элементах с `data-ptr-ignore`.
- Новый запуск блокируется, пока текущий refresh выполняется.
- Refresh завершается через 15 секунд даже при зависшем запросе; вызывается `onError`,
  а страница возвращается в исходное положение.
- Для service worker используется существующий протокол `SKIP_WAITING`; reload защищён
  общим ключом в `sessionStorage`, чтобы не получить двойную перезагрузку вместе с
  `UpdateToastV2`.
- Индикатор не имеет фона и `pointer-events`, поэтому снег и клики страницы не блокируются.

## Самопроверка (до 5 итераций)

| Проверка | Результат | Доказательство |
|---|---|---|
| TypeScript/Vite build | PASS | `npm run build`, Vite: `✓ built in 33.39s` |
| Тесты проекта | PASS | `npm test -- --run`: 3 теста, 0 ошибок |
| Форматирование diff | PASS | `git diff --check` без вывода |
| Ниже порога refresh не запускается | PASS | `onEnd` вызывает `run()` только при `pull >= threshold` |
| Скролл ниже верха не ломается | PASS | `getTop() > 0` прекращает жест и не вызывает `preventDefault` |
| Поля/диалоги/карусели игнорируются | PASS | `BLOCKED`, `role="dialog"`, `data-ptr-ignore`; логин и заказ отключены в AppShell |
| Повторный запуск блокируется | PASS | `busy` в `ptr.ts`, удалён старый handler из `MyOrders` |
| Ошибка и таймаут | PASS по коду | `Promise.race` с 15-секундным таймером и `onError`; реальный сетевой timeout в браузере не запускался |
| Светлая/тёмная тема и safe-area | PASS по коду | CSS variables, `prefers-color-scheme`, `env(safe-area-inset-top)` |
| Кнопка ручной навсозӣ | PASS по коду | Кнопка в `Profile.tsx` вызывает тот же `refreshProfile` |
| Цены/SKU/заказы/оплата | PASS по diff | затронуты только UI-компонент, refresh-события и существующие загрузчики |
| Touch-тест на 375 px, PWA и iOS/Android | НЕ ЗАПУЩЕН | В окружении нет Playwright/Chrome automation (`@playwright` отсутствует) |
| Скриншоты/видео | НЕ СОЗДАНЫ | Нет доступного браузерного инструмента; результат не подменялся фиктивными скриншотами |

## Допущения и оставшееся

1. Экран `/orders` обновляется через `api.myOrders`, профиль — через уже существующие
   `refreshUser` и `loadCoins`; другие страницы без собственного безопасного загрузчика
   используют fallback `location.reload()`.
2. Высота мобильной шапки принята равной 56 px по текущему классу `h-14`; на desktop
   touch-жест не мешает работе, но отдельная визуальная настройка desktop не добавлялась.
3. Полную проверку жеста на физических iPhone/Android и скриншоты нужно выполнить в
   Chrome DevTools/реальном устройстве после запуска `npm run dev` или staging. Это не
   выполнялось автоматически и поэтому не объявлено PASS.
4. Build показывает существующее предупреждение Vite о крупных чанках (>500 kB); оно не
   связано с pull-to-refresh и в рамках задачи не менялось.
