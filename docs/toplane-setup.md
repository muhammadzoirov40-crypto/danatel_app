# Пайвасткунии Toplane B2B

Интегратсия дар backend ҷойгир аст ва калиди Toplane ба браузер намеравад.

## Танзими муҳит

Дар `backend/.env` танҳо дар сервер ин тағйирёбандаҳоро гузоред:

```env
TOPLANE_API_URL=https://toplaneb2b.com/api/v1
TOPLANE_API_KEY=<калиди нав аз кабинети Toplane>
TOPLANE_WEBHOOK_SECRET=<secret-и webhook, агар webhook фаъол бошад>
```

Калиде, ки дар чат ё лог фош шудааст, бояд дар кабинети Toplane фавран бекор ва аз нав
бароварда шавад. Калидро ба Git, frontend, скриншот ё Telegram нагузоред.

## Чӣ пайваст шудааст

- `GET /api/admin/toplane/me` — кабинет ва баланс барои админ (танҳо хондан).
- `GET /api/admin/toplane/catalog` — каталоги Toplane бе илова кардани мол ба база.
- `GET /api/admin/toplane/catalog/{category_id}` — майдонҳо ва номиналҳо.
- `GET /api/admin/toplane/prices?ids=a,b` — нархҳои гурӯҳӣ.
- `POST /api/games/{slug}/lookup` — fallback-и санҷиши ID тавассути `/check-id`.
- Провайдери маҳсулот бо `provider=toplane` фармоишро ба `POST /orders` мефиристад.
  Барои SKU формати `categoryId|offerId` истифода мешавад; агар `|` набошад, slug-и бозӣ
  ҳамчун category ва SKU ҳамчун offer истифода мешавад.
- `POST /api/webhook/toplane` — қабул кардани `order.fulfilled` ва `order.refunded`.
  Имзои `x-toplane-signature` бо HMAC ва маҳдудияти 5 дақиқа санҷида мешавад.
- Агар webhook наояд, poller-и мавҷуда `GET /orders/{id}`-ро истифода мебарад.

## Бехатарӣ ва санҷиш

Фармоиши воқеӣ ё санҷиши ID-и воқеӣ аз муҳити таҳия иҷро нашуд. Тестҳо танҳо имзои
webhook ва конфигуратсияи калидро бо маълумоти mock месанҷанд. Пеш аз фаъол кардани
маҳсулот дар production аввал `/api/admin/toplane/catalog`-ро хонда, `categoryId` ва
`offerId`-ро бо маҳсулоти мавҷудаи худ дастӣ мувофиқ кунед. Синхрони автоматии молҳо
илова нашудааст, то SKU, ном ва нархи ҳозира бе тасдиқи админ тағйир наёбад.

Дар кабинети Toplane webhook-ро ба суроғаи зерин гузоред:

```text
https://<домени-шумо>/api/webhook/toplane
```

Secret-и баргардондашударо ба `TOPLANE_WEBHOOK_SECRET` гузоред. Калиди API барои
пур кардани баланс дар код истифода намешавад; пополнение аз кабинети Toplane анҷом
меёбад.
