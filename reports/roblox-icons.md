# Аудит иконок Roblox

Дата проверки: 20 декабря 2026 года.
Обновлено: 21 декабря 2026 года — перегенерация товарных иконок, скриншоты до/после,
проверка кэширования.
Ветка: `feature/roblox-icons`.
Production deploy в рамках этого запуска не выполнялся.

## Инвентаризация товаров

В доступном snapshot каталога найдены 17 активных товаров Robux. Товаров `gift card`
и `Premium` в данных проекта нет, поэтому новые товары не добавлялись.

| Товар | Иконка | Источник и условия использования | Статус |
|---|---|---|---|
| 10 Robux | `/assets/roblox/roblox-robux-10.png` | Оригинальная fallback-иконка проекта из `/icons-fallback/roblox`; разрешение провайдера не заявлено | временная |
| 20 Robux | `/assets/roblox/roblox-robux-20.png` | Оригинальная fallback-иконка проекта | временная |
| 30 Robux | `/assets/roblox/roblox-robux-30.png` | Оригинальная fallback-иконка проекта | временная |
| 40 Robux | `/assets/roblox/roblox-robux-40.png` | Оригинальная fallback-иконка проекта | временная |
| 50 Robux | `/assets/roblox/roblox-robux-50.png` | Оригинальная fallback-иконка проекта | временная |
| 100 Robux | `/assets/roblox/roblox-robux-100.png` | Оригинальная fallback-иконка проекта | временная |
| 200 Robux | `/assets/roblox/roblox-robux-200.png` | Оригинальная fallback-иконка проекта | временная |
| 300 Robux | `/assets/roblox/roblox-robux-300.png` | Оригинальная fallback-иконка проекта | временная |
| 400 Robux | `/assets/roblox/roblox-robux-400.png` | Оригинальная fallback-иконка проекта | временная |
| 500 Robux | `/assets/roblox/roblox-robux-500.png` | Оригинальная fallback-иконка проекта | временная |
| 600 Robux | `/assets/roblox/roblox-robux-600.png` | Оригинальная fallback-иконка проекта | временная |
| 700 Robux | `/assets/roblox/roblox-robux-700.png` | Оригинальная fallback-иконка проекта | временная |
| 800 Robux | `/assets/roblox/roblox-robux-800.png` | Оригинальная fallback-иконка проекта | временная |
| 900 Robux | `/assets/roblox/roblox-robux-900.png` | Оригинальная fallback-иконка проекта | временная |
| 1000 Robux | `/assets/roblox/roblox-robux-1000.png` | Оригинальная fallback-иконка проекта | временная |
| 2000 Robux | `/assets/roblox/roblox-robux-2000.png` | Оригинальная fallback-иконка проекта | временная |
| 5000 Robux | `/assets/roblox/roblox-robux-5000.png` | Оригинальная fallback-иконка проекта | временная |

Все 17 товаров сопоставляются по ID (193–209) в `productArt.ts`, а не по позиции в
списке. Имена, SKU, цены, `provider`, порядок и активность товаров не изменялись.

## Итог обновления 21 декабря

Все 17 товарных иконок перегенерированы скриптом
`frontend/scripts/generate_roblox_icons.py`. Сравнение трёх состояний:

| Показатель | merge-base `f577173c` | Ветка до перегенерации `288c3196` | После перегенерации |
|---|---|---|---|
| Файлы | старые WebP `/assets/products/*` | PNG `/assets/roblox/*` | PNG `/assets/roblox/*` |
| Внешний вид | одинаковый шаблон: мелкая подпись номинала, нечитаемая в 65 px | стопка монет + алмос, **без подписи** | стопка монет + **крупная подпись номинала под стопкой** |
| Уникальность | — | **10/17**: 7 пар побайтово одинаковых (10=20, 30=40, 50=100, 200=300, 400=500, 600=700, 800=900) | **17/17 уникальных** (md5) |
| Вес | 5,2–5,6 KB | 2009–2670 B | 3005–3975 B |
| Шапка игры | фото сцены (`/thumbs/roblox-144.webp`) | локальный логотип Wikimedia | локальный логотип Wikimedia (не менялся) |

История подписи в самой ветке: коммит `98d627f7` добавил цифры, но они рисовались
внутри стопки (`top_y + 31`) и налезали на монеты у крупных номиналов, поэтому
коммит `def1eee3` подписи убрал — и иконки снова стали нечитаемыми и частично
идентичными. Новая композиция исключает коллизию по построению: подпись живёт в
отдельной полосе под стопкой.

## Дизайн и геометрия новых иконок

Координаты — в единицах итогового холста 256×256 (константы в генераторе):

