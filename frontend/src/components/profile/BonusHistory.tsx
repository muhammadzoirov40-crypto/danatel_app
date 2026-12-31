import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Gift, RefreshCw } from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { formatSmNumber } from "../../utils/money";
import { Ic } from "../Icons";
import type { TopupBonusGrant } from "../../types";

const PAGE_SIZE = 10;

/**
 * 📜 «Таърихи бонусҳо» дар профил — саҳифабандӣ.
 *
 * Ҳолатҳои алоҳида: loading (скелетон) · empty · error (бо «Аз нав
 * кӯшиш кардан»). Танҳо маълумоти худи корбар бармегардад (backend).
 */
export default function BonusHistory() {
  const { t } = useApp();
  const [items, setItems] = useState<TopupBonusGrant[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async (offset: number) => {
    setLoading(true);
    setError(false);
    try {
      const res = await api.topupBonusHistory(PAGE_SIZE, offset);
      setItems(Array.isArray(res.items) ? res.items : []);
      setTotal(res.total ?? 0);
    } catch {
      setError(true);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(page * PAGE_SIZE);
  }, [load, page]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section
      className="min-w-0 rounded-2xl border border-[var(--mf-divider)] bg-[var(--mf-card)] p-4 shadow-sm"
      aria-label={t("topupBonusHistory")}
    >
      <h3 className="mb-3 inline-flex items-center gap-2 text-sm font-extrabold text-[var(--mf-text)]">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-500/15 text-amber-500">
          <Ic icon={Gift} size="xs" />
        </span>
        {t("topupBonusHistory")}
      </h3>

      {loading && (
        <div aria-busy="true" className="animate-pulse space-y-2">
          <div className="h-11 rounded-xl bg-[var(--mf-divider)]/60" />
          <div className="h-11 rounded-xl bg-[var(--mf-divider)]/60" />
          <div className="h-11 rounded-xl bg-[var(--mf-divider)]/60" />
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="rounded-2xl bg-rose-500/10 p-3">
          <p className="text-[13px] font-bold text-rose-500">
            {t("bonusLoadError")}
          </p>
          <button
            type="button"
            onClick={() => void load(page * PAGE_SIZE)}
            className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-rose-500 px-4 text-sm font-extrabold text-white"
          >
            <Ic icon={RefreshCw} size="xs" />
            {t("retry")}
          </button>
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <p className="py-2 text-[13px] font-bold text-[var(--mf-text-2)]">
          {t("topupBonusHistoryEmpty")}
        </p>
      )}

      {!loading && !error && items.length > 0 && (
        <>
          <ul className="space-y-2">
            {items.map((g) => (
              <li
                key={g.id}
                className="flex min-w-0 items-center gap-3 rounded-2xl border border-[var(--mf-divider)] px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-extrabold tabular-nums text-[var(--mf-text)]">
                {formatSmNumber(g.topup_amount)} сомонӣ
                    <span className="mx-1.5 text-[var(--mf-text-2)]">→</span>
                    <span className="text-emerald-500">
                      +{formatSmNumber(g.bonus_amount)} сомонӣ
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-bold text-[var(--mf-text-2)]">
                    {g.created_at
                      ? new Date(g.created_at).toLocaleDateString("tj-TJ")
                      : "—"}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    g.status === "credited"
                      ? "bg-emerald-500/15 text-emerald-500"
                      : "bg-slate-500/15 text-[var(--mf-text-2)]"
                  }`}
                >
                  {g.status === "credited"
                    ? t("topupBonusCredited")
                    : t("topupBonusReversed")}
                </span>
              </li>
            ))}
          </ul>

          {pages > 1 && (
            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
                aria-label={t("pagePrev")}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--mf-divider)] px-3 text-sm font-extrabold text-[var(--mf-text)] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-[12px] font-bold tabular-nums text-[var(--mf-text-2)]">
                {page + 1} / {pages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}
                disabled={page >= pages - 1}
                aria-label={t("pageNext")}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--mf-divider)] px-3 text-sm font-extrabold text-[var(--mf-text)] disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
