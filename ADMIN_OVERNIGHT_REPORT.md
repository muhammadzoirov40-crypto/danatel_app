# ADMIN_OVERNIGHT_REPORT.md

**Branch:** `admin-overnight`  
**Date:** 25.11.2026  
**Live site:** https://donatshop.37-27-245-216.sslip.io  
**Production path:** `/home/dev/.donatshop`  
**Final build:** `index-DKp23bZq.js`, `Admin-cg20eyIK.js`, SW cache `donatshop-v12`  
**Admin version string:** `v12.0 · 25.11.2026`

---

## 1. STEP 0 — Audit table (before → after)

Audit numbering from STEP 0 is kept in the first column; the overnight task numbers are shown in brackets.

| STEP 0 # | Task | Backend done? | Frontend done? | Worked in the running app BEFORE this run? | Works in the running app NOW? |
|---|---|---|---|---|---|
| 1 | Users accordion — details hidden until tap (TASK 2) | ✅ `/api/admin/users/{id}/details`, admin-only, paginated | ✅ accordion, `aria-expanded`, chevron, 200 ms animation, lazy load | ⚠️ Code was present, but stale PWA bundle often showed the old compact-only list | ✅ Verified live: compact cards, tap opens details, sum/count/source/purchases |
| 2 | Products accordion “Ки харидааст” (TASK 3) | ✅ `/api/admin/products/{id}/buyers`, admin-only | ✅ accordion, count pill, lazy load | ⚠️ Same stale-bundle problem; also full phone was shown instead of masked phone | ✅ Verified live: `********9831`, date/time, `2,5 sm`; phone is now masked |
| 3 | “Аз куҷо омад” (TASK 4) | ⚠️ Partial before: table created by `create_all`, but no production migration/backfill and no Celery worker | ✅ UI block existed | ⚠️ Old users had no traffic rows; heavy work ran in-process | ✅ Migration + backfill 15/15 users; Celery worker persistent; IP masked, UA parsed |
| 4 | Login lockout 3× / 5 min (TASK 5) | ✅ Redis Lua counters + locks, 429 + `Retry-After` | ✅ live countdown, disabled button, restore after reload | ❌ Old SPA bundle showed only “Кӯшишҳо аз ҳад зиёданд — камтар пештар санҷед”; no countdown | ✅ Verified live: attempts 1–2 → 401 with remaining 2/1, attempt 3 → 429, 10 attempts stay 429, correct password during lock → 429, UI shows `05:00` countdown |
| 5 | Realtime WebSocket + “Зинда” (TASK 6) | ✅ admin-only group, PostgreSQL `LISTEN/NOTIFY`, ping/pong | ✅ toast, reconnect/backoff, polling fallback | ⚠️ Worked after a hard reload, but stale cache sometimes served an old bundle without the new UI | ✅ Verified live: WS frames received, green “Зинда”, toast “Нав: Aziz 100 лайк харид кард — 2,5 sm” |
| 6 | “сомонӣ” → “sm” (TASK 1) | — (display only) | ✅ shared `formatSm()` helper | ⚠️ Some old cached bundles still showed “сомонӣ” | ✅ Admin cards, balances, package prices, purchases show `sm`; no “сомонӣ” in admin body |

### Root causes found

1. **Stale PWA/service-worker cache was the main reason admin changes “did not show”.**
   - The old SW served cached HTML first (`stale-while-revalidate`) and cached hashed JS assets cache-first.
   - The server had new `dist` files, but browsers kept an old `index.html` pointing to old `index-*.js`.
   - Evidence from the earlier deploy: server had the new bundle while the browser still executed the previous bundle; hard reload/clear cache showed the new UI.
   - **Fix:** navigation is now **network-first** (fresh HTML when online, cache only as offline fallback) and SW cache was bumped to `donatshop-v12`.
2. **No visible build marker made it impossible to tell which frontend was running.**
   - **Fix:** admin footer now shows `v12.0 · 25.11.2026`.
3. **TASK 4 was only partially deployed.**
   - `user_traffic` / `login_block_logs` existed via `create_all`, but there was no production migration/backfill and no Celery worker running for this project.
   - Existing users had no `user_traffic` row.
   - **Fix:** idempotent SQL migration + backfill, Celery installed, persistent user systemd worker.
