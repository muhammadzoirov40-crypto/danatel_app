import { useCallback, useEffect, useState } from "react";
import { Gift, RefreshCw, TriangleAlert } from "lucide-react";
import { api } from "../api/client";
import type { TopupBonusTiers } from "../types";
import { useApp } from "../context/AppContext";
import { Ic } from "./Icons";

/**
 * 🎁 КАРТИ БОНУСИ ПУР КАРДАНИ БАЛАНС (дар саҳифаи асосӣ + профил).
 *
 * Қоидаҳо (талаби соҳиб 27.11.2026):
 *   ✅ Сатҳҳо ТАНҲО аз backend (`GET /api/topup-bonus/tiers`) — ҲЕҘ ГОҲ
 *      дар фронт сахт навишта намешавад
 *   ✅ Ҳолатҳои алоҳида: loading (скелетон) · empty (хомӯш → хомӯш мешавад)
 *      · error (паёми дӯстона + тугмаи «Аз нав кӯшиш кардан»)
 *   ✅ Агар маълумот нодуруст ё холӣ бошад → КАРТ ПУРРАН нопадид мешавад,
 *      ҲЕҘ ГОҲ хатогӣ / саҳифаи хатогӣ намедиҳад
 *   ✅ Тугмаи «Пур кардан» модали пуркуниро бо маблағи пешакӣ мекушояд
 *      (рӯйдоди `donatshop:open-topup` → BottomNav)
 */
interface Props {
  /** "full" — саҳифаи асосӣ · "compact" — версияи кӯтоҳ дар профил */
  variant?: "full" | "compact";
}

export default function BonusCard({ variant = "full" }: Props) {
  const { t } = useApp();
  const [data, setData] = useState<TopupBonusTiers | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await api.topupBonusTiers();
      // Агар маълумот нодуруст ё холӣ бошад → null (кард пинҳон мешавад)
      setData(res && Array.isArray(res.tiers) ? res : null);
    } catch {
      setError(true);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // ---------- 1️⃣ СКЕЛЕТОН ----------
  if (loading) {
    return (
      <div
        aria-busy="true"
        aria-live="polite"
        className="mt-3 sm:mt-4 rounded-3xl border border-slate-200/80 bg-white p-4
                   shadow-[0_1px_2px_rgba(15,23,42,0.05)] animate-pulse"
      >
        <div className="h-3.5 w-40 rounded-full bg-slate-200" />
        <div className="mt-3 h-8 w-full rounded-xl bg-slate-200" />
        <div className="mt-3 h-11 w-36 rounded-2xl bg-slate-200" />
      </div>
    );
  }

  // ---------- 2️⃣ ХАТОГӢ (бо детали техникӣ танҳо барои админ / ?debug=1) ----------
  if (error) {
    const debug =
      new URLSearchParams(window.location.search).get("debug") === "1";
    return (
      <div
        role="alert"
        className="mt-3 sm:mt-4 rounded-3xl border border-rose-200 bg-rose-50 p-4"
      >
        <div className="flex items-start gap-2.5">
          <Ic
            icon={TriangleAlert}
            size="sm"
            className="mt-0.5 shrink-0 text-rose-500"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold leading-snug text-rose-800">
              {t("bonusLoadError")}
            </p>
            {debug && (
              <p className="mt-1 break-all font-mono text-[10px] text-rose-400">
                GET /api/topup-bonus/tiers → network/5xx
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center
                     gap-2 rounded-2xl bg-rose-600 px-4 text-sm font-extrabold
                     text-white transition hover:bg-rose-700 active:scale-[0.98]
                     focus-visible:outline-none focus-visible:ring-2
                     focus-visible:ring-rose-400 focus-visible:ring-offset-2"
        >
          <Ic icon={RefreshCw} size="sm" />
          {t("retry")}
        </button>
      </div>
    );
  }

  // ---------- 3️⃣ ХОЛӢ — функсия хомӯш аст ё сатҳҳо нест → КАРТ НОПАИД ----------
  if (!data || !data.enabled || data.tiers.length === 0) return null;

  const tiers = [...data.tiers].sort(
    (a, b) => Number(a.min_amount) - Number(b.min_amount),
  );
  const best = tiers.reduce((acc, x) =>
    Number(x.bonus_amount) > Number(acc.bonus_amount) ? x : acc,
  );

  const line = tiers
    .map(
      (x) =>
        `${Number(x.min_amount)} → +${Number(x.bonus_amount)} sm`,
    )
    .join(" · ");

  const openTopup = () => {
    window.dispatchEvent(
      new CustomEvent("donatshop:open-topup", {
        detail: { amount: Number(best.min_amount) },
      }),
    );
  };

  // ---------- 4️⃣ КАРТ ----------
  const compact = variant === "compact";

  return (
    <div
      className={
        compact
          ? "rounded-3xl border border-amber-200/70 bg-gradient-to-br from-amber-50 to-orange-50 p-3.5 dark:border-amber-400/20 dark:from-amber-500/10 dark:to-orange-500/10"
          : "mt-3 sm:mt-4 rounded-3xl border border-amber-200/70 bg-gradient-to-br from-amber-50 via-orange-50 to-amber-100 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05)] dark:border-amber-400/20 dark:from-amber-500/10 dark:via-orange-500/10 dark:to-amber-500/5"
      }
    >
      <div className="flex items-start gap-3">
        <span
          className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl
                     bg-gradient-to-br from-amber-400 to-orange-500 text-white
                     shadow-[0_8px_18px_-8px_rgba(245,158,11,0.9)]"
        >
          <Ic icon={Gift} size="sm" strokeWidth={2.5} />
        </span>
        <div className="min-w-0 flex-1">
          <h3
            className={`font-extrabold tracking-tight text-slate-900 dark:text-white ${
              compact ? "text-[13px]" : "text-[15px]"
            }`}
          >
            {t("topupBonusOffer")}
          </h3>
          <p
            className={`mt-1 font-bold tabular-nums leading-snug text-amber-700 dark:text-amber-300 ${
              compact ? "text-[11px]" : "text-[12px] sm:text-[13px]"
            }`}
          >
            {line}
          </p>
        </div>
      </div>

      {!compact && (
        <button
          type="button"
          onClick={openTopup}
          className="mt-3.5 inline-flex min-h-[44px] w-full items-center justify-center
                     gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500
                     px-4 text-sm font-extrabold text-white
                     shadow-[0_12px_26px_-14px_rgba(245,158,11,0.95)]
                     transition hover:from-amber-600 hover:to-orange-600
                     active:scale-[0.98] focus-visible:outline-none
                     focus-visible:ring-2 focus-visible:ring-amber-400
                     focus-visible:ring-offset-2"
        >
          <Ic icon={Gift} size="sm" />
          {t("topup")}
        </button>
      )}
    </div>
  );
}
