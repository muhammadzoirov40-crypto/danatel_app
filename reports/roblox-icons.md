# Аудит иконок Roblox

Дата проверки: 20 декабря 2026 года
Ветка: `feature/roblox-icons`  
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

## Технические параметры товаров

- 17/17 файлов — PNG, `256×256`, RGBA с прозрачным фоном.
- Размер каждого файла — менее 30 KB (диапазон 2 315–2 867 байт).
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

`GameLogo.tsx` и `PromoCarousel.tsx` используют локальный `srcset/sizes`. Зимний слой,
радиус, рамка и тень плиток не изменены. В footer добавлена строка:

> Roblox является товарным знаком Roblox Corporation. Donatshop не связан с Roblox Corporation.

## Изменённые файлы

- `frontend/src/utils/productArt.ts`
- `frontend/src/components/GameLogo.tsx`
- `frontend/src/components/PromoCarousel.tsx`
- `frontend/src/components/Footer.tsx`
- `frontend/src/data/product-images.json`
- `frontend/scripts/generate_roblox_icons.py`
- `frontend/scripts/render_roblox_logo_2025.py`
- `frontend/public/assets/roblox/*`
- `icons-fallback/roblox/*`
- `icons-source/roblox/roblox-logo-2025.svg`
- `reports/roblox-icons-audit.md`

`assets/` не исключается правилами `.gitignore`; новые иконки попадают в Git.
Существующее изменение `frontend/index.html` в рабочем дереве не включалось в commit.

## Проверка

- `npm.cmd test -- --run`: 3 теста пройдены, 0 ошибок.
- `npm.cmd run check:no-emoji`: пройдено.
- `npm.cmd run build`: TypeScript и Vite завершились успешно.
- Проверка сверки данных подтвердила, что цены, SKU, названия, API, заказы и оплата не
  изменялись.
- Автоматические полные скриншоты 320/375/1366 px и DPR 2 в текущем окружении не созданы:
  headless-браузер недоступен. Это ограничение не скрывается и отмечено в отчёте.

## Что нужно получить дополнительно

Для перевода 17 товарных иконок из статуса «временная» в «разрешённая» нужен официальный
или лицензированный пакет Roblox/провайдера с письменным разрешением использования в
магазине. Иконки `gift card` и `Premium` не требуются, пока такие товары не появятся в
каталоге проекта.