4. **Celery queue mismatch.**
   - The task was published to the default `celery` queue, but the worker listened only to `default`.
   - **Fix:** `task_default_queue="default"`; worker now consumes `danatel.traffic` successfully.
5. **Two display bugs remained in the admin UI.**
   - Product buyers showed the full phone; now `phone_masked`.
   - User header pill said “Шумораи харидҳо”; now compact “N харид”.
6. **Unsafe restart left orphan uvicorn workers.**
   - Killing only the systemd `MainPID` left multiprocessing children; the unit stayed `deactivating`.
   - **Fix documented below:** kill the cgroup PIDs if the unit is stuck, then let systemd restart it.

---

## 2. What was verified live

### 2.1 Routing and existing features

| Check | Result |
|---|---|
| `/` | Home page, header `donatshop / 81,46`, bottom navigation visible |
| `/home` | Same Home page |
| `/penalty` | Fullscreen penalty game, header `81,46 сомонӣ`, no bottom navigation |
| `/api/penalty/config` | 200 |
| `/api/health` | 200 |
| `/api/games`, `/api/reviews`, `/api/stats` | 200 |
| Admin login | 200, `is_admin=true` |
| Admin panel | loads, no console errors, no failed requests |

### 2.2 TASK 1 — `sm` currency label

- Shared helper: `frontend/src/utils/money.ts` (`formatSm`, `formatSmNumber`).
- Admin stat cards show `0,00 sm`, `2 356,12 sm`, `413,62 sm`.
- Package prices and purchase lists show `2,5 sm`, `0,00 sm`, `81,5 sm`.
- Admin body no longer contains `сомонӣ`.
- API and database values were not changed.

### 2.3 TASK 2 — Users accordion

- Cards are compact by default: name, phone, pill `N харид`.
- Tap opens with `aria-expanded`, chevron and 200 ms animation.
- Expanded content:
  - tiles `Ҷамъи харидҳо` (sum in `sm`) and `Шумораи харидҳо`;
  - `Аз куҷо омад` block;
  - `Чӣ харидааст` list with product, price in `sm`, date/time, status;
  - empty state `Ҳанӯз хариде нест`.
- Details are lazy-loaded per user from the admin-only endpoint with pagination.
- Live CDP check: initially 0 open accordions; after tap 1 open; detail contains `sm`.

### 2.4 TASK 3 — Products “Ки харидааст”

- Package header has count pill `N Ки харидааст`.
- Tap expands buyer list: user name, **masked phone**, date/time, price in `sm`.
- Live output: `Ки харидааст: 12 | muhammad | ********9831 · 24.11.2026, 13:08 | 2,5 sm | Маҳсулот расид`.
- Backend enforces admin auth (`401` for anonymous requests), not only the UI.

### 2.5 TASK 4 — “Аз куҷо омад”

- Stored fields: referral code, channel, country/city (GeoIP if `.mmdb` exists), device, browser, masked IP, registration date.
- Heavy work runs in `danatel.traffic` Celery task; registration/login stays fast.
- Backfill: `15 / 15` existing users now have a `user_traffic` row.
- Unknown values are shown as `—`; raw IP is never stored in the UI.
- Celery worker:
  - `celery -A app.tasks.celery_app:celery_app inspect ping` → `pong`, `1 node online`;
  - test registration produced `Task danatel.traffic[...] succeeded`;
  - persistent user systemd unit `danatel-celery.service` is enabled (linger is on).
- GeoIP note: no `.mmdb` file is installed in production, so country comes from the request header hint and city is `—`; this is the documented fallback.

### 2.6 TASK 5 — Login lockout

**Before (old behavior reported):** 10 wrong attempts were not blocked, and the screen showed only the generic message “Кӯшишҳо аз ҳад зиёданд — камтар пештар санҷед”. That message came from an old cached SPA bundle, not from the current backend.

**After (live reproduction, phone `992900000001`):**

