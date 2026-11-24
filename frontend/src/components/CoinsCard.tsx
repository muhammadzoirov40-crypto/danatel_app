import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Trophy } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api } from "../api/client";
import type { CoinsInfo } from "../types";
import { Ic } from "./Icons";

/**
 * 🪙 КОРТИ PERS COINS — нақши coinҳо + тугма барои бозии Пеналти.
 */
export default function CoinsCard({ data }: { data?: CoinsInfo | null }) {
  const { t, user } = useApp();
  const [own, setOwn] = useState<CoinsInfo | null>(null);
  const [failed, setFailed] = useState(false);

  const selfFetch = data === undefined;

  useEffect(() => {
    if (!selfFetch || !user) return;
    let alive = true;
    api
      .myCoins()
      .then((d) => alive && setOwn(d))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [selfFetch, user]);

  if (!user) return null;

  const info: CoinsInfo | null = selfFetch ? own : data;

  if (!info) {
    if (selfFetch && failed) return null;
    return (
      <div
        aria-hidden
        className="h-[78px] animate-pulse rounded-2xl border border-slate-200 bg-slate-100 shadow-sm dark:border-white/10 dark:bg-white/5"
      />
    );
  }

  const amount = Math.max(0, info.coins);

  return (
    <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 p-4 text-white shadow-lg shadow-blue-700/30 ring-1 ring-white/20 dark:from-blue-700 dark:to-indigo-800 dark:shadow-none">
      <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-blue-100/90">
        <Ic icon={Trophy} size="xs" />
        Pers Coins
      </div>

      <div className="mt-1 text-[2rem] sm:text-4xl font-black leading-none tracking-[-0.02em] tabular-nums [text-shadow:0_2px_14px_rgba(15,23,42,0.28)]">
        {amount.toLocaleString("tj-TJ")}
        <span className="ml-1.5 text-base sm:text-lg font-semibold text-blue-200 [text-shadow:none]">
          {t("coinUnit")}
        </span>
      </div>

      <p className="mt-2.5 text-[11px] font-semibold text-blue-100/90">
        {t("coinsRate").replace("{n}", String(info.exchange_rate))}
      </p>

      <Link
        to="/penalty"
        className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-[13px] sm:text-sm font-bold text-blue-700 shadow-md shadow-blue-900/20 transition hover:bg-blue-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
      >
        <Ic icon={Trophy} size="sm" className="shrink-0 text-blue-600" />
        {t("playPenalty")}
      </Link>
    </div>
  );
}
