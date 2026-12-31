# Аудити таъминкунандагон ва тағйироти админ-панел

Санаи санҷиш: 31.12.2026. Branch: `feature/admin-suppliers`. Deploy ба production иҷро нашуд.

## Натиҷаи омӯзиш

Дар код чор таъминкунандаи воқеии маҳсулоти бозӣ ёфт шуд. `DC Wallet` танҳо усули пардохт аст ва ба рӯйхати таъминкунандагон дохил карда нашуд.

| Таъминкунанда | Калиди муҳит | Суроғаи асосӣ | Мизоҷ/роутери мавҷуда | Формати нарх |
|---|---|---|---|---|
| FireLoot | `FIRELOOT_API_KEY` | `FIRELOOT_API_URL` (пешфарз `partner.firelootshop.com/api/v1`) | `app.routers.admin` ва `lookup._fireloot`; каталог, баланс, sync | USD аз API, `cost_tjs` баъд аз курс |
| ALU | `ALU_API_KEY` ва `ALU_SECRET_KEY` | `ALU_API_URL` (пешфарз `aluu.in`) | `admin_alu`, `alu_sync`, `_alu`; баланс, нарх, sync | USD аз API, курс дар танзимоти ALU |
| Leak Studio | `LEAKSTUDIO_API_KEY` | `LEAKSTUDIO_API_URL` (пешфарз `leakstudiobd.com/api/public`) | `leakstudio`, `admin` ва delivery; бастаҳои likes/diamonds/levelup | BDT аз API |
| Toplane B2B | `TOPLANE_API_KEY` ва `TOPLANE_WEBHOOK_SECRET` | `TOPLANE_API_URL` (пешфарз `toplaneb2b.com/api/v1`) | `admin_toplane`, `toplane`; `/me`, `/catalog`, `/category`, `/prices`, sync | USD/TJS аз API |

## Робитаи бозӣ ва маҳсулот

Схемаи мавҷуда робитаи маҳсулотро нигоҳ медорад: `products.game_id -> games.id` ва `products.provider`. Қимати холии `provider` маънои таърихии FireLoot дорад; дар UI он ба `fireloot` нормализатсия мешавад. Барои нигоҳ доштани интихоби устувори манбаи асосӣ/захиравӣ migration-и additive-и `game_suppliers` илова шуд. Он танҳо `game_id`, `supplier_id`, `priority` ва `enabled` дорад; ба нарх, SKU, номи маҳсулот ва фармоишҳо таъсир намерасонад. Migration иҷро карда нашудааст.

Snapshot-и сохтори база пеш аз тағйирот дар `reports/admin-suppliers-schema-before.sql` ҷойгир аст. Дар базаи маҳаллии `backend/danatel.db` (нусхаи санҷишӣ) 8 бозӣ ва 190 маҳсулот дида шуд; ҳамаи онҳо `provider=''` буданд ва ҳамчун FireLoot ҳисоб шуданд. Ин база нусхаи production нест, бинобар ин ҳисобҳои Toplane/ALU/Leak Studio аз он бароварда нашуданд.

| Бозӣ | Таъминкунанда дар snapshot-и маҳаллӣ | Маҳсулот | Ҷойи робита |
|---|---|---:|---|
| Free Fire | FireLoot | аз рӯи `products.game_id` | `products.provider` |
| PUBG Mobile | FireLoot | аз рӯи `products.game_id` | `products.provider` |
| Blood Strike | FireLoot | аз рӯи `products.game_id` | `products.provider` |
| Arena Breakout | FireLoot | аз рӯи `products.game_id` | `products.provider` |
| Arena Breakout: Infinite | FireLoot | аз рӯи `products.game_id` | `products.provider` |
| Honor of Kings | FireLoot | аз рӯи `products.game_id` | `products.provider` |
| Marvel Rivals | FireLoot | аз рӯи `products.game_id` | `products.provider` |
| Mobile Legends: Bang Bang (CIS) | FireLoot | аз рӯи `products.game_id` | `products.provider` |

Бозии бе маҳсулот дар snapshot ёфт нашуд. Дар production бояд endpoint-и нави overview-ро бо сессияи админ санҷид, зеро базаи маҳаллӣ бо production баробар нест.

## Чӣ илова шуд

