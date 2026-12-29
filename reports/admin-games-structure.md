# Реорганизация каталога админки: игры → товары → цена

Дата: 29.12.2026
Ветка: `feature/admin-games-structure`
Режим: локальная проверка на копии SQLite; production не запускался, `git push` и deploy не выполнялись.

## Безопасность и резервные материалы

- Перед изменениями создан backup-коммит: `0d24fde8 chore(backup): snapshot before admin games structure`.
- До изменений сделан только читающий дамп структуры БД: [admin-games-structure-db-schema-before.sql](admin-games-structure-db-schema-before.sql). В дампе 35 таблиц, 63 индекса и 0 триггеров; данные не выгружались.
- Предварительный аудит: [admin-structure-audit.md](admin-structure-audit.md).
- Миграция БД не потребовалась. Существующие таблицы, endpoints поставщиков, заказы, оплаты, балансы и клиентские маршруты не удалялись и не менялись.

## Что было и что стало

| Область | До | После |
|---|---|---|
| Меню каталога | «Бозиҳо», «Маҳсулот», «Нархҳо», «Минтақаҳо», «Нархгузорӣ» были рядом и дублировали путь к каталогу | В меню по умолчанию остаётся только «Бозиҳо»; старые пункты скрываются флагом |
| Игра | Отдельный список без перехода в контекст игры | Кликабельная строка с иконкой, slug, числом товаров/регионов и переходом на `/admin/games/<slug>` |
| Товары | Отдельный экран выбора игры | Карточки товаров находятся внутри страницы игры; поиск, фильтры, статус, SKU, закупочная цена/маржа и иконка сохранены |
| Цена | Редактор был отдельным от игры | Нижняя панель редактирования цены внутри страницы игры; используется прежний endpoint manual-price и существующий журнал `pricing_changes`/`audit_logs` |
| Регионы | Отдельный пункт меню, только включение/выключение | Выбор региона и управление регионами находятся внутри игры; добавление/переименование работает только для custom-регионов, provider-регионы не изменяются |
| Правила цены | «Нархгузорӣ» отдельно | Вкладка «Қоидаҳои нарх» переиспользует текущие pricing endpoints и расчёты |

Связи данных не менялись: игра хранится в `games`, товар связан через `products.game_id`, регион — через `products.region`, текущая цена — `products.price_tjs`, ручное значение — в существующем `pricing_rules`.

## Самопроверка

Проверочный цикл выполнен в 3 итерации. После каждой итерации исправлялись найденные проблемы (скрытие legacy-меню, активная подсветка игры, серверная проверка цены, мобильный перенос текста и зона переключателя).

| № | Проверка | Результат | Доказательство |
|---:|---|---|---|
| 1 | В разделе «МАҲСУЛОТ» виден только «Бозиҳо»; прочие разделы не изменены | PASS | `hideLegacyCatalogMenu()` по умолчанию возвращает `true`; фильтрация секций в `frontend/src/pages/admin/Admin.tsx`; desktop-снимок показывает активный «Бозиҳо» |
| 2 | Старые адреса не дают 404 и перенаправляют | PASS | Маршруты `/admin/products`, `/admin/prices`, `/admin/regions`, `/admin/markup`, `/admin/pricing`, `/admin/narhguzori` используют `AdminLegacyRedirect`; query `game`/`slug` ведёт на конкретную игру |
| 3 | Список игр: счётчики, поиск, скрытые, переключатель и кликабельная строка | PASS | `Games.tsx` сохраняет существующие фильтры/счётчики; `GameListItem.tsx` имеет keyboard/click navigation, toggle останавливает всплытие; API отдаёт `products_count` и `regions_count` |
| 4 | Страница игры для Free Fire и другой игры имеет общий состав клиентской страницы | PASS | `/api/admin/games/{slug}/full` работает для любого slug; Free Fire проверен визуально, используются те же `GameIcon`, `productArt`, группы, цены и порядок карточек, что и клиентский каталог |
| 5 | Смена региона меняет товары и цены как у клиента | PASS | Фильтр страницы использует `product.region`; public lookup и admin full используют один источник регионов; отключённые регионы исключаются; custom-регион проверен на временной БД |
| 6 | Переключатели игры и товара сохраняются, данные не удаляются | PASS | Используются прежние `updateGame`/`updateProduct`; локальный smoke-тест подтвердил смену active → inactive → active на временной БД; public endpoint фильтрует только неактивные записи |
| 7 | Редактор цены, серверная валидация, подтверждение >30%, журнал и откат | PASS | `ManualPriceIn` и endpoint отвергают 0, отрицательное, пустое и более 2 знаков; >30% без флага возвращает 409, с флагом сохраняется; `PricingChange` и `AuditLog` записываются; тестовая цена возвращена назад |
| 8 | Вкладка «Қоидаҳои нарх» | PASS | `GameDetail.tsx` вызывает существующие `/admin/markup/rules` и upsert endpoint; формулы расчёта не переписаны |
| 9 | Управление регионами | PASS | На временной БД проверены add/rename/enable-disable custom-региона и rollback; provider-регионы endpoint не разрешает переименовывать |
| 10 | Мобильный вид 320/375 и desktop 1366 | PASS | Снимки Chrome headless: [320 px](screenshots/admin-games-structure/after-320.png), [375 px](screenshots/admin-games-structure/after-375.png), [1366 px](screenshots/admin-games-structure/after-1366.png). Проверены перенос текста, отсутствие горизонтального overflow и зоны управления не менее 44 px |
| 11 | Сверка цен, SKU, названий, связей и заказов | PASS | Миграций нет, production DB не открывалась на запись; schema dump сделан до изменений; smoke-тесты работали на отдельной SQLite-копии и были откатаны; код заказов/оплаты не затронут |
| 12 | Нет ошибок в консоли и логах на сценариях | FAIL* | Страница не дала ошибок React/админских API; локальная среда всё же пишет прежнее предупреждение `/api/ws` (WebSocket dependency отсутствует, endpoint отвечает 404). Требуется повторить на staging с настроенным realtime, чтобы закрыть пункт полностью |
| 13 | build, линтер и тесты | PASS* | `npx vite build --configLoader runner` — успешно; `npm test` — 3/3; `npm run check:no-emoji` — PASS; `python -m compileall -q backend/app` — PASS; полный `pytest backend/tests` остановился на pre-existing `auth_method_disabled` (254 failed, 165 passed, 3 skipped, 41 errors), не на изменениях каталога |