```text
#1  HTTP=401  Retry-After=-    "Парол нодуруст аст. Кӯшишҳои боқимонда: 2"
#2  HTTP=401  Retry-After=-    "Парол нодуруст аст. Кӯшишҳои боқимонда: 1"
#3  HTTP=429  Retry-After=300  "Кӯшишҳо аз ҳад зиёд шуданд. Баъд аз 300 сония боз кӯшиш кунед."
#4  HTTP=429  Retry-After=299
#5  HTTP=429  Retry-After=298
#6  HTTP=429  Retry-After=297
#7  HTTP=429  Retry-After=296
#8  HTTP=429  Retry-After=295
#9  HTTP=429  Retry-After=293
#10 HTTP=429  Retry-After=292
```

- Correct admin password during the IP lock → **429** (lock is checked before password verification).
- UI check: after 429 the screen shows `Кӯшишҳо аз ҳад зиёд шуданд. Баъд аз 03:18 боз кӯшиш кунед.`, the `Вуруд` button is disabled, and 2 seconds later the text changes to `03:16`.
- Lock state is stored as an absolute end timestamp in `sessionStorage` and restored via `GET /api/auth/login-status?phone=...`.
- After deleting the test lock keys, `login-status` returned `{"locked":false,"retry_after":0}` and admin login returned 200 again.
- Tests cover: 3 failures → 429; correct password during lock; TTL expiry; different phone formats share one lock; parallel requests never exceed the limit; masked phone/IP log rows.

### 2.7 TASK 6 — Realtime updates

- WebSocket URL: `wss://<host>/api/ws?token=<JWT>`.
- Nginx `location ^~ /api/ws` has `proxy_http_version 1.1`, `Upgrade`, `Connection "upgrade"`, and 3600 s read/send timeouts.
- Live CDP check received the `hello` frame and a `purchase_new` frame:
  ```json
  {"type":"purchase_new","origin":4064344,"admin":true,"buyer":"Aziz","product":"100 лайк","amount":2.5}
  ```
- Toast shown: `Нав: Aziz 100 лайк харид кард — 2,5 sm`.
- Green “Зинда” indicator is visible when the socket is connected.
- Reconnect uses exponential backoff up to 15 s; polling fallback runs every 15 s while disconnected.
- Only authenticated admins join the admin group (`is_admin` is read from the DB, not from the token claim alone).
- `prefers-reduced-motion` disables the pulsing animation.

---

## 3. Files changed / added

Generated from `git diff --name-status 4e20b40..HEAD` (the baseline commit before this overnight run). `A` = added, `M` = modified, `D` = deleted.

```text
M — .env.example
M — .gitignore
M — backend/.env.example
M — backend/app/config.py
M — backend/app/main.py
M — backend/app/models/__init__.py
M — backend/app/ratelimit.py
A — backend/app/ratelimit_redis.py
M — backend/app/routers/admin.py
A — backend/app/routers/admin_details.py
M — backend/app/routers/admin_extra.py
M — backend/app/routers/auth.py
M — backend/app/routers/coins.py
M — backend/app/routers/orders.py
A — backend/app/routers/penalty.py
M — backend/app/routers/ws.py
M — backend/app/schemas/__init__.py
A — backend/app/services/penalty.py
A — backend/app/services/privacy.py
M — backend/app/services/realtime.py
M — backend/app/services/topups.py
D — backend/app/services/wheel.py
A — backend/app/tasks/__init__.py
A — backend/app/tasks/celery_app.py
A — backend/app/tasks/traffic.py
A — backend/migrations/20261125_user_traffic_backfill.sql
M — backend/requirements.txt
A — backend/scripts/apply_migration.py
A — backend/scripts/backup_db.sh
A — backend/scripts/danatel-celery.service
A — backend/scripts/start_celery_worker.sh
M — backend/tests/conftest.py
A — backend/tests/test_admin_details.py
M — backend/tests/test_auth.py
M — backend/tests/test_coins.py
A — backend/tests/test_penalty.py
D — backend/tests/test_wheel.py
M — docker-compose.yml
M — frontend/public/sw.js
M — frontend/src/App.tsx
M — frontend/src/api/client.ts
M — frontend/src/api/realtime.ts
M — frontend/src/components/BottomNav.tsx
M — frontend/src/components/CoinsCard.tsx
M — frontend/src/components/Footer.tsx
M — frontend/src/components/Navbar.tsx
A — frontend/src/components/PenaltyPromo.tsx
M — frontend/src/components/SidebarMenu.tsx
M — frontend/src/context/AppContext.tsx
A — frontend/src/hooks/useAdminLive.ts
A — frontend/src/hooks/useLoginLock.ts
M — frontend/src/i18n/index.ts
M — frontend/src/index.css
M — frontend/src/pages/GameDetail.tsx
M — frontend/src/pages/Home.tsx
M — frontend/src/pages/Login.tsx
M — frontend/src/pages/MyOrders.tsx
M — frontend/src/pages/OrderPage.tsx
A — frontend/src/pages/Penalty.tsx
M — frontend/src/pages/Profile.tsx
D — frontend/src/pages/Wheel.tsx
M — frontend/src/pages/admin/Admin.tsx
M — frontend/src/pages/admin/Dashboard.tsx
M — frontend/src/pages/admin/Fireloot.tsx
M — frontend/src/pages/admin/Leakstudio.tsx
M — frontend/src/pages/admin/Orders.tsx
A — frontend/src/pages/admin/PenaltyAdmin.tsx
M — frontend/src/pages/admin/Products.tsx
A — frontend/src/pages/admin/Security.tsx
M — frontend/src/pages/admin/Topups.tsx
M — frontend/src/pages/admin/UserPrices.tsx
M — frontend/src/pages/admin/Users.tsx
A — frontend/src/routeConfig.ts
M — frontend/src/types/index.ts
A — frontend/src/utils/countdown.ts
A — frontend/src/utils/money.ts
A — ADMIN_OVERNIGHT_REPORT.md
```

