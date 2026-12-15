# icons-source/eagleshop — иконкаҳои манбаъ (PUBG Mobile)

| Мавзӯъ | Манбаъ | Сана |
|---|---|---|
| 30 иконкаи пакетҳои PUBG Mobile | `https://api.eagleshop.kg/media/products/pubg_*.webp` (аз саҳифаи `https://eagleshop.kg/catalog/pubg`) | 15.12.2026 |

## Чӣ тавр гирифта шуд (роҳи коркунанда)

Саҳифаи `https://eagleshop.kg/catalog/pubg` SPA аст (9 КБ матни холӣ) —
расмҳо дар HTML нест. Роҳҳои санҷидашуда:

1. `curl` бо User-Agentи браузер → HTTP 200 (саҳифа мекушояд, вале расм нест).
2. `https://eagleshop.kg/product/<id>` → теги `og:image` →
   `https://api.eagleshop.kg/media/products/<ном>.webp` ✅ **ин роҳ кор дод**.
3. `https://api.eagleshop.kg/api/v1/products?category=pubg` → JSON бо 30 маҳсулот
   ва майдони `image` ✅ **ин роҳ ҳам кор дод** (319 маҳсулот дар ҳамаи категорияҳо).

Playwright лозим НАБУД — `curl` кофӣ буд.

## Маппинг (файли мо → файл дар манбаъ)

| Файли мо (`public/assets/pubg/`) | Файли манбаъ |
|---|---|
| uc-60 / uc-325 / uc-660 / uc-1800 / uc-3850 / uc-8100 | `pubg_uc_<номер>.v1120.webp` |
| uc-16200 / uc-24300 / uc-32400 | `pubg_uc_<номер>.v1120.webp` |
| wow-60 … wow-8100 | `pubg_wow_<номер>.webp` |
| prime-1m / prime-6m / prime-12m | `pubg_prime_<1m\|6m\|12m>.webp` |
| prime-plus-1m / 6m / 12m | `pubg_prime_plus_<1m\|6m\|12m>.webp` |
| elite-50 / elite-100 / elite-plus | `pubg_elite_pass_50/100.webp`, `pubg_elite_pass_plus_100.webp` |
| first-purchase | `pubg_first_purchase.webp` |
| weekly-deal-1 / weekly-deal-2 | `pubg_weekly_deal_1/2.webp` |
| weekly-mythic | `pubg_weekly_mythic_emblem.webp` |
| mythic-emblem | `pubg_mythic_emblem.webp` |
| firearm-materials | `pubg_firearm_materials.webp` |

## Файлҳое, ки дар манбаъ НЕСТ (аз папкаи кӯҳна гирифта шуд)

| Файли мо | Сабаб |
|---|---|
| `prime-3m` | Eagleshop «Prime (3 Months)» намефурӯшад → аз `public/images/pubg/prime-3m.webp` |
| `uc-40500` | Бастаи «30,000 + 10,500 UC» дар Eagleshop нест → аз `public/images/pubg/uc-40500.webp` |

## ⚠️ Иконкаи нопурра

| Маҳсулот | Вазъият |
|---|---|
| **Prime (1 Week)** | Дар Eagleshop **вуҷуд надорад** (санҷида шуд: `pubg_prime_1w/1week/week/weekly/7d/7days.webp` → 404; дар каталог «Prime» танҳо 1/6/12 моҳ). Дар `donatov.net`, FireLoot API ва `aluu.in` ҳам нест. → **сохта шуд** аз `prime-1m.webp` (тарҳи расмии корт, навишти MONTH → WEEK): `assets/pubg/prime-1w.webp`. Тафсилот: `icons-source/derived/README.md`. |

## Коркарди файлҳо

Ҳамаи 30 файли манбаъ (300×300 ё 600×600, RGBA, фони шаффоф) →
`trim`-и канорҳои шаффоф → канваси мураббаъ → **256×256 WebP, quality 86, ≤30KB**.
Ҷамъ: **565 KB** барои 32 файл. Файлҳои коркардашуда дар
`frontend/public/assets/pubg/` ҳастанд (ба git дохил мешаванд).
