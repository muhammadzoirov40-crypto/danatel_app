/**
 * 🎯 getDiamondIcon(amount) — Free Fire diamond package → real icon image. NO emoji.
 * ═══════════════════════════════════════════════════════════
 * Packages (SQUARE PNGs, background already = card color #1C1830 —
 * DO NOT remove background, DO NOT crop, DO NOT convert to transparent):
 *   110 → ff_110_diamonds    341 → ff_341_diamonds    572 → ff_572_diamonds
 *   1166 → ff_1166_diamonds  2398 → ff_2398_diamonds  6160 → ff_6160_diamonds
 *
 * Files in `frontend/public/assets/diamonds/` (unzip `ff_diamond_icons_square.zip` here):
 *   256/ff_<n>_diamonds.png   256x256 square  → srcset 1x
 *   512/ff_<n>_diamonds.png   512x512 square  → srcset 2x
 *
 * src = 256 version; srcSet = 256→1x + 512→2x. Originals NOT modified.
 * Rule: exact image if present, otherwise **nearest smaller** package image;
 * if nothing smaller exists, the smallest package. Never emoji, never broken.
 */
export const DIAMOND_PACKAGES = [110, 341, 572, 1166, 2398, 6160] as const;

export const DIAMOND_ASSETS_BASE = "/assets/diamonds";

export interface DiamondIcon {
  src: string;
  srcSet: string;
  /** package actually used (may differ from `amount` if no exact match) */
  pkg: number;
}

/** nearest smaller package; if none smaller, smallest; never null. */
export function pickDiamondPackage(amount: number): number {
  const a = Number.isFinite(amount) ? amount : 0;
  let best = -1;
  for (const p of DIAMOND_PACKAGES) {
    if (p <= a && p > best) best = p;
  }
  if (best < 0) return DIAMOND_PACKAGES[0]; // amount < 110 → smallest package
  return best;
}

/**
 * @param amount package amount (110, 341, 572, 1166, 2398, 6160, or any number)
 * @returns {src, srcSet, pkg}. NO emoji fallback.
 */
export function getDiamondIcon(amount: number): DiamondIcon {
  const pkg = pickDiamondPackage(amount);
  const name = `ff_${pkg}_diamonds.png`;
  const src256 = `${DIAMOND_ASSETS_BASE}/256/${name}`;
  const src512 = `${DIAMOND_ASSETS_BASE}/512/${name}`;
  return {
    src: src256,
    srcSet: `${src256} 1x, ${src512} 2x`,
    pkg,
  };
}

export default getDiamondIcon;
