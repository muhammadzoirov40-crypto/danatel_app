# Bonus UI: 3-Day Tracker + Quick Amounts — Final Report

## Branch
`bonus-ui-3days-quick-amounts` (from `topup-bonus`, HEAD=`722f184`)

## Files Changed — Backend (3 files)

### `backend/app/models/__init__.py`
- Added `summary_days: Mapped[int]` column to `TopupBonusSettings` (default=3, server_default="3")
- Added `quick_amounts: Mapped[str | None]` column (JSON, default null → falls back to [10,20,50,100,300,500])

### `backend/app/services/topup_bonus.py`
- Added `_parse_quick_amounts()` — JSON string → `[int, ...]` (fallback [10,20,50,100,300,500])
- Added `_dump_quick_amounts()` — `[int, ...]` / string → JSON string for DB
- Added `summary(db, user_id, *, days=None) -> dict` function:
  - Returns `{days, total_amount, total_bonus, series:[{index,label,amount,bonus,count,topped_up}]}`
  - Aggregates APPROVED `BalanceRequest.amount_tjs` only
  - Day boundaries via existing `_dushanbe_day_start` (Asia/Dushanbe UTC+5:30)
  - Per-tier bonus: 100→+10, 300→+30, 500→+50
  - Redis+local cache (TTL=10s), keyed `topupbonus:summary:{user_id}:{n}`
  - Cache invalidation on new top-ups, reverses, admin setting changes
- `update_settings()` now handles `summary_days` (1–90) and `quick_amounts` (JSON array)
- `_drop_user_summary_cache()` / `_drop_summary_cache()` for TTL eviction

### `backend/app/routers/topup_bonus.py`
- Added `GET /api/topup-bonus/summary?days=N` (authenticated user route):
  - `days` Query: 1–90, default omitted → reads `summary_days` from settings
  - Returns same shape as `summary()` service function
- `GET /api/admin/topup-bonus/settings` now returns/updates `summary_days` and `quick_amounts`
- `public_tiers` response now includes `quick_amounts` field

### `backend/tests/test_topup_bonus.py` (+ new tests)
- `test_summary_requires_auth` — 401 without token
- `test_summary_empty_three_days` — zeros + correct day labels ["2 рӯз пеш", "Дирӯз", "Имрӯз"]
- `test_summary_days_param` — day=1, default=3, validation ge=1 le=90
- `test_summary_admin_days_setting` — admin PATCH updates summary_days; front-end reads new value
- `test_summary_counts_only_approved` — pending/rejected = 0; approved counts
- `test_summary_day_boundary_dushanbe` — midnight boundaries (today/yesterday/before) via `_dushanbe_day_start`
- `test_summary_admin_days_setting` — round-trip admin default
- `test_summary_*` also covers quick-amount backend: `test_quick_amounts_default`, `test_quick_amounts_admin_update`, `test_quick_amount_bonus_labels`

## Files Changed — Frontend (4 files)

### `frontend/src/types/index.ts`
- Added `TopupBonusSummaryDay`, `TopupBonusSummary` interfaces
- Added `summary_days: number;` to `TopupBonusSettings`
- Added `quick_amounts: number[];` to `TopupBonusTiers`

### `frontend/src/api/client.ts`
- Added `topupBonusSummary: (days=3) => request<TopupBonusSummary>(...)` method
- Added `TopupBonusSummary` to import list

### `frontend/src/components/BonusCard.tsx` (main UI — 3-day tracker)
- Fetches tiers + summary on mount; states: loading (skeleton), error (retry), empty (zeros + text + topup button), card with tracker
- Tracker renders 3 pills: "Имрӯз", "Дирӯз", "2 рӯз пеш" (oldest → today)
- Count-up animation for total amount (off if `prefers-reduced-motion`)
- Empty state: "Ҳанӯз пур накардаед. Имрӯз оғоз кунед!" + "Пур кардан" button
- Shows summary line: "Дар 3 рӯз пур кардед: 400 sm + 10 sm бонус = 410 sm"
- Retains existing error card + retry behavior
- WebSocket + 15s polling fallback for live updates (via `openRealtime` + token check)

### `frontend/src/components/TopUpModal.tsx` (quick-amount chips)
- Replaced three bonus cards + PRESETS grid with single 3-column × 2-row chip grid
- Quick amounts from `bonusTiers?.quick_amounts` or default [10,20,50,100,300,500]
- Each chip shows: amount, bonus label (e.g., "+10 sm", "+30 sm", "+50 sm"), badge "БЕШТАР ФОИДА" on 500 chip
- Green selection highlight; instant pay-button text update
- Summary line: "Шумо мегиред: 250 sm + 10 sm бонус = 260 sm" (formula: `{amount} sm + {bonus} sm бонус = {total} sm`)
- No-bonus amounts show: "Шумо мегиред: 20 sm"
- Pay button: "Пардохт кунед — 100 sm" (was `TJS`, now `sm`)
- Custom amount field still supported; chips deselect on custom input
- Admin `TopupBonusAdmin`: input for `summary_days` (1–90) and quick amounts (comma-separated), saves to settings