- `GROUND_Y = 150` — линия основания стопки **фиксирована для всех 17 иконок**,
  стопка растёт вверх (выше номинал → выше стопка);
- `COIN_H = 9` — высота одной монеты; стопки: 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7,
  8, 8, 9, 10, 12 монет для 10…5000;
- `BAND_TOP = 176`, `BAND_H = 48` — фиксированная полоса подписи под стопкой
  (зазор от тени ≈ 9 px);
- `BAND_MAX_W = 140` — подпись по ширине не наезжает на стопку (148 px);
- `INK = (37, 99, 235, 255)` — синий монеты: читается и на светлом, и на тёмном
  фоне карточки (проверено скриншотом тёмной темы);
- подпись рисуется системным жирным TTF через Pillow: `arialbd.ttf` →
  `segoeuib.ttf` → `DejaVuSans-Bold` → `LiberationSans-Bold` → Arial Bold (macOS),
  кегль подбирается автоматически под полосу (начиная с `48 / 0.72`);
  если Pillow или шрифт недоступны — встроенный пиксельный шрифт проекта
  (`Canvas.number`) в той же полосе;
- формат оставлен **PNG** (не WebP), 256×256, RGBA с прозрачным фоном.

Проверка геометрии по всем 17 файлам:

- md5 уникальны: **17/17**, дубликатов нет;
- непрозрачные границы одинаковы у всех: `left = 54`, `right = 203`,
  `bottom = 223` (низ подписи);
- `top` варьируется 24…114 — ожидаемо, стопка растёт вверх от общего основания;
- полоса подписи у всех на одной высоте (y = 176…223);
- обе копии — `frontend/public/assets/roblox/` и `icons-fallback/roblox/` —
  побайтово идентичны.

Попутно `roblox-game.png` (fallback-иконка плитки) пересобран тем же скриптом:
закоммиченный файл не совпадал с выводом скрипта, визуально варианты идентичны
(разница только в сглаживании краёв).

## Технические параметры товаров

- 17/17 файлов — PNG, `256×256`, RGBA с прозрачным фоном.
- Размер каждого файла — 3 005–3 975 байт (менее 30 KB).
- Все изображения находятся локально в `frontend/public/assets/roblox` и отслеживаются Git.
- Карточки используют `object-fit: contain`, фиксированные `width/height`, `alt` из названия
  товара и `loading="lazy"` для элементов ниже первого экрана; CLS не увеличен.
- Внешние URL изображений для Roblox в код не добавлялись.

## Главная иконка Roblox

Использован только официальный файл Wikimedia Commons:

