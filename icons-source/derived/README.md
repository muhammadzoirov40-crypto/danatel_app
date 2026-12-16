# icons-source/derived — иконкаҳои сохташуда (derived)

Инҷо файлҳое ҷойгиранд, ки **аз манбаъҳои расмӣ дастрас набуданд** ва аз
иконкаи расмии мавҷуд бо тағйири хурд сохта шудаанд. Ҳар як файл бо
манбаъи аслии худ ҳамроҳ аст, то таърихро тафтиш кардан мумкин бошад.

## prime-1w — «Prime (1 Week)» (PUBG Mobile)

| | |
|---|---|
| Файли ниҳоӣ | `frontend/public/assets/pubg/prime-1w.webp` |
| 256×256 | ✅ RGBA WebP, 16 176 байт (≤ 30 КБ) |
| Қисмати шаффоф | ✅ 32 800 пиксел — мувофиқи `prime-1m.webp` |
| Манбаъи аслӣ | `eagleshop.kg` — **вуҷуд надорад** |
| Файли сохташуда | `prime-1w_DERIVED.webp` (ҳамин файл) |
| Файли манбаъ | `prime-1m_SOURCE.webp` = `assets/pubg/prime-1m.webp` |

### Чаро сохта шуд

«Prime (1 Week)» (маҳсулот id=6107, 3.94 сомонӣ, provider=`aluu`) дар **ҳамаи
манбаъҳои дастрас** иконка надорад. Санҷиш:

| Манбаъ | Натиҷа |
|---|---|
| `api.eagleshop.kg/api/v1/products?category=pubg` (30 маҳсулот) | ❌ нест — танҳо Prime 1/6/12 Month ва Prime Plus |
| `api.eagleshop.kg/media/products/pubg_prime_1w.webp` ва 11 номи дигар (`_week`, `_1week`, `_7d`, `.v1120`, …) | ❌ ҳама 404 |
| `og:image` барои id=29, 33, 43, 44, 45 (ҷойҳои холии эҳтимолӣ) | ❌ 404 |
| `donatov.net` — 28 маҳсулоти PUBG | ❌ нест (танҳо 1/6/12 месяцев) |
| FireLoot partner API — 272 маҳсулот | ❌ нест (7 намуди Prime, ҳама Month) |
| API-и `aluu.in` | ❌ умуман ранг/расм надорад (`alu_sync.py` = 0 майдони image) |
| `frontend/public/images/pubg/` (33 файли кӯҳна) | ❌ `prime-1w` нест |

### Чӣ тавр сохта шуд

1. **Нест кардани навишти «MONTH»** — аз `prime-1m.webp` минтақаи навишт
   (x 61–148, y 140–185) бо усули diffusion inpainting (150 такрор) пур карда
   шуд; корти таҷ (crown bar) ҳифз карда шуд, 0 пиксели боқимонда.
2. **Навишти «WEEK»** — фонт `Impact` 31px, italic 0.10, гардиш −17°
   (бо усули IoU аз рӯи 7 фонт ва 4×4×4 андоза/кунҷ/шинондаҳо беҳтарин
   интихоб шуд: IoU = 0.67; баробарии баландии ҳарф 22px дар муқоиса бо
   21px-и аслӣ). Хат бо `MinFilter(3)` нозук карда шуд, то васеъии хат
   ба аслӣ (≈5px) баробар шавад.
3. **Ранг** — матн `RGB(221,246,251)`, соя `RGB(0,34,44)` — аз пикселиҳои
   аслии навишт чен карда шуд.
4. **Алфа-канал** дастнохӯрда нигоҳ дошта шуд (мисли манбаъ: 32 800 пиксели
   шаффоф), пас WebP quality=90 → 16 176 байт.

### Агар иконкаи расмӣ пайдо шавад

Танҳо файлро иваз кунед ва шарҳро дар `OrderForm.tsx` (ҳолати
`pubg-mobile`, реҷаи `/\bPrime \(1 Week\)/i`) нодуруст накунед — реҷа
дар ҷои худ боқӣ мемонад.

---

## Blood Strike — 3 иконкаи сохташуда (15.12.2026)

Ин се маҳсулоти Blood Strike дар **ҳамаи манбаъҳои санҷидашуда** расм надоранд:
bonoxs.com (27 маҳсулот, ҳамаи 26 локали он + каталоги MENA), FireLoot
partner API (ранг надорад), API-и aluu (ранг надорад), donatov.net (404).

| Файли ниҳоӣ | Манбаъи аслӣ | Тағйир | Барои кадом пакет |
|---|---|---|---|
| `frontend/public/assets/bs/tg-voucher-ii.webp` | `bonoxs/bs-stash_voucher.webp` | hue +180° | Tokyo Ghoul Valor II Stash Voucher |
| `frontend/public/assets/bs/snake-voucher.webp` | `bonoxs/bs-stash_voucher.webp` | hue +135° | Snake Movement Stash Voucher |
| `frontend/public/assets/bs/snake-chest.webp` | `bonoxs/bs-upgrade_chest.webp` | hue +90° | Snake Movement Upgrade Point Lucky Chest |

**Усули сохтан:** ранг дар фазои HSV 45…180° гардиш дода шуд (канали H
модулӣ +256), канали S ва V дастнохӯрда, канали A (алфа) ҳифз шуд →
**ҳамон намуди предмет** (ваучер ё сундуқ) боқӣ мемонад, факат ранг
фарқ мекунад. Пас 256px WebP q88 ≤ 30 КБ.

Файли аслии bonoxs дар `icons-source/bonoxs/` нигаҳдорӣ шудааст;
матни пурра дар `icons-source/bonoxs/README.md`.