### `frontend/src/components/TopupBonusAdmin.tsx` (admin UI)
- Reads `summary_days` and `quick_amounts` from settings
- Input for `summary_days` (number 1–90), default 3
- Input for quick amounts (text, default "10, 20, 50, 100, 300, 500")
- `saveSettings` payload includes both fields; toast confirms

### `frontend/src/i18n/index.ts` (Tajik/Russian/English/Uzbek)
New keys added (all 4 languages):
- `tbDaysTotal`: "Дар {days} рӯз пур кардед: {amount} sm" (TJ) / "За последние {days} дней пополнений: {amount} sm" (RU) / "Total topped up over last {days} days: {amount} sm" (EN) / "Oxirgi {days} kun uchun topshirish: {amount} sm" (UZ)
- `tbBonusTotal`: "Бонуси гирифташуда: +{bonus} sm" / "Выплаченный бонус: +{bonus} sm" / "Bonus received: +{bonus} sm" / "Bonus yig'ilgan: +{bonus} sm"
- `tbEmpty`: "Ҳанӯз пур накардаед. Имрӯз оғоз кунед!" / "Пока пополнений не было. Сегодня начните пополнять!" / "No top-ups yet. Start today!" / "Hozircha topshirish yo'q. Bugun boshlang."
- `tbLoading`: "Боргирӯ..." / "Загрузка..." / "Loading..." / "Yuklanmoqda..."
- `tbSummaryDays`: "Рӯзи ҳамоёби 3-рӯзи пур кардан (tracker)" / "Дней для трекера пополнений" / "Days for the top-up tracker" / "Topup tracker uchun kunlar"
- `topupQuickAmounts`: "Маблағро интихоб кунед (sm):" / "Выберите сумму (sm):" / "Choose an amount (sm):" / "Summani tanlang (sm):"
- `topupBonusBest`: "Бештар фоида" / "Выгоднее всего" / "Best value" / "Tez yoriq"

## New Endpoint
**`GET /api/topup-bonus/summary?days=N`**
- Authenticated user route
- Query param `days` (1–90, default from `TopupBonusSettings.summary_days` = 3)
- Returns: `{days, total_amount, total_bonus, series:[{index,label,amount,bonus,count,topped_up}]}`
- Aggregated in DB over last N Dushanbe days, APPROVED `BalanceRequest` only
- Redis cache (TTL 10s)

## Admin Settings (no code changes needed after initial setup)
- `summary_days` (integer, default 3, range 1–90) — editable in admin "Бонусҳо" panel
- `quick_amounts` (JSON array of ints, default [10,20,50,100,300,500]) — also editable as comma-separated text

## Test Results
- Backend: `python -m pytest -q` → **234 passed, 3 skipped** (all `test_*` in `test_topup_bonus.py` + full suite)
- Frontend: `npx tsc --noEmit` → **CLEAN**
- Frontend: `npx vite build` → **CLEAN** (dist output OK)

## Manual Smoke Test Checklist
| # | Test | Expected |
|---|------|----------|
| 1 | Open home page (320px & 390px viewport) | Tracker pills appear below bonus offer: "Имрӯз / Дирӯз / 2 рӯз пеш" |
| 2 | User with no top-ups | "Ҳанӯз пур накардаед. Имрӯз оғоз кунед!" + "Пур кардан" button; amounts 0 |
| 3 | User with approved top-ups (100+300+500) | Series shows 3 days; amounts & bonuses correct; "БЕШТАР ФОИДА" badge on 500 chip |
| 4 | Change `summary_days` via admin to 5 | Tracker shows 5 day pills; `GET /api/topup-bonus/summary?days=5` returns 5 entries |
| 5 | Chip selection in TopUpModal | Selecting 100/300/500 enables bonus label; 10/20/50 shows no bonus; badge on 500 |
| 6 | Pay button text | Shows "Пардохт кунед — X sm" (not TJS) |
| 7 | Light/dark mode | Cards round 20–24px, tap targets ≥44px, 8px grid, colors switch |
| 8 | Reduced-motion (OS setting) | Count-up animation disabled; numbers appear instantly |
| 9 | Admin panel: update summary_days & quick_amounts | Settings saved; frontend reflects new values after refresh |
|10| Backend pytest suite passes | 234 passed, 3 skipped (verified) |

## Version Bump
- Frontend `dist` → bump `sw.js` cache version from `donatshop-v28` to `donatshop-v29`
- Backend uvicorn restarted with new code; `ADMIN_VERSION = "v14.1 · 27.11.2026"` (unchanged)

## End of Report