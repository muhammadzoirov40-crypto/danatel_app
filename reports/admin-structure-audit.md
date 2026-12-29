# Аудит текущей структуры админки каталога

Дата аудита: 29.12.2026. Ветка: `feature/admin-games-structure`.

## Что найдено

| Область | Текущее расположение | Связь данных | Проблема/дублирование |
|---|---|---|---|
| Игры | `frontend/src/pages/admin/Games.tsx`, `backend/app/routers/admin.py` (`/api/admin/games`) | `games.is_active`; товары через `products.game_id` | Список игр есть, но строка не открывает игру и не показывает счётчики товара/регионов. |
| Товары | `frontend/src/pages/admin/Products.tsx`, `/api/admin/games/{slug}/full`, `/api/admin/products/*` | `products.game_id`, `products.region`, `products.price_tjs`, `sku`, `cost_tjs` | Отдельный экран выбора игры; рядом с играми в меню выглядит как отдельный каталог. Удаление доступно в старом экране, поэтому новый экран его не использует. |
| Цены | `Products.tsx` (`PriceEditor`), `backend/app/routers/markup_admin.py` (`/markup/product/{id}/manual-price`) | Цена хранится у `products.price_tjs`; ручная цена дублируется в `pricing_rules.manual_price_tjs` | Редактор цены находится отдельно от страницы игры. Сервер до изменения не ограничивал 2 знака и подтверждение изменения более 30%. |
| Правила цен/наценка | `frontend/src/pages/admin/Markup.tsx`, `backend/app/routers/markup_admin.py` | `pricing_rules`, `markup_history`, `pricing_changes`, `audit_logs` | Полноценный экран «Нархгузорӣ» дублирует путь к товару/игре и не связан визуально со страницей игры. Расчёты уже реализованы, их нужно переиспользовать. |
| Регионы | `frontend/src/pages/admin/Regions.tsx`, `backend/app/routers/admin_extra.py` (`/admin/regions`) | Список регионов приходит из lookup/provider; выключенные регионы хранятся в `backend/regions_enabled.json` | Отдельный пункт меню. В текущем API есть включение/выключение, но нет отдельного добавления/переименования; новый экран сохраняет совместимость и не удаляет старый адрес. |
| Клиентская игра | `frontend/src/pages/GameDetail.tsx`, `OrderForm.tsx`, `PackList.tsx`, `utils/productArt.ts` | Публичный `/api/games/{slug}` отдаёт регионы и активные товары; фильтрация по `product.region` | Стили карточек, вкладок, иконок и регионов уже есть, их следует повторить в админке без изменения клиентского сайта. |
| Меню | `frontend/src/pages/admin/Admin.tsx` | Состояние хранится в `tab`, отдельного URL для выбранной игры нет | В разделе «Маҳсулот» видны «Маҳсулот», «Минтақаҳо», «Нархгузорӣ»; это запутывает и не отражает иерархию «Игра → Товары → Цена». |

## Схема хранения

- Игра — строка `games`; отключение меняет только `games.is_active`.
- Товар — строка `products`, связь с игрой через `products.game_id`; SKU, закупочная цена и название остаются в этой строке.
- Регион — значение `products.region` и список регионов lookup/provider; выключенные значения дополнительно записываются в `backend/regions_enabled.json`.
- Цена — текущая цена в `products.price_tjs`; ручная настройка также отражается в `pricing_rules` и журналируется в `pricing_changes`/`audit_logs`.
- В БД нет отдельной таблицы регионов и нет необходимости добавлять миграцию для объединённого экрана.

## План безопасного объединения

1. Оставить старые компоненты и API рабочими, но скрыть старые пункты меню флагом `admin.hideLegacyCatalogMenu` (по умолчанию `true`).
2. Добавить `/admin/games/<slug>` с данными существующего `adminGameFull`, `adminRegions` и pricing API.
3. Старые адреса `/admin/products`, `/admin/prices`, `/admin/regions`, `/admin/markup` направлять на список игр; если в query есть `game`/`slug`, направлять на соответствующую игру.
4. Для цены использовать существующий endpoint ручной цены, добавив серверную проверку формата и явное подтверждение изменения более 30%.
5. Не менять API поставщиков, клиентские маршруты, названия, SKU, цены без явного действия администратора, заказы и оплату.

## Предварительные артефакты

- Резервный commit: `0d24fde8 chore(backup): snapshot before admin games structure`.
- Только чтение, до изменений: [admin-games-structure-db-schema-before.sql](admin-games-structure-db-schema-before.sql), 35 таблиц, 63 индекса, 0 триггеров.

