# UI Cleanup Report — The ABC of UI

**Branch:** `ui-cleanup` · **Commit:** `dfc3223` · **Date:** 25.11.2026 · **Scope:** frontend only (no backend/DB changes).

## 1. Audit table

Status legend: **used** = shared component rendered in a real app page; **duplicated** = the app already has its own working implementation; **unused** = only present in the showcase.

| # | name | status | where used / duplicate | decision |
|---|---|---|---|---|
| 1 | Toggle | used | admin `PenaltyAdmin` (“Фаъол”) | keep |
| 2 | Like Burst | unused | lab only | delete |
| 3 | Spinner | used | `UpdateToast` | keep |
| 4 | Progress Bar | unused | lab only (`ScrollProgress` is a different scroll indicator) | delete |
| 5 | Checkbox | unused | lab only | delete |
| 6 | Radio Group | unused | lab only | delete |
| 7 | Download | unused | lab only | delete |
| 8 | Upload | unused | lab only | delete |
| 9 | Open Folder | unused | lab only | delete |
| 10 | Doc Preview | unused | lab only | delete |
| 11 | Dot Loader | duplicated | hand-written `Loader2` spinners in OrderForm/TopUpModal/admin | delete (keep existing) |
| 12 | Skeleton | used | `MyOrders` loading state | keep |
| 13 | Sent | duplicated | own send buttons (`OrderForm`, `ReviewForm`) | delete |
| 14 | Menu Close | unused | lab only | delete |
| 15 | Search Expand | duplicated | admin `Users` always-visible search field | delete (expanding would change behavior) |
| 16 | Notification | unused | lab only | delete |
| 17 | Star Rating | duplicated | static stars in `Reviews` | delete |
| 18 | Range Slider | unused | lab only (no range input in app) | delete |
| 19 | Tab Switch | duplicated | admin tabs + `OrderForm` tabs | delete (existing tabs carry badges/lazy panels) |
| 20 | Grid/List | unused | lab only | delete |
| 21 | Ripple Tap | unused | lab only | delete |
| 22 | Accordion | duplicated | `Collapse` in admin `Users`/`Products` (lazy DOM + `inert`) | delete (existing is safer) |
| 23 | Modal Pop | duplicated | `window.confirm` in Products/Reviews/Topups | delete (replacing would change flow) |
| 24 | Toast | used | `App` provider + `Profile` copy feedback | keep |
| 25 | Avatar Stack | unused | lab only | delete |
| 26 | Charging | unused | lab only | delete |
| 27 | Equalizer | unused | lab only | delete |
| 28 | Play/Pause | unused | lab only | delete |
| 29 | Stepper | unused | lab only (amount fields are plain numeric inputs) | delete |
| 30 | Progress Ring | unused | lab only | delete |
| 31 | Card Flip | unused | lab only | delete |
| 32 | Drag to Sort | unused | lab only | delete |
| 33 | Swipe Delete | unused | lab only | delete |
| 34 | Typing | unused | lab only | delete |
| 35 | Float Label | unused | lab only | delete |
| 36 | Carousel | unused | lab only (native promo carousel exists) | delete |
| 37 | Connecting | unused | lab only | delete |
| 38 | Unlock — the task list calls it “Breathe”; no `Breathe` component exists in the repo, so `Unlock` was audited | unused | lab only | delete |
| 39 | Trash | unused | lab only | delete |
| 40 | Copy | duplicated → **reused** | `copyText` in Profile/OrderPage/MyOrders/admin | reuse for invite-code button |
| 41 | Day/Night | used | sidebar theme switch | keep |
| 42 | Bar Chart | unused | lab only | delete |

## 2. What was reused and where

- **Copy** (`frontend/src/components/ui/micro/Copy.tsx`): now renders the invite-code button in `pages/Profile.tsx`. Added optional `className`/`disabled` props so the app’s existing `btn-primary` styling is preserved; copies via `navigator.clipboard` with a textarea fallback, shows the translated “Copied” state and emits a success toast.
- Kept shared library: `Toggle`, `Spinner`, `Skeleton`, `Toast` (`ToastProvider` + `useToast`), `DayNight`, `Copy`, plus `useReducedMotion`. All have typed props, ARIA roles, keyboard support and reduced-motion handling. Barrel: `src/components/ui/micro/index.ts`.

Real-app usage map:
| Component | Page / feature |
|---|---|
| Toggle | `pages/admin/PenaltyAdmin.tsx` — “Фаъол” |
| Spinner | `components/UpdateToast.tsx` — PWA update indicator |
| Skeleton | `pages/MyOrders.tsx` — loading placeholders |
| Toast / useToast | `App.tsx` provider; `pages/Profile.tsx` copy feedback; `Copy` invite feedback |
| DayNight | `components/SidebarMenu.tsx` — theme switch |
| Copy | `pages/Profile.tsx` — invite link |

