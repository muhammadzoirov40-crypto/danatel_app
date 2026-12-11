import { useEffect, useRef, useState } from "react";

/**
 * 💰 <PriceSummary> — хулосаи нарх (rem-based, талаби соҳиб 09.12.2026).
 * ────────────────────────────────────────────────────────────────
 * · «Нарх» 0.875rem хокистарӣ · «Ҳамагӣ» 0.95rem/600 · ҷамъ 1.75rem/800 кабуд.
 * · Хатти ҷудокунанда 1px дар болои ҳамагӣ.
 * · **Count-up 200ms** ҳангоми тағйири миқдор (бо `prefers-reduced-motion`
 *   → бевосита ба қимати нав).
 * · Танҳо UI — нарх/логика дастнахӯрда. Бе emoji.
 */
interface Props {
  price: number;
  total: number;
  currency: string;
  priceLabel?: string;
  totalLabel?: string;
  /** 🔢 Миқдор (1..10). Аз 1 зиёд → «Нарх 5 × 3». */
  qty?: number;
}

const fmt = (n: number) => Number(n).toLocaleString("tj-TJ");

/** Шуморшумории кӯтоҳ (200ms) барои рақами «Ҳамагӣ». */
function useCountUp(value: number, ms = 200): number {
  const [shown, setShown] = useState(value);
  const cur = useRef(value);

  useEffect(() => {
    const from = cur.current;
    const to = value;
    if (from === to) return;

    const reduce =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduce || from === 0 || to === 0 || ms <= 0) {
      cur.current = to;
      setShown(to);
      return;
    }

    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      const v = Math.round(from + (to - from) * e);
      cur.current = v;
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(tick);
      else {
        cur.current = to;
        setShown(to);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);

  return shown;
}

export default function PriceSummary({
  price,
  total,
  currency,
  priceLabel = "Нарх",
  totalLabel = "Ҳамагӣ",
  qty = 1,
}: Props) {
  const shownTotal = useCountUp(total, 200);

  return (
    <div className="ck-price">
      <div className="ck-price-divider" />
      <div className="ck-price-row">
        <span className="ck-price-label">{priceLabel}</span>
        <span className="ck-price-val">
          {fmt(price)} <span className="ck-cur">{currency}</span>
          {qty > 1 && <span className="ck-qty-x">× {qty}</span>}
        </span>
      </div>
      <div className="ck-price-row ck-price-row--total">
        <span className="ck-price-label">{totalLabel}</span>
        <span className="ck-price-total">
          {fmt(shownTotal)} <span className="ck-cur">{currency}</span>
        </span>
      </div>
    </div>
  );
}