- `GET /api/admin/providers/overview` — endpoint-и танҳо-хонӣ. Он чор таъминкунанда, бозиҳои онҳо, шумори маҳсулот/маҳсулоти фаъол ва бозиҳои бе таъминкунандаро бармегардонад. Калидҳо, SKU ва нархҳо дар ин ҷавоб нестанд.
- Дар менюи `ТАЪМИНКУНАНДАГОН` банди `Ҳама` илова шуд; ALU, FireLoot, Leak Studio ва Toplane B2B нигоҳ дошта шуданд.
- `SupplierOverview.tsx` — ҷустуҷӯ, филтрҳои «Ҳама», «Бе маҳсулот», «Якчанд манбаъ», кортҳои бозӣ ва нишон додани манбаи ҳар маҳсулот. Ҳар бозӣ бо slug як бор ҷамъ карда мешавад, бинобар ин дубора сохта намешавад.
- Санҷиши пайваст аз роҳҳои мавҷудаи read-only истифода мебарад (`balance`, `me`, ё packages); калиди API танҳо дар backend мемонад.
- `SupplierSourcePanel.tsx` дар саҳифаи бозии админ: манбаи асосӣ/захиравӣ ва шуморро нишон медиҳад, «Пур кардан аз API»-ро ҳамчун пешнамоиши танҳо-хонӣ мекушояд ва бо тасдиқи равшан манбаи асосиро дар `game_suppliers` иваз мекунад. Пешнамоиш ба база чизе нанавишта, нарх/SKU/номро худкор иваз намекунад.
- `GET /api/admin/providers/games/{slug}/sources` ва `PUT .../sources/primary` — хондан/иваз кардани афзалияти манбаъ. Ивазкунӣ дар `AuditLog` сабт мешавад ва танҳо баъд аз `confirm=true` иҷозат дорад.
- `backend/migrations/20261231_game_suppliers.sql` — migration-и баргардондашаванда (`up`/`down`), ки дар production иҷро нашудааст.
- `admin-suppliers.css` — тарҳи мобилӣ бо минтақаҳои пахши на кам аз 44px, ҳолатҳои боркунӣ/хатогӣ ва бе барф дар админ.
- `frontend/src/api/client.ts` ва `frontend/src/types/index.ts` — типҳо ва endpoint-ҳои нав.
- `Toplane.tsx` — категорияҳои воқеии B2B акнун ҳамчун кортҳои ҷудо бо slug-и бозии
  мавҷуда нишон дода мешаванд; тугмаи «Кушодани бозӣ» ба саҳифаи ҳамон бозӣ дар админ
  мебарад. Категорияи бе mapping танҳо ҳамчун «пайваст нест» нишон дода мешавад ва бозии
  нав худкор сохта намешавад.

## Чӣ қасдан иҷро нашуд

Синхронизацияи автоматии умумӣ ба «Ворид кардан» табдил дода нашуд, зеро методҳои мавҷудаи FireLoot/Toplane/ALU метавонанд ҳамаи бозиҳоро тағйир диҳанд ва барои баъзе API-ҳо табдили асъор ё SKU аз маълумоти API пурра муайян нест. Ҳоло тугмаи «Пур кардан аз API» танҳо preview-и воқеии read-only аст; воридкунии амн бо интихоби сатрҳо, транзаксия, audit ва rollback ҳамчун кори боқимонда қайд мешавад. Sync-ҳои мавҷудаи ҳар таъминкунанда дастнорас нашудаанд.

«Иваз кардани манбаъ» танҳо афзалияти намоиши админро дар `game_suppliers` иваз мекунад; `Product.provider` ва мантиқи фармоиш қасдан тағйир дода намешаванд.

## Самопроверка

| Санҷиш | Натиҷа | Далел |
|---|---|---|
| Чор таъминкунанда дар меню | PASS | `Admin.tsx`: `Ҳама`, ALU, FireLoot, Leak Studio, Toplane B2B |
| Бозӣ такрор намешавад | PASS | `uniqueGames()` дар `SupplierOverview.tsx` бо key-и slug |
| Манбаи бозӣ дар саҳифаи бозӣ | PASS | `SupplierSourcePanel` provider-count ва асосӣ/захиравӣ нишон медиҳад |
| Калидҳои API дар UI | PASS | endpoint-ҳо танҳо `configured/enabled/probe/reason` медиҳанд; калидҳо ба frontend намераванд |
| Нарх/SKU/номи мавҷуда | PASS | endpoint-и overview танҳо-хонӣ; preview ба база нанавиштааст |
| Mobile 320/375 ва desktop | PASS-и статикӣ | CSS grid ба 1 сутун дар мобил, wrap ва scroll-и филтрҳо; screenshot-и браузер дар муҳит иҷро нашуд |
| Build/lint/test | PASS (ҳадафнок) | `npm run build`, `npm test` ва `pytest -q tests/test_supplier_overview.py tests/test_toplane_sync.py tests/test_game_thumbs.py` бе хато гузаштанд. Тамоми `pytest -q` дар ин checkout аз сабаби конфигуратсияи пешинаи authentication (`410 auth_method_disabled` барои тестҳои legacy login) ноком мешавад; ба ин тағйироти таъминкунандагон вобаста нест. |
| Migration | PASS (навишта шуд, иҷро нашуд) | `backend/migrations/20261231_game_suppliers.sql`, down-и равшан дорад |

## Рискҳо ва кори боқимонда

1. Snapshot-и маҳаллӣ ҳамаи маҳсулоти Toplane/ALU/Leak Studio-ро надорад; барои ҳисобҳои ниҳоӣ overview-ро дар production бо админ санҷед, бе нишон додани калидҳо.
2. Пеш аз сохтани воридкунии атомарӣ бояд барои ҳар таъминкунанда mapping-и SKU, асъор ва қоидаи пешниҳоди нарх тасдиқ шавад.
3. Ин branch ба production deploy нашудааст. Барои сервер танҳо баъд аз санҷиши алоҳида migration/rollback ва endpoint-ҳои provider-specific иҷозат дода шавад.
