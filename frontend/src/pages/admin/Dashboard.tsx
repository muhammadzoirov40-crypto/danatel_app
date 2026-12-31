import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock3, ShoppingBag, TrendingUp, Users, type LucideIcon } from "lucide-react";
import DashboardDetails from "../../components/admin/DashboardDetails";
import { api } from "../../api/client";
import type { AdminTopup, Order, StatsOverview } from "../../types";
import type { LiveEvent } from "../../hooks/useAdminLive";
import { formatSmNumber } from "../../utils/money";
import { ErrorState, MiniBars, SkeletonCards, StatCard, Tabs, type TabItem, type Tone } from "../../components/admin/Primitives";

type Period = "today" | "week" | "month" | "all";

const PERIODS: TabItem<Period>[] = [
  { id: "today", label: "Имрӯз" },
  { id: "week", label: "Ҳафта" },
  { id: "month", label: "Моҳ" },
  { id: "all", label: "Ҳама" },
];

export default function Dashboard({
  live,
  refreshKey,
  onNavigate,
}: {
  live?: LiveEvent | null;
  refreshKey?: number;
  onNavigate?: (tab: "orders" | "topups") => void;
} = {}) {
  const [period, setPeriod] = useState<Period>("today");
  const [data, setData] = useState<StatsOverview | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [pendingOrders, setPendingOrders] = useState<Order[]>([]);
  const [pendingTopups, setPendingTopups] = useState<AdminTopup[]>([]);
  const [pendingLoading, setPendingLoading] = useState(true);
  const [weekData, setWeekData] = useState<StatsOverview | null>(null);
  const requestVersion = useRef(0);

  const load = useCallback((p: Period) => {
    const version = ++requestVersion.current;
    setLoading(true);
    setErr("");
    api.statsOverview(p)
      .then((d) => { if (version === requestVersion.current) setData(d); })
      .catch((e) => { if (version === requestVersion.current) setErr((e as Error)?.message ?? "Хатогии номаълум"); })
      .finally(() => { if (version === requestVersion.current) setLoading(false); });
  }, []);

  useEffect(() => {
    load(period);
    return () => { requestVersion.current += 1; };
  }, [period, load, refreshKey]);

  useEffect(() => {
    const type = live?.msg.type;
    if (type === "purchase_new" || type === "user_registered" || type === "balance_changed") load(period);
  }, [live, period, load]);

  useEffect(() => {
    let alive = true;
    setPendingLoading(true);
    Promise.allSettled([api.adminOrders("pending"), api.adminTopups("pending")])
      .then(([ordersResult, topupsResult]) => {
        if (!alive) return;
        if (ordersResult.status === "fulfilled") setPendingOrders(ordersResult.value);
        if (topupsResult.status === "fulfilled") setPendingTopups(topupsResult.value);
      })
      .finally(() => { if (alive) setPendingLoading(false); });
    return () => { alive = false; };
  }, [refreshKey]);

  useEffect(() => {
    let alive = true;
    api.statsOverview("week").then((value) => { if (alive) setWeekData(value); }).catch(() => undefined);
    return () => { alive = false; };
  }, [refreshKey]);

  if (err && !data) return <ErrorState message={err} onRetry={() => load(period)} />;
  if (loading && !data) return <SkeletonCards count={4} />;
  if (!data) return <SkeletonCards count={4} />;

  const cards: { label: string; value: string; icon: LucideIcon; tone: Tone }[] = [
    { label: period === "today" ? "Фармоишҳои имрӯз" : "Фармоишҳо дар давра", value: String(data.orders), icon: ShoppingBag, tone: "blue" },
    { label: period === "today" ? "Даромади имрӯз" : "Даромад дар давра", value: `${formatSmNumber(data.revenue_tjs)} сомонӣ`, icon: TrendingUp, tone: "blue" },
    { label: "Фармоишҳои интизорӣ", value: pendingLoading ? "…" : String(pendingOrders.length), icon: Clock3, tone: "yellow" },
    { label: "Корбарони нав", value: String(data.new_users), icon: Users, tone: "neutral" },
  ];
  const pendingTotal = pendingOrders.length + pendingTopups.length;

  return (
    <div className="space-y-3">
      <Tabs items={PERIODS} value={period} onChange={setPeriod} ariaLabel="Давраи омор" />
      {err && <ErrorState message={err} onRetry={() => load(period)} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => <StatCard key={card.label} {...card} />)}
      </div>

      <section className="card p-4" aria-labelledby="admin-quick-work-title">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 id="admin-quick-work-title" className="text-base font-bold">Кори фаврӣ</h2>
            <p className="mt-1 text-xs" style={{ color: "var(--ad-muted)" }}>Амалҳое, ки ҳоло диққати шуморо мехоҳанд</p>
          </div>
          {pendingTotal > 0 && <span className="ad-pill ad-pill--blue">{pendingTotal}</span>}
        </div>
        {pendingLoading ? (
          <div className="ad-skel h-12 w-full" aria-label="Бор шуда истодааст" />
        ) : pendingTotal === 0 ? (
          <p className="rounded-xl border border-dashed p-3 text-sm" style={{ borderColor: "var(--ad-border)", color: "var(--ad-muted)" }}>Ҳамаи амалҳои фаврӣ анҷом ёфтанд.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {pendingOrders.length > 0 && (
              <button type="button" className="ad-row flex items-center justify-between gap-3 rounded-xl border text-left" onClick={() => onNavigate?.("orders")}>
                <span><b>Фармоишҳои интизорӣ</b><small className="mt-1 block" style={{ color: "var(--ad-muted)" }}>{pendingOrders.length} фармоиш</small></span>
                <span className="font-bold" style={{ color: "var(--ad-primary)" }}>Дидан →</span>
              </button>
            )}
            {pendingTopups.length > 0 && (
              <button type="button" className="ad-row flex items-center justify-between gap-3 rounded-xl border text-left" onClick={() => onNavigate?.("topups")}>
                <span><b>Пардохтҳои интизорӣ</b><small className="mt-1 block" style={{ color: "var(--ad-muted)" }}>{pendingTopups.length} дархост</small></span>
                <span className="font-bold" style={{ color: "var(--ad-primary)" }}>Дидан →</span>
              </button>
            )}
          </div>
        )}
      </section>

      <DashboardDetails refreshKey={refreshKey} />

      <div className="card p-4">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">Даромади 7 рӯз</h3>
          <span className="text-xs font-medium text-emerald-600">{formatSmNumber(weekData?.revenue_tjs ?? 0)} сомонӣ</span>
        </div>
        <MiniBars bars={(weekData?.daily ?? []).map((d) => ({ label: d.label, value: d.revenue_tjs }))} tone="green" />
        {(weekData?.daily.length ?? 0) === 0 && <p className="py-4 text-center text-xs opacity-50">Маълумот барои график нест</p>}
      </div>

      {data.uncosted_revenue_tjs > 0 && (
        <div className="card inline-flex items-start gap-2 border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertTriangle size={16} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>Даромади <b>{formatSmNumber(data.uncosted_revenue_tjs)} сомонӣ</b> бе нархи харид аст. Нархҳои харидро пур кунед, то фоидаи воқеӣ нишон дода шавад.</span>
        </div>
      )}
    </div>
  );
}
