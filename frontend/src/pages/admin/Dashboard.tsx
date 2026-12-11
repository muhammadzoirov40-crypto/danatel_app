import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CirclePlus,
  Coins,
  PiggyBank,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { api } from "../../api/client";
import type { StatsOverview } from "../../types";
import type { LiveEvent } from "../../hooks/useAdminLive";
import { formatSm } from "../../utils/money";
import {
  EmptyState,
  ErrorState,
  MiniBars,
  SkeletonCards,
  StatCard,
  Tabs,
  type TabItem,
  type Tone,
} from "../../components/admin/Primitives";

/**
 * 📊 ОМОР (бахши 1 — талаби соҳиб, 05.12.2026)
 *
 * 6 карт + филтри давра (Имрӯз | Ҳафта | Моҳ | Ҳама) + чарти рӯзона.
 * Ҳолатҳо: боркунӣ (skeleton) → хатогӣ («Аз нав») → холӣ (кумак).
 * Ранг: сабз = фоида, сурх = зиён, зард = огоҳинома.
 */

type Period = "today" | "week" | "month" | "all";

const PERIODS: TabItem<Period>[] = [
  { id: "today", label: "Имрӯз" },
  { id: "week", label: "Ҳафта" },
  { id: "month", label: "Моҳ" },
  { id: "all", label: "Ҳама" },
];

/** Ранги фоида: + сабз / − сурх / 0 бетараф */
function profitTone(v: number): Tone {
  if (v > 0) return "green";
  if (v < 0) return "red";
  return "neutral";
}

export default function Dashboard({
  live,
  refreshKey,
}: {
  live?: LiveEvent | null;
  refreshKey?: number;
} = {}) {
  const [period, setPeriod] = useState<Period>("today");
  const [data, setData] = useState<StatsOverview | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback((p: Period) => {
    setLoading(true);
    setErr("");
    api
      .statsOverview(p)
      .then((d) => setData(d))
      .catch((e) => setErr((e as Error)?.message ?? "Хатогии номаълум"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load(period);
  }, [period, load]);

  // 📡 Рақамҳо дар ҷояш нав мешаванд (бе reload)
  useEffect(() => {
    if (refreshKey == null || refreshKey === 0) return;
    api.statsOverview(period).then(setData).catch(() => undefined);
  }, [refreshKey, period]);

  useEffect(() => {
    const type = live?.msg.type;
    if (
      type === "purchase_new" ||
      type === "user_registered" ||
      type === "balance_changed"
    ) {
      api.statsOverview(period).then(setData).catch(() => undefined);
    }
  }, [live, period]);

  // ── 1) Хатогӣ ─────────────────────────────────────────────
  if (err && !data) return <ErrorState message={err} onRetry={() => load(period)} />;

  // ── 2) Боркунӣ (баъди боркуниши аввал) ────────────────────
  if (loading && !data) return <SkeletonCards count={6} />;

  // ── 3) Холӣ ───────────────────────────────────────────────
  if (data && data.orders === 0 && data.period === period) {
    const noDataAtAll = data.orders === 0;
    if (noDataAtAll && period !== "all") {
      return (
        <div className="space-y-3">
          <Tabs items={PERIODS} value={period} onChange={setPeriod} ariaLabel="Давраи омор" />
          <EmptyState
            icon={CirclePlus}
            title="Дар ин давра фармоиш нест"
            hint="Давраи «Ҳама»-ро интихоб кунед ё вақтро тағир диҳед."
          />
        </div>
      );
    }
  }

  if (!data) return <SkeletonCards count={6} />;

  const negative = data.profit_tjs < 0;

  const cards: {
    label: string;
    value: string;
    icon: LucideIcon;
    tone: Tone;
    sub?: string;
  }[] = [
    {
      label: "Фоида",
      value: formatSm(data.profit_tjs),
      icon: PiggyBank,
      tone: profitTone(data.profit_tjs),
      sub: data.orders ? `${data.paid_orders} пардохтшуда` : undefined,
    },
    {
      label: "Даромад",
      value: formatSm(data.revenue_tjs),
      icon: TrendingUp,
      tone: "blue",
    },
    {
      label: "Харид",
      value: formatSm(data.cost_tjs),
      icon: Wallet,
      tone: "yellow",
    },
    {
      label: "Фармоишҳо",
      value: String(data.orders),
      icon: CirclePlus,
      tone: "neutral",
      sub: `${data.paid_orders} пардохтшуда`,
    },
    {
      label: "Корбарони нав",
      value: String(data.new_users),
      icon: Users,
      tone: "neutral",
    },
    {
      label: "Фоидаи 1 фармоиш",
      value: formatSm(data.avg_profit_per_order_tjs),
      icon: Coins,
      tone: profitTone(data.avg_profit_per_order_tjs),
    },
  ];

  return (
    <div className="space-y-3">
      {/* 🗂 Филтри давра — скролл дар мобилӣ */}
      <Tabs items={PERIODS} value={period} onChange={setPeriod} ariaLabel="Давраи омор" />

      {err && <ErrorState message={err} onRetry={() => load(period)} />}

      {/* 🃏 6 картҳои омор */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {cards.map((c) => (
          <StatCard
            key={c.label}
            label={c.label}
            value={c.value}
            sub={c.sub}
            icon={c.icon}
            tone={c.tone}
          />
        ))}
      </div>

      {/* 📈 Чарт: фоида дар ҳар соат (имрӯз) ё рӯз (боқимонда) */}
      <div className="card p-4">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">
            {data.granularity === "hour" ? "Фоидаи соатӣ" : "Фоидаи рӯзона"}
          </h3>
          <span className={`text-xs font-medium ${negative ? "text-rose-600" : "text-emerald-600"}`}>
            {formatSm(data.profit_tjs)}
          </span>
        </div>
        <MiniBars
          bars={data.daily.map((d) => ({ label: d.label, value: d.profit_tjs }))}
          tone={negative ? "red" : "green"}
        />
        {data.daily.length === 0 && (
          <p className="py-4 text-center text-xs opacity-50">Маълумот барои чарт нест</p>
        )}
      </div>

      {/* 🟡 Огоҳинома: қисме аз даромад БЕ нархи харид → фоида баландтар нишон дода мешавад */}
      {data.uncosted_revenue_tjs > 0 && (
        <div className="card inline-flex items-start gap-2 border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertTriangle size={16} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            Даромади <b>{formatSm(data.uncosted_revenue_tjs)}</b> бе нархи
            харид аст → фоида то ҳамин маблағ баландтар нишон дода мешавад.
            Нархи харидро пур кунед, то фоидаи воқеӣ дақиқ шавад.
          </span>
        </div>
      )}
    </div>
  );
}