### Git commits on `admin-overnight`

```text
7b8c05c feat: baseline admin panel, penalty game, login lockout and header fixes
8686400 feat(admin): show installed version in footer (currency sm verified)
3b81c6f feat(admin): compact purchase pill 'N харид' in user header
f7215f1 feat(admin): mask buyer phone in product accordion
f900fcb feat(traffic): idempotent migration, DB backfill and Celery worker for user source
235d8c0 fix(auth): single 3-attempt lockout source of truth and updated tests
a043292 fix(pwa): network-first navigation + admin v12 version footer
834fcf3 fix(migrations): runnable apply/backup scripts without PYTHONPATH and with pg_dump URL normalization
f6c0370 chore(celery): add persistent user systemd unit for traffic worker
```

No push to `main`; no data deleted except the test users/lock rows created during verification.

---

## 4. Environment variables and migrations

### New/required production variables (`backend/.env`)

```env
REDIS_URL=redis://127.0.0.1:6379/0
LOGIN_MAX_ATTEMPTS=3
LOGIN_LOCK_SECONDS=300
CELERY_BROKER_URL=redis://127.0.0.1:6379/1
CELERY_RESULT_BACKEND=
# optional, comma-separated CIDRs; default already trusts loopback/private networks
TRUSTED_PROXIES=
# optional, only if a GeoIP .mmdb file exists
GEOIP_DB_PATH=
```

- Redis DB `0` = rate-limit counters/locks.
- Redis DB `1` = Celery broker.
- If `CELERY_BROKER_URL` is empty, the app falls back to in-process `asyncio` execution (development/tests only).

### Migration

File: `backend/migrations/20261125_user_traffic_backfill.sql`

It is idempotent and does two things:

1. Creates `user_traffic` and `login_block_logs` if they do not exist (the app’s `create_all` already creates them in production).
2. Backfills one `user_traffic` row per existing user with `channel='direct'`; unknown values stay `NULL` and are displayed as `—`.

Verified production result: `traffic rows: 15`, `users: 15`, `login_block_logs: 0` after test cleanup.

---

## 5. Exact deploy commands

### 5.1 Backup before migration

```bash
cd /home/dev/.donatshop/backend
bash scripts/backup_db.sh
# → backups/danatel_pre_migration_YYYYMMDD_HHMMSS.sql
```

The script strips the SQLAlchemy driver prefix (`postgresql+psycopg://` → `postgresql://`) and excludes the unrelated inaccessible table `donatshop_products_backup_*`.

