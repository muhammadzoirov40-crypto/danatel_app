# HANDOFF — Variant A: Admin win_prob is the single source of truth

## Decisions (Variant A)
1. **Admin win_prob is the single source of truth** for win/loss in "shoot" mode. The tier win_prob values (45%, 42%, 38%, 33%) from `penalty_config.json` / `DEFAULT_CONFIG` determine the outcome via the existing `_roll(tier["win_prob"])` RNG in `penalty.py:337`.
2. **Miss outside the goal and on the post/bar is forced** — `classify_frame()` in `penalty_logic.py` checks geometry *before* any RNG roll. If the aim point is outside the goal rectangle, on the post, or on the bar, the result is always "miss" with no random roll. This preserves the admin win_prob exactly for aims inside the goal.
3. **One random decision per shot** — the existing `_roll(tier["win_prob"])` in `penalty.py:337` is the one and only win/loss RNG call. `settle_shot()` in `penalty_logic.py` must NOT decide win/loss and must NOT call `random.random()` for that end. The `random` module may only be used for cosmetic keeper positions.
4. **Keeper placement rules** (cosmetic, depends on result):
   - **goal**: keeper dives AWAY from the ball, farther than keeper reach (`KEEPER_REACH = 0.150`)
   - **saved**: keeper reaches the ball point (within the reach)
   - **miss**: ball stays at aim point (outside frame/post/bar), keeper dives near centre
5. **`x`, `y`, `speed`, `speed_level` must NOT change the probability** — they are only stored/audited and used for animation coordinates.
6. **No database schema change** — `_ensure_missing_columns()` auto-adds nullable columns at startup.
7. **Fail-closed guard**: if `(result == "goal") != win_final`, or if `miss_reason is not None and win_final`, raise an internal error so the transaction rolls back and nobody is paid.

## Phases Done (in this run)
- **Phase 0**: File review and diff creation (`penalty/STEP1.diff`, `penalty/STEP_ALL.diff`)
- **Phase 1 (Step 1)**: `resolve_shot()` geometry/keeper split; `settle_shot()` pure function added; `win: bool` param (no default); geometric miss forces `win_final=False`; fail-closed guards in `resolve()`
- **Phase 1 B**: Pure test file `backend/tests/pure_test/test_penalty_free_aim_pure.py` with seeded `random.Random`, 200k rounds per case, all 4 admin tiers verified
- **Phase C**: `speed_level` mapping (0→green, 1→yellow, 2→red); zone-only requests `{mode, bet, zone}` continue to work unchanged; defend mode unaffected; `resolve()` accepts `speed_level=None` for zone-only

## Phases NOT Done
- **Phase D**: Idempotency key design and implementation (adds `idempotency_key` column, lookup with `SELECT ... FOR UPDATE` in same transaction)
- **Phase E**: Frontend wiring (Penalty.tsx, PenaltyFreeAim.tsx speed_level sending, idempotency_key retry, miss_reason server texts animation)

## Rules (do NOT violate)
- **No deploy**, no `deploy-frontend.sh`, no nginx touch, no sudo
- **No real bets**, no real database writes during testing
- **One step at a time** — commit after each, report, wait for "go"
- **Never import `app.main` or `app.database`** (they call `init_db()` which ALTERs the real DB)
- **Branch**: `penalty-free-aim` only

## Committed State
- Commit `0699f42` (Phase C) — speed_level mapping; zone-only unchanged; defend mode unaffected
- Commit `0f9cff4` (Phase 1 B) — pure test file with 200k rounds, seeded RNG, 4 admin tiers
- Commit `36d43d9` (Step 1 refinements) — ball clamped inside goal; settle_shot guards; keeper placement rules
- Commit `ba8d319` (Step 1) — settle_shot() pure function; resolve() uses win_final from _roll(); fail-closed guards; geometric miss forces win=False
- Commit `ee0a92d` — original safe point at 33475a2

## Modified files
- `backend/app/games/penalty_logic.py` — `resolve_shot()` split; new `settle_shot()` pure function
- `backend/app/services/penalty.py` — `resolve()` uses `settle_shot()`; speed_level 0/1/2 mapping; fail-closed guards
- `backend/tests/pure_test/conftest.py` — path setup for test imports
- `backend/tests/pure_test/test_penalty_free_aim_pure.py` — 200k rounds per case, 4 tiers, all verifications
- `penalty/STEP1.diff` — Phase 0 diff
- `penalty/STEP_ALL.diff` — Full diff from safe point

## Not modified
- No real database, no frontend deployment beyond PenFreeAim component, no sudo
- No idempotency_key enforcement (Phase D not done)
- No frontend redesign (Phase E not done)

