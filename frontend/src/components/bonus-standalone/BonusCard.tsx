import { Gift } from "lucide-react";
import type {
  BonusCardProps,
  BonusCardTotals,
  BonusDayComputed,
  BonusTier,
} from "./BonusCard.types";

/**
 * 🎁 Пур кун ва бонус бигир — top-up bonus card.
 *
 * React + TypeScript + Tailwind. Mobile-first; works from 320px, no overflow,
 * no truncated text, no overlap. One column, 16px padding. NOT absolute badges.
 * No fixed widths. Money tabular-nums + space-for-thousands formatter.
 *
 * API:
 *   <BonusCard
 *     tiers={[{min:100,bonus:10},{min:300,bonus:30},{min:500,bonus:50}]}
 *     days={[{label:"2 рӯз пеш",amount:500},{label:"Дирӯз",amount:0},{label:"Имрӯз",amount:1000}]}
 *     onTopUp={() => ...}
 *   />
 *
 * Everything computed from props, no hardcoded numbers:
 *   total = sum(day amounts);
 *   bonus per day = bonus of highest tier with min <= amount (0 if none);
 *   total bonus = sum(day bonuses);
 *   amount > 0 → reached; amount == 0 → off.
 */

const CURRENCY = "sm";
const TITLE = "Пур кун ва бонус бигир";
const BEST_BADGE = "✓ БЕШТАР";
const CTA = "Пур кардан";
const SUMMARY_TOTAL_PREFIX = "Дар"; // "Дар 3 рӯз пур кардед"
const SUMMARY_TOTAL_SUFFIX = "рӯз пур кардед";
const SUMMARY_BONUS = "Бонуси гирифташуда";
const OFF = "—";

/** Format money: integer/finite + space thousands only when needed. Keeps `1000 sm` one line. */
export function formatSm(value: number): string {
  if (!Number.isFinite(value)) return `0 ${CURRENCY}`;
  // round to 2 dp, avoid floating noise, trim trailing zeros
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  const neg = rounded < 0;
  const abs = Math.abs(rounded);
  const [intPart, fracPart] = abs.toFixed(2).split(".");
  const withSpaceThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const frac = fracPart.replace(/0+$/, "");
  const num = frac ? `${withSpaceThousands},${frac}` : withSpaceThousands;
  return `${neg ? "-" : ""}${num} ${CURRENCY}`;
}

/** Format just the number part (no currency) for symmetry where needed. */
function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  const neg = rounded < 0;
  const abs = Math.abs(rounded);
  const [intPart, fracPart] = abs.toFixed(2).split(".");
  const withSpaceThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const frac = fracPart.replace(/0+$/, "");
  const num = frac ? `${withSpaceThousands},${frac}` : withSpaceThousands;
  return `${neg ? "-" : ""}${num}`;
}

/** Bonus of the HIGHEST tier `min <= amount`; returns its bonus, else 0. */
export function bonusForAmount(amount: number, tiers: BonusTier[]): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  let bestMin = Number.NEGATIVE_INFINITY;
  let bestBonus = 0;
  for (const tier of tiers ?? []) {
    if (!tier) continue;
    const min = Number(tier.min);
    const bonus = Number(tier.bonus);
    if (!Number.isFinite(min) || !Number.isFinite(bonus)) continue;
    // highest tier whose `min` qualifies (not highest bonus)
    if (min <= amount && min >= bestMin) {
      bestMin = min;
      bestBonus = bonus;
    }
  }
  return bestMin === Number.NEGATIVE_INFINITY ? 0 : bestBonus;
}

/** Compute per-day bonus + totals from props. No hardcoded numbers. */
export function computeBonusCard(props: BonusCardProps): BonusCardTotals {
  const tiers = (props.tiers ?? []).filter(Boolean);
  const rawDays = props.days ?? [];
  const days: BonusDayComputed[] = rawDays.map((d) => {
    const amount = Number.isFinite(d?.amount) ? Number(d.amount) : 0;
    const reached = amount > 0;
    return {
      label: d?.label ?? "",
      amount,
      bonus: bonusForAmount(amount, tiers),
      reached,
    };
  });
  const total = days.reduce((sum, d) => sum + d.amount, 0);
  const totalBonus = days.reduce((sum, d) => sum + d.bonus, 0);
  return { total, totalBonus, days, daysCount: days.length };
}

