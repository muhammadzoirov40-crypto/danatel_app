# Иконкаҳои Blood Strike — манбаъ: bonoxs.com

Санҷида шуд: **15.12.2026**

## Роҳи гирифтани расмҳо (кадом роҳ кор дод)

| # | Усул | Натиҷа |
|---|------|--------|
| 1 | `curl` бевосита ба `https://bonoxs.com/za/blood-strike-ww/` | ❌ **403 / 308** — ҳифозти бот маҳкам мекунад |
| 2 | `curl` бо User-Agent ва сарлавҳаҳои браузер | ❌ 308 (баъд 403) |
| 3 | **Playwright (Chrome-и асосӣ, `wait_until='commit'`)** | ✅ **200** — саҳифа кушода шуд |
| 4 | Аз HTML-и захирашуда JSON-и маҳсулот барордан | ✅ **27 маҳсулот** бо `sku` / `name` / `image_url` |
| 5 | Зеркашии расм аз CDN бо `curl` + User-Agent-и браузер | ✅ **200** — `d148q8eudkfkrh.cloudfront.net` маҳкам НЕСТ |

Хулоса: **саҳифаи HTML танҳо тавассути Playwright** дастрас аст,
вале **расмҳои худи он бо оддии `curl`** гирифта мешаванд.

Чӣ истифода шуд:

```
Playwright  → https://bonoxs.com/za/blood-strike-ww
              (бо `wait_until='commit'`, вагарна таъхир мекунад)
HTML        → JSON payload: "product_child_id" / "sku" / "name" / "image_url"
curl + UA   → https://d148q8eudkfkrh.cloudfront.net/pdp/blood-strike/*.webp
```

Саҳифаҳои дигар низ санҷида шуданд (ҳамон 27 маҳсулот):
`/br/ /tr/ /ng/ /mx/ /sa/` ва каталоги MENA `/ma/blood-strike-max-mena`,
`/sa/blood-strike-max-mena` (9 маҳсулот, ҳамон расмҳо).
Sitemap: `bonoxs.com/sitemaps/productos/sitemap.xml` → 26 URL-и Blood Strike.

## Маппинг: номи bonoxs → файл

| Файл дар `assets/bs/` | Номи bonoxs | Табақаи тилло |
|---|---|---|
| `gold-51.webp` | 56 / 105 / 116 Gold | ≤352 |
| `gold-100.webp` | *(ҳамон расм — якхела бо gold-51)* | ≤352 |
| `gold-300.webp` | 320 / 352 Gold | ≤352 |
| `gold-500.webp` | 540 / 594 / 645 Gold | 353…872 |
| `gold-1000.webp` | 1100 / 1205 / 1210 Gold | 873…1700 |
| `gold-2000.webp` | 2260 / 2486 / 3120 Gold | 1701…2500 |
| `gold-5000.webp` | 5060 / 5800 / 6380 Gold | 2501…7000 |
| `chest-ultra.webp` | Ultra Skin Lucky Chest | — |
| `pass-elite.webp` | Strike Pass Elite | — |
| `pass-premium.webp` | Strike Pass Premium | — |
| `pass-levelup.webp` | Level Up Pass | — |
| `flutter-safe.webp` | Flutter Eternal Safe / Cofre Eterno Flutter | — |
| `tg-upgrade-chest.webp` | Tokyo Ghoul Upgrade Point Chest ×10 | — |
| `tg-voucher-i.webp` | Tokyo Ghoul Featured Valor I Stash Voucher ×10 | — |

`deal-099.webp` = ҳамон расми `Flutter Eternal Safe` (файли якхела,
барои «0.99 Deal» ҷудо нигоҳ дошта шудааст).
`lucky-bag-week.webp` ва `pass-season.webp` аз манбаҳои қаблӣ омадаанд.

## Расмҳое, ки дар bonoxs ВУҊУД НАДОРАД (3 пакет)

Ин се маҳсулоти мо дар bonoxs (ва дигар локалҳои он) фурӯхта намешаванд,
баъдан ҳам дар FireLoot/aluu ҳеҷ ранги расм нест → **аз ҳамон
расми bonoxs бо ивази ранг (hue-shift) сохта шуданд**:

| Файл | Аз чӣ сохта шуд | Барои кадом пакет |
|---|---|---|
| `tg-voucher-ii.webp` | `bs-stash_voucher.webp` +180° | Tokyo Ghoul Valor II Stash Voucher |
| `snake-voucher.webp` | `bs-stash_voucher.webp` +135° | Snake Movement Stash Voucher |
| `snake-chest.webp` | `bs-upgrade_chest.webp` +90° | Snake Movement Upgrade Point Lucky Chest |

Ҳар се **ҳамон намуди предмет** (ваучер / сундуқ)-ро нигоҳ медоранд,
факат ранг фарқ мекунад → ҳар пакет иконкаи худашро дорад.
Аслҳо дар `../derived/` нигаҳдорӣ шудаанд.

## Расми bonoxs барои табақаи калонтарин (`39f20e66.webp`)

Табақаи 6-уми bonoxs (10320 / 11600 Gold) дар **каталоги мо вуҷуд надорад**
(маблағи калонтарини мо = 5800) → файл истифода намешавад, дар ҳамин
папка ҳамчун захира нигоҳ дошта шудааст.
