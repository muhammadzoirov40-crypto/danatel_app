# Promo banner — animation-only fix

**Scope:** per request, only animations were changed. The existing markup, data mapping, colors, layout and all Tajik text are unchanged.

## Files changed
- `frontend/src/components/PromoCarousel.tsx`
  - Auto-play now uses a 5s timeout that resets after every slide change and **pauses while the user touches** (`onPointerDown`/`onPointerUp`, plus `onTouchStart`/`onTouchEnd`).
  - Slide track transition is disabled when `prefers-reduced-motion: reduce` is active; auto-play is also disabled in that case (via the shared `useReducedMotion` hook).
  - Added a shimmer skeleton overlay (`.promo-shimmer`) shown while each game image is loading; it is removed on `load` or `error` so a failed image never leaves a stuck skeleton.
  - CTA now has a 200ms press feedback (`group-active:scale-[0.97]`) using a `group` class on the card link, so it works on the nested button-like `<span>`.
  - Pagination dots use `motion-reduce:transition-none`.
- `frontend/src/index.css`
  - Added `.promo-shimmer` styles, `@keyframes promoShimmer` (transform-only) and a reduced-motion override.
- `frontend/public/sw.js`
  - Cache bumped `donatshop-v15` → `donatshop-v17` so old bundles/skeletons are purged.

## Data mapping
**Unchanged.** The card continues to read `game.name`, `game.image_url`, `game.min_price_tjs`, `game.currency` and the per-slug `THEMES` gradient from the existing `games` array passed by `Home.tsx`. No game data, price logic or text was modified.

## Verification
- `npx tsc --noEmit` and `npm run build` — clean.
- Production (live) browser checks at 390px:
  - auto-play advanced `0 → 1` after 5.4s;
  - touch-held slider stayed on the same slide for 6s, then resumed `1 → 2` after release;
  - `prefers-reduced-motion: reduce`: no transition class and no auto-play over 6s;
  - CTA `group-active` class and generated CSS rule confirmed in the production bundle.
- Deployed to production; `sw: donatshop-v17`, home page HTTP 200.
