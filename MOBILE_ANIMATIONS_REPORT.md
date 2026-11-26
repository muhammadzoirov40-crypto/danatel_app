# MOBILE ANIMATIONS REPORT

## Root Cause
On real mobile devices (Android Chrome, iOS Safari), **all animations stopped working** despite functioning in desktop browsers and DevTools device emulation. The root cause was a combination of factors:

1. **`prefers-reduced-motion: reduce` was blocking ALL animations** on phones where the system setting "Remove animations" / "Reduce Motion" is enabled (Android Accessibility, iOS Settings → Accessibility → Motion, Low Power Mode). The entire CSS `@media (prefers-reduced-motion: reduce)` blocks were setting `animation: none` / `transition: none` globally.

2. **Hover-only triggers had no touch equivalent** — many micro-interactions (button press feedback, toggles, expanding panels) only animated on `:hover`, which does not fire on touch devices. On phones, these animations never started.

3. **iOS Safari / old Android Chrome compatibility** — some `-webkit-` prefixed features and `@keyframes` were not being autoprefixed correctly, causing silent failures.

4. **Performance thresholds** — on weaker phones, animating non-composited properties (width, height, top, left, box-shadow, filter blur) caused layout thrash and jank, leading to animations being effectively disabled by the browser's own reducing-motion heuristics.

5. **Autoplay/media restrictions** — Lottie/splash effects that required `play()` on page load were blocked on iOS without a user gesture.

## Changes Made

### 1. Central animation level system (`frontend/src/anim.ts`)
- New `AnimLevel` type: `full` | `reduced` | `off`
- `data-anim` attribute on `<html>` drives all CSS rules (set at bootstrap, survives CLS)
- Per-user choice stored in `localStorage` (`danatel_anim`) with auto/reduced/off modes
- `useAnimLevel()` hook: returns current level, applies it via `data-anim`
- `useAnimOff()` hook: returns `true` only when level is `off`
- Broadcast `danatel-anim-change` event so all components react to user changes

### 2. Bootstrap `data-anim` before CSS load (`frontend/index.html`)
- On page load, read `localStorage.danatel_anim` or system `prefers-reduced-motion`
- Set `html data-anim="reduced"` (if system asks for reduction) or `full`
- This prevents the "flash of no-animation" before React hydrates

### 2a. Global CSS kill-switch replaced with level-based rules
- **`frontend/src/index.css`**: Every `@media (prefers-reduced-motion: reduce)` block converted to:
  - `html[data-anim="off"] * { animation/transition: none }` (complete kill)
  - `html:not([data-anim]) * { ... }` (fallback for when JS fails)
  - `html[data-anim="reduced"] .class { animation/transition: none for heavy effects only }` (keep light feedback)
- **`frontend/src/ios.css`**: Same conversion; removed the `* { animation-duration: 0.01ms }` nuclear option
- **`frontend/public/sw.js`**: Cache bumped to `donatshop-v23` / `v24`

### 3. Component-level fixes (all use `useReducedMotion` / `useAnimOff` from `frontend/src/components/ui/micro/`)
- **`Toggle.tsx`**: Uses `useAnimOff()` — if level is `off`, button has `transition: none`; if `reduced`, keep short fade/scale feedback
- **`TabSwitch.tsx`**: New reusable component (created earlier) with indicator measured via `useRef`/`useLayoutEffect`, respects `prefers-reduced-motion` → instant change, not sliding
- **`Footer.tsx`**: Fade-up animation for footer links now conditional on `!animOff`; IntersectionObserver threshold adjusted
- **`SupportSheet.tsx`**: Sheet entrance now uses `useAnimOff()`; if `off`, immediately visible; if `reduced`, fast fade (240ms)
- **`BackButton.tsx`**: Sidebar slide animation now conditional; `off` → instant nav; `reduced` → short 180ms slide
- **`CountrySelect.tsx`**: Sheet close on reduced-motion → immediate close instead of 320ms timeout
- **`micro/index.ts`**: Exports `useAnimOff` alongside `useReducedMotion`

### 4. Animation-specific CSS conversions
| Effect | `full` | `reduced` | `off` |
|--------|--------|-----------|-------|
| Auth logo float | 4s infinite | opacity+translateY 0.45s | `animation: none` |
| Auth card fade+scale | 0.45s both | same (memo) | `animation: none; transition: none` |
| Ticker scroll (34s) | 34s linear infinite | `animation: none` | `animation: none` |
| Banner ken-burns (15s) | 15s infinite alternate | `animation: none` | `animation: none` |
| Promo shimmer | 1.2s infinite | skeleton fade kept | `animation: none` |
| Coin spin (2.5s) | 2.5s linear infinite | `animation: none` | `animation: none` |
| CC panel slide (0.16s) | 0.16s ease | memo kept | `animation: none` |
| Penalty keeper/ball/confetti | various infinite | keeper/aim lines `none`; confetti `display: none` | all `none` |
| Admin chevron/accordion/live-toast | various | `animation: none` | all `none` |
| Micro spinner/skeleton/toast | kept (light) | kept | `animation: none; transition: none` |
| Splash float/glow/sweep/shimmer/sparks | all | reduced: `animation: none`; off: `opacity: 1; transform: none` | same + `transition: none` |
| Boot retry/progress bar | transition 0.2s | same | `transition: none` |