## 3. What was deleted

**Showcase:** `frontend/src/pages/UiLab.tsx`, `frontend/src/pages/AbcOfUi.tsx`, `frontend/public/abc-of-ui.html`; routes `/ui-lab`, `/abc-of-ui`, `/ui` and their lazy imports in `App.tsx`; the sidebar item “Намунаҳои UI” with its inline RU/UZ/EN/TJ strings and the now-unused `LayoutGrid` import. No i18n keys existed for the showcase.

**36 unused component files** in `frontend/src/components/ui/micro/`: Accordion, AvatarStack, BarChart, CardFlip, Carousel, Charging, Checkbox, Connecting, DocPreview, DotLoader, Download, DragToSort, Equalizer, FloatLabel, GridList, LikeBurst, MenuClose, ModalPop, Notification, OpenFolder, PlayPause, ProgressBar, ProgressRing, RadioGroup, RangeSlider, RippleTap, SearchExpand, SendButton, StarRating, Stepper, SwipeDelete, TabSwitch, Trash, Typing, Unlock, Upload.

**Styles:** `micro.css` was reduced from ~360 lines of component/keyframe rules to only the six kept components (and their keyframes: `mic-spin`, `mic-shimmer`, `mic-toast-in`).

**PWA:** `public/sw.js` cache bumped `donatshop-v14` → `donatshop-v15`; activation deletes all older caches, so old showcase bundles are evicted.

## 4. Removed dependencies

**None.** `package.json` already had no animation library (no framer-motion); dependencies are unchanged, so no lock-file update was needed. No heavy dependency was added during cleanup.

## 5. Bundle size before / after

| Measure | Before | After | Delta |
|---|---:|---:|---:|
| `dist/**/*.js` | 674,625 B | 644,617 B | −30,008 B (−4.4%) |
| `dist/**/*.css` | 185,883 B | 166,210 B | −19,673 B (−10.6%) |
| `dist/index.html` | 28,911 B | 28,911 B | 0 |
| `dist` total (incl. APK/static assets) | 12,348,001 B | 12,252,196 B | −95,805 B |

No `UiLab`/`AbcOfUi` chunk or `abc-of-ui.html` remains in `dist`.

## 6. Kept because of uncertainty (existing implementations retained)

- `components/Collapse.tsx` (admin Users/Products) — better suited than the deleted micro Accordion: lazy DOM mounting + `inert`.
- Hand-written `Loader2` spinners — many call sites with different sizes/colors; replacing all would change visuals broadly.
- `window.confirm` in Products/Reviews/Topups — replacing with a modal changes the confirmation flow.
- Admin/OrderForm tabs, admin Users search field, static review stars — kept; the micro versions were deleted to avoid changing behavior.
- `useReducedMotion.ts` — still used by `Toggle`.

## 7. Verification

- `npx tsc --noEmit` — clean after every step.
- `npm run build` — clean (`tsc -b && vite build`); no showcase chunks emitted.
- **Linter/tests:** `package.json` has no `lint` or `test` script and no ESLint/Jest/Vitest dependency; none could be run without adding dependencies (not allowed). Type-check was used instead.
- **Live smoke test** (Chrome DevTools Protocol against production, 320px and 390px, light and dark): `/`, `/login`, `/penalty`, `/orders`, `/admin` — no horizontal overflow (`scrollWidth == innerWidth`), no 4xx/5xx responses, theme attribute correct, no showcase text/menu item anywhere.
- **Admin detail** (authenticated): “Корбарон” tab loads 15 accordions + search field; accordion toggles `false → true`; search filters counter to `Корбарон: 0 / 15`; DayNight toggles `dark → light`; menu order is Бозии пенальти → Тақризҳо → Дар бораи мо → Панели идора → Баромад (the pre-existing “Насб кардани барнома” item sits between About and Logout).
- **Old routes:** `/ui-lab`, `/abc-of-ui`, `/ui` all redirect to `/` in the browser; showcase content absent.
- Deployed to production with SW `donatshop-v15`; `/api/health` returns `{"ok":true}`. Non-interactive `sudo systemctl reload nginx` is unavailable in this environment; static files are served live by nginx without a restart.

## 8. Manual test checklist

1. Open the app at `https://donatshop.37-27-245-216.sslip.io` — confirm no “Намунаҳои UI” item in the ☰ menu.
2. Visit `/ui-lab`, `/abc-of-ui`, `/ui` — all land on the home page.
3. Log in; check orders, top-up and penalty game still work.
4. Open admin → “Корбарон”: search works, user cards expand/collapse.
5. Toggle the theme in ☰; switch language between TJ/RU/UZ/EN.
6. In Profile, copy the invite link — button shows “Copied” and a success toast appears.
7. Hard-reload twice: confirm the old showcase does not reappear from PWA cache.
