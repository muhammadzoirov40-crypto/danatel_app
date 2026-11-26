# MY_IDS_REMOVAL_AUDIT

## Root Cause
The "Фармоишҳои ман" (My Orders) page has a two-tab interface where the second tab "IDҳои ман" shows user's game IDs. This feature is not needed - the page should show only the orders list.

## Deprecation Plan
- Remove the second tab and all UI related to game IDs from the My Orders page
- Keep the backend `GameId` model and `/api/game-ids` API (orders still need to snapshot `player_nickname`)
- Remove only frontend UI components, routes, and translations
- Do NOT drop the database table

## Audit Table

| Item | Where used | Safe to delete? |
|------|-----------|----------------|
| `GameIdCard.tsx` component | Only used in `MyOrders.tsx` tab "IDҳои ман" | YES - remove |
| `GameId` import in `MyOrders.tsx` | Imported from types, used for `GameIdCard` | YES - remove from this page |
| `api.gameIds()`, `api.createGameId()`, `api.updateGameId()`, `api.deleteGameId()` | Used in `MyOrders.tsx` only | YES - remove from this page, keep in api client |
| `GameId[] ids` state in MyOrders | Only for the IDs tab | YES - remove |
| `updateGameId()` / `deleteGameId()` functions | Only for IDs tab | YES - remove |
| `rightLabel={t("tabIdsMine")}` in TwoPaneLayout | Only for IDs tab | YES - remove, simplify to single tab |
| `GameId` type in `types/index.ts` | Also used by backend schemas | NO - keep in types |
| `tabIdsMine` i18n key | Only in MyOrders page i18n | YES - remove |
| `idsColumn` i18n key | In i18n, used in orders column header | NO - keep |
| `noGameIds` i18n key | Only in MyOrders page | YES - remove |
| Backend `GameId` model, `/api/game-ids` router | Used by orders to snapshot nickname | NO - keep backend |
| Frontend `api/client.ts` game-ids methods | Only used in MyOrders page | YES - remove from client, keep in api file |

## Files to remove/modify
- `frontend/src/components/GameIdCard.tsx` — delete
- `frontend/src/pages/MyOrders.tsx` — remove tab bar, GameIdCard import/usage, ids state, update/delete functions, rightLabel
- `frontend/src/components/TwoPaneLayout.tsx` — simplify to show only one pane (or keep with single tab)
- `frontend/src/i18n/index.ts` — remove `tabIdsMine`, `gameIdsEmpty`, `gameIdsListHint`, `noGameIds` keys (4 languages × 3 sets = 12 entries)
- `frontend/src/api/client.ts` — remove game-ids methods (keep GameId type and other API methods)
- `backend/` — NO changes to models/routers (keep GameId model and game-ids router)

## Recommendation
After this run, the owner should verify that no other page or feature uses the removed My IDs UI. If later needed, the database migration `20261126_game_ids_and_nicknames.sql` can be kept and the feature re-added. For now, only frontend removal is required.