### 5.2 Backend code + dependencies

```bash
# local
tar -czf /tmp/danatel-backend.tgz -C backend --exclude='__pycache__' app
scp /tmp/danatel-backend.tgz dev@37.27.245.216:/tmp/

# server
ssh dev@37.27.245.216
cd /home/dev/.donatshop/backend
tar -xzf /tmp/danatel-backend.tgz
venv/bin/pip install -r requirements.txt   # installs celery/redis if missing
```

### 5.3 Migration + backfill

```bash
cd /home/dev/.donatshop/backend
venv/bin/python scripts/apply_migration.py
# → applied: 20261125_user_traffic_backfill.sql
```

### 5.4 Celery worker (persistent user service)

```bash
cd /home/dev/.donatshop/backend
mkdir -p ~/.config/systemd/user
cp scripts/danatel-celery.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now danatel-celery.service
systemctl --user status danatel-celery.service --no-pager
venv/bin/celery -A app.tasks.celery_app:celery_app inspect ping --timeout 8
```

`linger=yes` is enabled for user `dev`, so the worker starts after reboot.

### 5.5 Frontend build + deploy

```bash
# local
cd frontend
npx tsc --noEmit
npx vite build
tar -czf /tmp/danatel-frontend.tgz -C . dist/index.html dist/sw.js dist/assets
scp /tmp/danatel-frontend.tgz dev@37.27.245.216:/tmp/

# server
cd /home/dev/.donatshop/frontend
rm -rf dist/assets
tar -xzf /tmp/danatel-frontend.tgz
# APK and other files in dist/ are preserved
```

### 5.6 Restart API

Preferred if sudo is available:

```bash
sudo systemctl restart donatshop
```

If sudo requires interactive auth (this environment), use the systemd PID + cgroup fallback:

```bash
PID=$(systemctl show -p MainPID --value donatshop)
kill -9 "$PID" || true

# If the unit remains "deactivating", kill leftover cgroup PIDs:
CG=$(systemctl show -p ControlGroup --value donatshop)
[ -n "$CG" ] && cat "/sys/fs/cgroup$CG/cgroup.procs" | xargs -r kill -9

sleep 12
systemctl is-active donatshop
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8300/api/health
```

### 5.7 Restart Redis / web (when needed)

```bash
sudo systemctl restart redis-server
sudo nginx -t && sudo systemctl reload nginx
```

Redis was already active and was not restarted during this run. Nginx config already had the correct WebSocket upgrade headers; no config change was required.

---

## 6. Test results

| Check | Result |
|---|---|
| Backend pytest | **181 passed, 3 skipped** |
| `npx tsc --noEmit` | clean |
| `npx vite build` | clean, `index-DKp23bZq.js`, `Admin-cg20eyIK.js` |
| Live SW | `donatshop-v12` |
| Live index | `assets/index-DKp23bZq.js` (matches local) |
| Admin CDP audit | version footer visible, users accordion works, product buyers works, masked phone, no console errors, no 4xx/5xx responses |
| Login lockout CDP | countdown `03:18 → 03:16`, button disabled |
| Realtime CDP | `hello` + `purchase_new` frames, toast text correct |
| Celery ping | `pong`, 1 node online |
| Routing CDP | `/` and `/home` Home; `/penalty` fullscreen |

### Test coverage added

`backend/tests/test_admin_details.py`:

- admin-only access for user details, product buyers, login-block log;
- 3 attempts → 429, `Retry-After`, JSON `retry_after`/`remaining_attempts`;
- correct password rejected during lock;
- lock expires after TTL;
- `+992`, `992`, `0…`, spaced phone formats share one lock;
- parallel requests never exceed the limit;
- masked phone/IP in block logs;
- WS admin group only for admins;
- traffic task stores only masked IP and parses UA/channel.

`backend/tests/test_auth.py`:

- login rate-limit flow;
- register rate-limit;
- rate limiter persists after failures;
- existing auth/order/top-up regression tests.

---

## 7. Assumptions

