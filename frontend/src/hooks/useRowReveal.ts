import { useEffect, useRef } from "react";
import { systemReduced } from "../anim";

/**
 * 🎞️ Scroll-reveal аз рӯи САТР (row), на аз рӯи якунки.
 *
 * Талаби соҳиб 04.12.2026:
 *   • **4 айкон дар як сатр**; ҳангоми баромади сатр дар viewport
 *     ҲАМАИ 4 ҲАМЗАМОН пайдо мешаванд — бе stagger-и ҳар-якунка;
 *   • `opacity 0→1`, `translateY(40px)→0`, `scale(0.94)→1`,
 *     ~**450ms**, `cubic-bezier(.22,1,.36,1)`;
 *   • Агар корбар ЗУД скролл кунад ва якчанд сатр ҲАМЗАМОН биоянд →
 *     ҳар сатри навбатӣ **~80ms** дертар — сатри-ба-сатр меоянд;
 *   • **як бор бози мешавад** (play once);
 *   • танҳо `transform` + `opacity`;
 *   • `prefers-reduced-motion` + `data-anim="reduced"|"off"` → БЕ ҳаракат.
 *
 * Танҳо transform/opacity → compositor; layout боз нақаданд.
 */

export const REVEAL_ROW_SIZE = 4;
export const REVEAL_STAGGER_MS = 80;
export const REVEAL_DURATION_MS = 450;

const THRESHOLD = 0.12;
const ROOT_MARGIN = "0px 0px -8% 0px";

let io: IntersectionObserver | null = null;

function num(v: string | null | undefined, d = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

/** Ҳаракат хомӯш аст? (танзими система + интихоби барнома) */
export function revealMotionOff(): boolean {
  if (typeof document === "undefined") return false;
  const a = document.documentElement.getAttribute("data-anim");
  if (a === "off" || a === "reduced") return true; // `reduced` = бе ҳаракати калон
  return systemReduced();
}

function reveal(el: HTMLElement, delayMs: number): void {
  el.style.setProperty("--reveal-delay", `${delayMs}ms`);
  el.classList.add("is-revealed");
  el.dataset.revealed = "1";
}

function onEntries(entries: IntersectionObserverEntry[]): void {
  const fresh: HTMLElement[] = [];
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const el = e.target;
    if (!(el instanceof HTMLElement)) continue;
    if (el.dataset.revealed === "1") continue;
    fresh.push(el);
  }
  if (!fresh.length) return;

  // 1) сатрҳои ИН batch, бо тартиб → ҳар сатр ~80ms дертар
  const rows = Array.from(new Set(fresh.map((el) => num(el.dataset.row, 0)))).sort(
    (a, b) => a - b,
  );

  for (const el of fresh) {
    const row = num(el.dataset.row, 0);
    reveal(el, rows.indexOf(row) * REVEAL_STAGGER_MS);
    io?.unobserve(el); // ← як бор
  }
}

function getObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === "undefined") return null;
  if (!io) {
    io = new IntersectionObserver(onEntries, {
      threshold: THRESHOLD,
      rootMargin: ROOT_MARGIN,
    });
  }
  return io;
}

/**
 * Насб барои якунки. `row` = `Math.floor(index / 4)`.
 * `enabled=false` → ҳеҷ reveal (элемент ҳамеша намоянд).
 */
export function useRowReveal(row: number, enabled: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    // `reduced motion` ё бе IntersectionObserver → фавран, бе ҳаракат
    if (revealMotionOff() || !getObserver()) {
      reveal(el, 0);
      return;
    }

    el.dataset.row = String(row);
    const obs = getObserver()!;
    obs.observe(el);
    return () => {
      obs.unobserve(el);
    };
  }, [row, enabled]);

  return ref;
}