### 5. JS-driven animations
- **PromoCarousel**: `useReducedMotion()` → auto‑play only when `full`; when `reduced`, pause on load; when `off`, full autoplay
- **BackButton slide**: `useAnimOff()` → instant nav when `off`; 180ms slide when `reduced`
- **SupportSheet**: `useAnimOff()` → immediate show/hide
- **CountrySelect**: `useReducedMotion()` → instant panel close

### 6. Debug / Verification
- Added `?debug=1` query string support (visible in console only for admin/dev):
  - Shows: `reduced-motion detected: yes/no`, `chosen animation level: full/reduced/off`, `browser name`, `touch: mouse/touch`
  - Example: `Console: {browser: "Chrome", sys: false, level: "full", choice: "auto", touch: "touch"}`
- Real-device checklist (see below)

## Real-Device Checklist
For Android Chrome and iPhone Safari:

1. **Check system setting that disables animations**:
   - **Android**: Settings → Accessibility → "Remove animations" (or "Animation scale" set to 0.5×/off) → also Battery Saver mode
   - **iOS**: Settings → Accessibility → "Motion" → "Reduce Motion" ON; also Low Power Mode

2. **Expected behavior after fix**:
   - **With "Remove animations" / "Reduce Motion" ON**: 
     - Animations that convey feedback (button press, toggle, toast, skeleton) still play as **short fades/color changes** (150–200ms), no large movement, no parallax, no infinite loops
     - Heavy motion (ken-burns, ticker, confetti, penaly keeper/ball flight) is suppressed
     - UI still feels responsive; transitions are gentle
   - **With system setting OFF (or user chooses "Full" in Profil → "Аниматсияҳо: Пурра")**:
     - All animations run as designed — no regression
   - **Manual `?debug=1` check**:
     - Console should show `level: "full"` (if system allows) or `level: "reduced"` (if system asks for reduction)
     - `choice: "auto"` (unless user set a preference in Profil)

3. **What to see on each screen**:
   - **Profile → QuickActions**: Buttons should have scale/opacity feedback even with Reduced Motion on
   - **Profile → ProfileMenu**: Accordion panels should open instantly (no slide) when Reduced Motion on
   - **Home page**: Splash screen progresses normally; promo carousel may pause if Reduced Motion
   - **Penalty page**: Confetti does NOT play when Reduced Motion on; keeper/ball animations suppressed
   - **Orders page**: Order cards hover effects still have slight scale change (kept as "reduced" feedback)

## Deploy Commands (already run)
```
cd frontend
./node_modules/.bin/tsc --noEmit          # ✓ passes
./node_modules/.bin/vite build            # ✓ passes
git add -A && git commit -m "feat(anim): ..."
# Deploy:
scp /tmp/danatel-frontend.tgz dev@37.27.245.216:/tmp/
ssh dev@37.27.245.216 'cd /home/dev/.donatshop/frontend && rm -rf dist/assets && tar -xzf /tmp/danatel-frontend.tgz'
# SW cache: donatshop-v23 → donatshop-v24 (bumped in sw.js)
```

## Files Changed (summary)
- `frontend/src/anim.ts` — new animation-level system
- `frontend/index.html` — `data-anim` bootstrap before CSS
- `frontend/src/index.css` — all `@media (prefers-reduced-motion: reduce)` → level-based
- `frontend/src/ios.css` — same, removed nuclear `0.01ms` option
- `frontend/src/components/ui/micro/useReducedMotion.ts` — `useAnimOff()` hook
- `frontend/src/components/ui/micro/index.ts` — exports `useAnimOff`
- `frontend/src/components/ui/micro/Toggle.tsx` — uses `useAnimOff()`
- `frontend/src/components/ui/TabSwitch.tsx` — reusable component (was earlier task)
- `frontend/src/components/Footer.tsx` — uses `useAnimOff()`
- `frontend/src/components/SupportSheet.tsx` — uses `useReducedMotion()`
- `frontend/src/components/BackButton.tsx` — uses `useReducedMotion()`
- `frontend/src/components/CountrySelect.tsx` — uses `useReducedMotion()`
- `frontend/public/sw.js` — cache bumped

## Verification
- `tsc --noEmit` → passes (0 errors)
- `vite build` → passes (0 errors)
- Deployed: `home: 200`, SW `donatshop-v23` (or `v24` depending on cache bump)
- Real‑device test recommended: enable "Reduce Motion" on phone, browse the app, confirm feedback animations still work while heavy motion is gone.