export default function BonusCard({ tiers, days, onTopUp }: BonusCardProps) {
  const { total, totalBonus, days: computedDays, daysCount } = computeBonusCard({
    tiers,
    days,
    onTopUp,
  });

  return (
    <section
      aria-label={TITLE}
      className="
        w-full max-w-[420px] mx-auto min-w-0
        rounded-3xl border border-[#f3d878] p-4
        bg-[linear-gradient(160deg,#fffbef,#fff1c7)]
        shadow-[0_14px_32px_rgba(180,120,10,.18)]
        dark:border-amber-400/30
        dark:bg-[linear-gradient(160deg,#2a2213,#1c1810)]
        dark:shadow-[0_14px_32px_rgba(0,0,0,.5)]
      "
    >
      <div className="flex w-full min-w-0 flex-col">
        {/* 1) Header row: 48x48 rounded-2xl icon box (amber->orange) + title */}
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="
              grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-white
              bg-[linear-gradient(135deg,#fbbf24,#f97316)]
              shadow-[0_8px_18px_-8px_rgba(249,115,22,.6)]
            "
          >
            <Gift className="h-6 w-6" strokeWidth={2.4} />
          </span>
          <h3 className="
            min-w-0 flex-1 font-extrabold leading-tight tracking-tight
            text-[clamp(18px,5.6vw,22px)] text-balance
            text-[#3a2a06] dark:text-amber-100
          ">
            {TITLE}
          </h3>
        </div>

        {/* 2) Tiers: grid-cols-3 gap-2, rounded-2xl chips, two lines */}
        <div className="mt-4 grid w-full min-w-0 grid-cols-3 gap-2">
          {(tiers ?? []).map((tier, i) => (
            <div
              key={`${tier?.min ?? "x"}-${tier?.bonus ?? "x"}-${i}`}
              className="
                min-w-0 rounded-2xl border border-[#f3d878] bg-white/75
                px-2 py-2.5 text-center
                dark:border-amber-400/30 dark:bg-white/5
              "
            >
              <div className="
                whitespace-nowrap text-[12px] font-bold leading-none
                text-[#8a7a4d] dark:text-amber-200/70
              ">
                {formatNumber(Number(tier?.min) || 0)} →
              </div>
              <div className="
                mt-1.5 whitespace-nowrap text-[15px] font-extrabold leading-none
                text-[#b45309] dark:text-amber-400
              ">
                +{formatNumber(Number(tier?.bonus) || 0)} {CURRENCY}
              </div>
            </div>
          ))}
        </div>

        {/* 3) Day cards: grid-cols-3 gap-2, equal height min-h-[112px], rounded-2xl */}
        <div className="mt-3 grid w-full min-w-0 grid-cols-3 items-stretch gap-2">
          {computedDays.map((d, i) => (
            <div
              key={`${d.label}-${i}`}
              className={
                "flex min-w-0 min-h-[112px] flex-col items-center text-center rounded-2xl p-2.5 border-[1.5px] " +
                (d.reached
                  ? "border-[#f0cf5c] bg-[#fff3bd] dark:border-amber-400/40 dark:bg-amber-500/10"
                  : "border-dashed border-[#c9d2e6] bg-[#f2f5fb] opacity-90 dark:border-slate-600 dark:bg-slate-800/60")
              }
            >
              {/* label 12px muted, min-h 29px, may wrap 2 lines, text-balance */}
              <div className={
                "w-full min-h-[29px] text-[12px] font-bold leading-tight text-balance " +
                "text-[#8a7a4d] dark:text-amber-200/70 " +
                (d.reached ? "" : "text-[#9aa3b5] dark:text-slate-400")
              }>
                {d.label}
              </div>
              {/* amount clamp(15px,4.8vw,19px) 800 nowrap */}
              <div className={
                "mt-1 w-full min-w-0 whitespace-nowrap tabular-nums text-[clamp(15px,4.8vw,19px)] font-extrabold leading-none " +
                (d.reached
                  ? "text-[#3a2a06] dark:text-amber-100"
                  : "text-[#9aa3b5] dark:text-slate-500")
              }>
                {formatSm(d.amount)}
              </div>
              {/* status at bottom (mt-auto) */}
              <div className="mt-auto w-full max-w-full min-w-0 pt-2">
                {d.reached ? (
                  <span className="
                    inline-flex max-w-full items-center justify-center whitespace-nowrap
                    rounded-full bg-[#dcf3e4] px-2 py-0.5
                    text-[10.5px] font-extrabold leading-none text-[#0f8a52]
                    dark:bg-emerald-500/15 dark:text-emerald-400
                  ">
                    {BEST_BADGE}
                  </span>
                ) : (
                  <span className="text-[12px] font-bold text-[#b6becd] dark:text-slate-500">{OFF}</span>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* 4) Summary box: mt-3 rounded-2xl white/75 p-3.5, two rows justify-between */}
        <div className="
          mt-3 w-full rounded-2xl border border-[#f3d878] bg-white/75 p-3.5
          dark:border-amber-400/30 dark:bg-white/5
        ">
          <div className="flex min-w-0 items-center justify-between gap-3">
            <span className="min-w-0 text-[14px] font-medium text-[#8a7a4d] dark:text-amber-200/70">
              {SUMMARY_TOTAL_PREFIX} {daysCount} {SUMMARY_TOTAL_SUFFIX}
            </span>
            <span className="shrink-0 whitespace-nowrap tabular-nums text-[15px] font-bold text-[#3a2a06] dark:text-amber-100">
              {formatSm(total)}
            </span>
          </div>
          <div className="my-2.5 h-px w-full bg-[#f0e2bd] dark:bg-amber-400/20" />
          <div className="flex min-w-0 items-center justify-between gap-3">
            <span className="min-w-0 text-[14px] font-extrabold text-[#0f8a52] dark:text-emerald-400">
              {SUMMARY_BONUS}
            </span>
            <span className="shrink-0 whitespace-nowrap tabular-nums text-[20px] font-extrabold leading-none text-[#0f8a52] dark:text-emerald-400">
              +{formatNumber(totalBonus)} {CURRENCY}
            </span>
          </div>
        </div>

        {/* 5) CTA button: w-full h-[54px] rounded-full amber->orange + gift + "Пур кардан" */}
        <button
          type="button"
          onClick={onTopUp}
          className="
            mt-3.5 inline-flex w-full h-[54px] min-h-[44px] items-center justify-center gap-2
            rounded-full border-0 px-4 text-[18px] font-extrabold text-white
            bg-[linear-gradient(135deg,#f59e0b,#f97316)]
            shadow-[0_10px_22px_rgba(249,115,22,.4)]
            transition active:scale-[.97] motion-reduce:active:scale-100
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2
            focus-visible:ring-offset-[#fffbef] dark:focus-visible:ring-offset-[#1c1810]
          "
        >
          <Gift className="h-5 w-5 shrink-0" strokeWidth={2.4} />
          {CTA}
        </button>
      </div>
    </section>
  );
}