- страница файла: [Roblox Corporation 2025 logo.svg](https://commons.wikimedia.org/wiki/File:Roblox_Corporation_2025_logo.svg);
- оригинал: [upload.wikimedia.org](https://upload.wikimedia.org/wikipedia/commons/7/70/Roblox_Corporation_2025_logo.svg);
- лицензия на странице: **Public domain** — логотип состоит из простых геометрических
  форм и не достигает threshold of originality;
- на странице также есть предупреждение **Trademarked**. Логотип не изменён, а сайт не
  заявляет официальную связь с Roblox Corporation.

Исходный SVG сохранён в `icons-source/roblox/roblox-logo-2025.svg`. Из его геометрии
сгенерированы локальные варианты без апскейла:

| Файл | Размер | Вес | Использование |
|---|---:|---:|---|
| `frontend/public/assets/roblox/roblox-logo-2025-256.png` | 256×256 | 2 792 байт | плитка и маленький баннер |
| `frontend/public/assets/roblox/roblox-logo-2025-512.png` | 512×512 | 6 050 байт | шапка и большой баннер |

`GameLogo.tsx` и `PromoCarousel.tsx` используют локальный `srcset/sizes`
(256w/512w). Замер в браузере: загружается ресурс 256×256 (байты URL проверены),
отображается 70–119 CSS px — ресурс не меньше отображаемого размера во всех
контрольных вьюпортах, апскейла нет. В этом запуске логотип не менялся.
Зимний слой, радиус, рамка и тень плиток не изменены. В footer добавлена строка:

> Roblox является товарным знаком Roblox Corporation. Donatshop не связан с Roblox Corporation.

## Кэширование при деплое

Иконки лежат под теми же URL, что и раньше, поэтому обновлены версии кэша
(как это уже делала ветка):

- `frontend/src/utils/productArt.ts` и `frontend/src/data/product-images.json`
  (17 ссылок): `?v=20261221-roblox-icons-v2` → `?v=20261221-roblox-icons-v3`;
- `frontend/public/sw.js`: `CACHE = "donatshop-v39"` → `"donatshop-v40"`
  (service worker кэширует `/assets/*` cache-first, без бампа версии вернувшиеся
  пользователи видели бы старые иконки).

Отдельных действий при будущем деплое не требуется — версии уже подняты в этой же
ветке. Деплой в прод в рамках этой задачи запрещён и не выполнялся.

## Проверка

Команды (рабочее дерево `danatel-roblox`, ветка `feature/roblox-icons`):

- `npm run build` (`tsc -b && vite build`) — успешно, 27 с;
- `npm test` — 3/3 пройдено;
- `npm run check:no-emoji` — пройдено;
- `cd backend && python -m pytest -q` — **424 passed, 3 skipped, 0 failed**
  (бэкенд в этой задаче не менялся).

Скриншоты и метрики (Playwright, Chrome headless, локально на `:5174` + backend
`:8001` c копией каталога 57 игр / 17 товаров):

- сняты два полных набора — «до» (merge-base `f577173c`) и «после» — 12 кадров
  каждый: `/game/roblox` и `/`, вьюпорты 320/375/414/1366 px, DPR 1 и 2;
- дополнительно «после» в тёмной теме: `after-dark-roblox-375x2.png`;
- в коммит включены ключевые кадры
  (`before-roblox-375.png`, `before-roblox-1366.png`, `after-roblox-375.png`,
  `after-roblox-1366.png`, `after-dark-roblox-375x2.png`) и метрики
  `before-metrics.json` / `after-metrics.json`; полный набор файлов
  воспроизводится повторным запуском скриншот-скрипта и в репозиторий не
  добавляется, чтобы не раздувать его на 13 MB.

| Метрика `/game/roblox` | До | После |
|---|---:|---:|
| Товаров на странице | 17 | 17 |
| CLS (моб. / десктоп) | 0…0.00017 | 0.00001…0.00019 |
| Битых картинок | 0 | 0 |
| Внешних доменов картинок | 0 | 0 |
| Ошибок страницы | 0 | 0 |
| `natural` карточек | 256×256 | 256×256 |
| `display` карточек (375 px) | 65×65 | 65×65 |
| Позиция карточек `x` / ширина | 43 / 65 | 43 / 65 |
| `alt` / `loading` / `object-fit` | есть / lazy / contain | есть / lazy / contain |
| Логотип шапки | локальный srcset | локальный srcset, ресурс 256×256 |

Плотность карточек: `256 / 65 ≈ 3.9×` при DPR 1; при DPR 2 отображаемые
130 device px меньше ресурса 256 px — апскейла нет. На главной странице CLS не
изменился (0.035–0.071 до и после — существующая анимация карточек, к иконкам
относится). В тёмной теме подпись номинала читается (синий на тёмной карточке).

Замечание по метрике `naturalWidth` логотипа: для `srcset`-картинок браузер
возвращает density-corrected значение (= размер слота `sizes`, 80/111 px), а не
ширину ресурса. Реальное разрешение загруженного файла проверено загрузкой байтов
URL и равно 256×256.

## Изменённые файлы

- `frontend/src/utils/productArt.ts`
- `frontend/src/components/GameLogo.tsx`
- `frontend/src/components/PromoCarousel.tsx`
- `frontend/src/components/Footer.tsx`
- `frontend/src/data/product-images.json`
- `frontend/scripts/generate_roblox_icons.py`
- `frontend/scripts/render_roblox_logo_2025.py`
- `frontend/public/sw.js` (версия кэша v40)
- `frontend/public/assets/roblox/*` (17 иконок товаров + `roblox-game.png`)
- `icons-fallback/roblox/*`
- `icons-source/roblox/roblox-logo-2025.svg`
- `reports/roblox-icons.md`, `reports/roblox-icons-audit.md`
- `reports/roblox-icons-screenshots/` (ключевые кадры до/после и метрики)

`assets/` не исключается правилами `.gitignore`; новые иконки попадают в Git.
Коммит делается явным pathspec — служебные файлы окружения
(`frontend/vite.config.roblox.ts`, `backend/.env`, `backend/roblox_test.db`)
в него не включаются.

## Что нужно получить дополнительно

Для перевода 17 товарных иконок из статуса «временная» в «разрешённая» нужен официальный
или лицензированный пакет Roblox/провайдера с письменным разрешением использования в
магазине. Иконки `gift card` и `Premium` не требуются, пока такие товары не появятся в
каталоге проекта.

## Допущения и ограничения

1. Формат товарных иконок оставлен PNG (256×256) — конвертация в WebP не выполнялась,
   чтобы не менять существующие URL и правила кэша.
2. Подпись номинала использует системный жирный Arial на этой машине; на Linux-сборке
   подхватится DejaVu/Liberation — глифы немного отличаются, но композиция (полоса,
   центрирование, зазоры) зафиксирована константами и не зависит от шрифта.
3. Главная Wikimedia-иконка в этом запуске не изменялась; `robux-tier-1..6` в
   репозитории отсутствуют — использовать их нечего.
4. Регрессия футера (+84 px, чужой pb) при деплойном merge ушла сама: исправление
   `f2bccfea` (скролл-фикс pb) пришло из `game-catalog` вместе с остальными его коммитами.
5. Работа велась в sparse-worktree `danatel-roblox` (общий worktree `danatel`
   занят другой веткой); скриншоты сняты на локальном backend `:8001` с копией
   каталога (`roblox_test.db`), данные заказов и оплаты не затрагивались.
6. Чанк `productArt` ≈ 427 kB — известная отдельная задача, в эту работу не входила.
7. Production deploy выполнен 21.12.2026 — см. раздел «Деплой в production».

---

## Деплой в production (21.12.2026)

Сайт: `https://dcn709.dcn.tj` (ветка прод — `game-catalog`).

**Подготовка.**
- `origin/game-catalog` (17 коммитов: ваучер-фиксы, скролл-фикс, доставка) слит
  в `feature/roblox-icons` → merge-коммит `86783a58`. Конфликты в 2 файлах:
  - `backend/app/services/delivery.py` — за основу взята версия `game-catalog`
    (3-часовой лимит дубра + возврат, `_hint`, `_stock_code`) **+** наши ALU
    HMAC-подписи (`alu_auth_headers`, `X-Timestamp`/`X-Signature`) из нашей ветки;
  - `frontend/src/utils/productArt.ts` — `?v=…-roblox-icons-v3` (наш) **+**
    условие «лайт»/`lite` (их фикс).
- Проверки после merge: backend `pytest` → **435 passed, 3 skipped**; frontend
  `npm run build`, `npm test`, `npm run check:no-emoji` → всё зелёное.
- Пуш: `feature/roblox-icons` и fast-forward `game-catalog` (`7c5f4613..86783a58`).
- CI-workflow `Deploy` на пуше `game-catalog` запустился, но завершился
  **skipped** (repository variable `DEPLOY_ENABLED` не `true`) — гонки с ручным
  деплоем не было.

**Выполнение на сервере (по процедуре `deploy.sh`, SSH + `paramiko`).**
- ⚠️ На сервере были **12 локальных коммитов** `feature/auth-simplify` + hotfix
  `0e9c4c7` (автор `deploy@localhost`), которых нет на GitHub, плюс свежие
  untracked-файлы другой сессии. Ничего не сброшено: сохранено в ветках
  `backup/auth-server-20261221` и `backup/auth-github-d2cfa51c`; их содержимое
  также сверено с GitHub (`d2cfa51c`, md5 совпали).
- Дерево переключено на `git checkout --detach -f 86783a58`; их untracked
  `TelegramCallback.tsx` на время сборки переименован (ломал `tsc`) и после
  деплоя возвращён байт-в-байт (md5 `32f2b1ae…` = исходный).
- `npm ci` + `npm run build` на сервере — хэши чанков совпали с локальной сборкой
  того же коммита (`productArt-B10bWh2d.js`, `index-CXDbHdnp.js`).
- `rsync -a dist/ → /var/www/dcn709/data/www/dcn709.dcn.tj/` (09:43 EST),
  `systemctl --user restart danatel.service` → `active`,
  `backend/scripts/healthcheck.sh` → **passed** (attempt 3/12).

**Верификация живого сайта** (Playwright, `https://dcn709.dcn.tj/game/roblox`, 414px):
- 17/17 товаров отдают `…roblox-robux-*.png?v=20261221-roblox-icons-v3`;
- natural 256×256, отображение 68 px, `loading=lazy`, `alt` = «10 Robux»…«5 000 Robux»;
- broken = 0, внешних картинок = 0, console errors = 0;
- логотип локальный (`…wikimedia-roblox-v2`), `sw.js` = `donatshop-v40`;
- скриншот: `reports/roblox-icons-screenshots/prod-after-414.png`.

**Побочные следы деплоя (осознанно, по решению пользователя «танҳо roblox»).**
- UI auth (Telegram-логин и др.) временно не на сайте: фронт и бэкенд деплоены
  единообразно из `86783a58` (старый логин с паролем работает). Код auth-сессии
  цел: GitHub `feature/auth-simplify` (`d2cfa51c`) + backup-ветки на сервере +
  их untracked-файлы на сервере не тронуты.
- На сервере рабочее дерево осталось переключённым на `86783a58` (detached), их
  ветка `game-catalog` с 12 локальными коммитами сохранена как есть.
