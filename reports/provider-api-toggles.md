# Ҳолати фаъол/хомӯш барои API-таъминкунандагон

## API-ҳои воқеӣ

Чор таъминкунанда аз `backend/app/routers/provider_health.py` гирифта шуданд; номи
нав ё пайвасти нав сохта нашуд:

| ID | Ном | Бозиҳо | Маҳсулот | Манбаи пайваст |
|---|---|---:|---:|---|
| `fireloot` | FireLoot | 8 | 190 | `products.provider` холӣ ё `fireloot` |
| `alu` | ALU | 0 | 0 | `products.provider=alu` ё `aluu` |
| `leakstudio` | Leak Studio | 0 | 0 | `products.provider=leakstudio` |
| `toplane` | Toplane B2B | 0 | 0 | `products.provider=toplane` |

Ҳисобҳо аз `backend/danatel.db`-и маҳаллии корӣ гирифта шудаанд, на аз базаи
production: дар ин snapshot ҳашт бозии FireLoot (190 маҳсулот) ҳастанд ва барои
се API-и дигар ҳоло сабти маҳсулот нест. Тестҳо mapping-и ALU, Leak Studio ва
Toplane-ро бо додаҳои озмоишӣ низ месанҷанд. `dc_wallet` дар health ҳамчун воситаи
пардохт ҳаст, аммо API-и бозӣ нест ва барои он toggle сохта нашуд.

## Чӣ тағйир ёфт

- Ҷадвали иловагии `provider_settings` бо `provider_id`, `enabled` ва `updated_at`
  илова шуд. Набудани сатри аввалия маънои фаъол буданро дорад, бинобар ин насби
  кӯҳна бе тағйири маълумот кор мекунад.
- Endpoint-и админ:
  `PUT /api/admin/providers/{provider_id}/enabled` бо бадани
  `{"enabled": true|false}`. Роут танҳо пас аз `commit` ҷавоби муваффақ медиҳад,
  ҳуқуқи админро аз сервер месанҷад ва калидҳои API-ро барнамегардонад.
- Ҳар тағйир дар `audit_logs` бо амали `provider_enabled_changed` сабт мешавад.
- `GET /api/admin/providers/health` ва `overview` ҳолати нигоҳдошташударо нишон
  медиҳанд.
- Каталоги оммавии `/api/games`, `/api/games/{slug}` ва B2B-алиас маҳсулоти API-и
  хомӯшро филтр мекунанд. Бозӣ танҳо вақте пинҳон мешавад, ки дигар маҳсулоти
  фаъоли API-и фаъол надошта бошад; барои бозии бисёрманбаъ маҳсулоти манбаъҳои
  фаъол боқӣ мемонанд.
- `POST /api/orders` пеш аз ҳисоб/сохтани фармоиш ҳолати таъминкунандаро месанҷад,
  бинобар ин харид аз API-и хомӯш бо хатои 409 рад мешавад. Фармоишҳои аллакай
  сохташуда ва маълумоти онҳо тағйир дода намешаванд.
- Ҳамин санҷиш ба callback-и хариди Telegram бот ҳам илова шуд, то тугмаи кӯҳнаи бот
  низ ҳангоми хомӯш будани API фармоиши нав насозад.
- Дар экрани «Таъминкунандагон» барои ҳар чор API тугмаи мустақили
  «Хомӯш кардан/Фаъол кардан» илова шуд. Ҳангоми интизорӣ тугма баста мешавад;
  паёми муваффақ танҳо баъд аз ҷавоби backend пайдо мешавад, хатогӣ алоҳида нишон
  дода мешавад.

## Файлҳои тағйирёфта