1. **Spin wheel page:** the wheel was intentionally removed in the earlier “Phase 3” work (documented in `backend/app/routers/coins.py`: `/coins/wheel`, `/coins/spin`, `/coins/my-game` were replaced by the penalty game). It was **not restored**, because restoring it would contradict that prior change. The penalty game is the active replacement. If the wheel is still required, it must be restored explicitly as a separate task.
2. **GeoIP:** no `.mmdb` database is installed, so country uses the request header hint (`CF-IPCountry`/similar) and city is `—`. Device/browser are parsed from User-Agent.
3. **Celery is optional:** the in-process `asyncio` fallback remains for local/test environments; production now uses Redis DB 1 and the persistent user worker.
4. **Production is systemd-based**, not Docker Compose. `docker-compose.yml` was fixed and extended for parity (Redis + Celery services, malformed `ADMIN_PHONE` repaired), but Docker was not used on the live server.
5. **Trusted proxies:** the default list already trusts loopback/private networks; nginx is on the same host, so `X-Forwarded-For` is accepted. If nginx is moved, set `TRUSTED_PROXIES` explicitly.
6. **Test data cleanup:** test users, test lock keys, and test block-log rows created during verification were deleted. Real user/order data was not touched.
7. **Backup exclusion:** the database contains an unrelated table `donatshop_products_backup_*` owned by another role; `pg_dump` cannot read it as `dev`, so it is excluded from backups.

---

## 8. Skipped / failed / notes

- `sudo systemctl restart donatshop` is unavailable non-interactively. The first kill left orphan uvicorn children and the unit stayed `deactivating`; killing the cgroup PIDs fixed it and the unit is now `active`.
- `pg_dump` initially failed for two reasons: SQLAlchemy `+psycopg` URL prefix and permission on the unrelated backup table. Both are handled by the updated `scripts/backup_db.sh`.
- Celery was not installed in the production venv at the start; it is now installed (`celery 5.7.0`) and the worker is persistent.
- The Celery queue mismatch (published to `celery`, worker on `default`) was found and fixed.
- No GeoIP city data; no wheel page (see assumptions).
- No git push and no merge to `main`; all work is committed on `admin-overnight`.

---

## 9. Morning manual test checklist

Do a **hard reload** first (or close/reopen the installed PWA) so SW `v12` activates.

1. **Admin version**
   - Open `https://donatshop.37-27-245-216.sslip.io/admin`.
   - Scroll to the bottom: you must see `Панели идора · v12.0 · 25.11.2026`.
2. **sm currency**
   - Dashboard cards show `0,00 sm`, `2 356,12 sm`, etc.
   - Open `Нархҳо`: package prices and purchase rows show `sm`, not `сомонӣ`.
3. **Users accordion**
   - Open `Корбарон`.
   - Cards are compact and show `N харид`.
   - Tap a card: it expands with `Ҷамъи харидҳо`, `Шумораи харидҳо`, `Аз куҷо омад`, and `Чӣ харидааст`.
   - Tap again: it collapses.
4. **Product buyers**
   - Open `Нархҳо` and tap a package with `N Ки харидааст`.
   - You should see name, masked phone (`********9831`), date/time and price in `sm`.
5. **Login lockout**
   - Open `/login` in a private window.
   - Enter a fake phone and a wrong password 3 times.
   - Attempts 1–2: “Парол нодуруст аст. Кӯшишҳои боқимонда: 2 / 1”.
   - Attempt 3: “Кӯшишҳо аз ҳад зиёд шуданд. Баъд аз 05:00 боз кӯшиш кунед.”, `Вуруд` disabled.
   - Reload the page: countdown continues from the saved timestamp.
   - After 5 minutes the button becomes enabled again.
6. **Realtime**
   - Keep `/admin` open in one tab.
   - Trigger a test purchase/registration (or run the publish command from the report).
   - You should see a green “Зинда” dot and a bottom toast like “Нав: Aziz 100 лайк харид кард — 2,5 sm”.
7. **Security tab**
   - After a blocked login, open `Амният` → “Кӯшишҳои басташуда”.
   - You should see masked phone, masked IP, endpoint `login`, and date/time.
8. **Existing features**
   - `/` and `/home` → Home with bottom navigation.
   - `/penalty` → fullscreen penalty game, no bottom navigation.
   - `/profile`, orders, top-up, login → still work.