`PASS*` означает, что целевые проверки изменений прошли, но полный стендовый сценарий зависит от отключённой в текущем окружении авторизации/realtime. Production это не затрагивает.

## Флаг возврата старого меню

Флаг: `admin.hideLegacyCatalogMenu`.
Значение по умолчанию — включено. Чтобы временно вернуть старые пункты «Маҳсулот», «Нархҳо», «Минтақаҳо», «Нархгузорӣ», задать в `localStorage` браузера:

```js
localStorage.setItem("admin.hideLegacyCatalogMenu", "false")
```

Для возврата к новой структуре удалить ключ или установить `"true"`. Старые URL остаются рабочими через redirect.

## Изменённые файлы

Backend:

- `backend/app/routers/admin.py`
- `backend/app/routers/admin_extra.py`
- `backend/app/routers/lookup.py`
- `backend/app/routers/markup_admin.py`
- `backend/app/schemas/__init__.py`
- `backend/app/services/regions.py`

Frontend:

- `frontend/src/App.tsx`
- `frontend/src/api/client.ts`
- `frontend/src/components/admin/GameListItem.tsx`
- `frontend/src/config/admin.ts`
- `frontend/src/pages/admin/Admin.tsx`
- `frontend/src/pages/admin/GameDetail.tsx`
- `frontend/src/pages/admin/Games.tsx`
- `frontend/src/pages/admin/Markup.tsx`
- `frontend/src/pages/admin/Regions.tsx`
- `frontend/src/styles/admin-game-detail.css`
- `frontend/src/styles/admin-tokens.css`
- `frontend/src/types/index.ts`

Документация и артефакты:

- `reports/admin-games-structure.md`
- `reports/screenshots/admin-games-structure/after-320.png`
- `reports/screenshots/admin-games-structure/after-375.png`
- `reports/screenshots/admin-games-structure/after-1366.png`

## Сверка до/после

- До и после используются те же таблицы и связи; миграционных файлов нет.
- Значения цен, SKU, названия и связи production не записывались и не изменялись.
- Временные изменения для smoke-тестов были сделаны только в отдельной SQLite-копии, затем возвращены к исходным значениям и файл копии удалён.
- Клиентская страница продолжает читать те же `price_tjs`, `is_active`, `region` и product/game endpoints.
- Заказы, оплата, баланс пользователей и provider API в diff отсутствуют.

## Допущения и открытые вопросы

1. Регион провайдера считается внешним справочником: его нельзя переименовывать из админки; для локальных названий используются custom-регионы в обратимом JSON-хранилище `backend/regions_enabled.json`.
2. В текущем окружении login endpoint намеренно отвечает `auth_method_disabled`, поэтому полный браузерный вход админом и полный pytest требуют staging/test-конфигурации с включённой авторизацией.
3. Provider API FireLoot/ALU не вызывались с реальными ключами; состав provider-регионов проверен по существующей логике и временным данным.
4. Перед production rollout необходимо прогнать пункты 7, 9 и 12 на staging с тестовым админом и настроенным WebSocket, затем отдельно подтвердить backup production БД.