- `backend/app/models/__init__.py`
- `backend/app/services/provider_state.py`
- `backend/app/routers/provider_health.py`
- `backend/app/routers/games.py`
- `backend/app/routers/orders.py`
- `backend/app/bot/bot.py`
- `backend/migrations/20261231_provider_settings.sql`
- `backend/migrations/20261231_provider_settings.down.sql`
- `backend/tests/test_provider_toggle.py`
- `backend/tests/test_provider_health.py` (интизорӣ ба Toplane мутобиқ карда шуд)
- `frontend/src/api/client.ts`
- `frontend/src/types/index.ts`
- `frontend/src/pages/admin/SupplierOverview.tsx`
- `frontend/src/styles/admin-suppliers.css`

Файлҳои frontend-и дигар, ки дар working tree буданд, аз вазифаҳои қаблӣ мебошанд ва
дар ин кор тағйир дода нашуданд.

## Санҷиш

- `tests/test_provider_toggle.py`: **4 PASS** — нигоҳдорӣ баъди Session-и нав, ҳамаи
  чор toggle, audit, пинҳон/барқарор шудани маҳсулот ва сенарияи FireLoot бо 8 бозӣ.
- `tests/test_provider_toggle.py tests/test_supplier_overview.py tests/test_provider_health.py`:
  **8 PASS**.
- `npm run build`: **PASS** (`tsc -b` ва `vite build`). Танҳо огоҳии қаблан мавҷудаи
  калон будани чанд chunk боқӣ монд.
- `npm test`: **3 PASS**.
- `pytest -q` барои тамоми backend дар ин working tree: **254 fail, 175 pass, 41
  error**. Аксари хатогиҳо пеш аз ин вазифа аз онанд, ки муҳити тестӣ усули кӯҳнаи
  login-и phone/password-ро ғайрифаъол мекунад (`auth_method_disabled`); ин натиҷа
  ба toggle-ҳои нав вобаста нест. Санҷишҳои махсуси боло бомуваффақият гузаштанд.

## Migration ва иҷро

`init_db()` ҷадвали навро бо `create_all` месозад. Барои идоракунии дастӣ migration-и
up ва down дар `backend/migrations/` ҳаст. Пеш аз production backup ва санҷиш дар
staging лозим аст; дар ин кор production deploy нашуд.

## Навсозии санҷишӣ

- Менюи Telegram-бот низ ба ҳамин ҳолати API пайваст шуд: бозӣ ё маҳсулоти API-и
  хомӯшшуда дигар ба муштарӣ пешниҳод намешавад; callback-и кӯҳна ҳам фармоишро рад мекунад.
- Дар интерфейси админ ҷавоби `ok` ва `provider.enabled` пеш аз нишон додани паёми
  муваффақият санҷида мешавад. Дар вақти сабт тугма ғайрифаъол ва ҳолати боршавӣ намоён аст.
- `tests/test_provider_toggle.py`: **7 PASS** (ҳар чор API, устувории сессияи нав,
  каталоги муштарак ва сенарияи пинҳон/барқарор шудани 8 бозии FireLoot).
- `backend/venv/Scripts/python.exe -m compileall`: **PASS**.
- `frontend`: `npm run build` **PASS** (танҳо огоҳии мавҷудаи калон будани баъзе chunk-ҳо),
  `npm test`: **3 PASS**.

Дар snapshot-и маҳаллии `backend/danatel.db` ҳоло 8 бозӣ ва 190 маҳсулот танҳо бо
манбаи FireLoot ҳастанд; ҷадвали `provider_settings` ҳангоми оғози backend бо migration/
`Base.metadata.create_all` сохта мешавад. Барои ALU, Leak Studio ва Toplane калидҳои
конфигуратсия мавҷуданд, вале дар ҳамин snapshot маҳсулоти воридшуда нестанд; онҳоро
бе гирифтани каталоги воқеӣ ихтироъ накардам.
## Санҷиши иловагӣ

- `pytest tests/test_provider_toggle.py tests/test_supplier_overview.py tests/test_provider_health.py -q`: **9 passed**.
- Ин санҷишҳо нигоҳдории ҳолат баъди Session-и нав, чор API, пинҳон/барқарор шудани 8 бозии FireLoot, бозии муштарак, ҳисоботи админ ва сабти AuditLog-ро тасдиқ карданд.
