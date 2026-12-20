import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Inbox, Loader2, PackageOpen, RefreshCw } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api } from "../api/client";
import type { Order } from "../types";
import BackButton from "../components/BackButton";
import StickyHeader from "../components/StickyHeader";
import OrderCard from "../components/OrderCard";
import { Ic, Skeleton } from "../components/ui/micro";

function OrdersBlock({
  body,
}: {
  body: ReactNode;
}) {
  return <div className="min-w-full space-y-3">{body}</div>;
}

function OrdersSkeleton({ n = 4 }: { n?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: n }, (_, i) => (
        <div
          key={i}
          className="flex min-h-[88px] items-center gap-3 rounded-2xl card p-3.5"
        >
          <div aria-hidden className="h-11 w-11 rounded-xl bg-slate-200 dark:bg-slate-700" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton lines={1} height={18} />
            <Skeleton lines={2} height={12} />
          </div>
        </div>
      ))}
    </div>
  );
}

function ErrorBox({ msg, retry }: { msg: string; retry: () => void }) {
  const { t } = useApp();
  return (
    <div
      role="alert"
      className="card rounded-xl border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
    >
      <div>{msg}</div>
      <button type="button" onClick={retry} className="btn-ghost mt-2 text-sm">
        <Ic icon={RefreshCw} />
        {t("retry")}
      </button>
    </div>
  );
}

export default function MyOrders() {
  const nav = useNavigate();
  const { t, lang, user, authReady } = useApp();
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);

  const [ordersErr, setOrdersErr] = useState("");
  const [filter, setFilter] = useState("all");

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersErr("");
    try {
      setOrders(await api.myOrders(lang));
    } catch (e) {
      setOrdersErr((e as Error)?.message || t("error"));
    } finally {
      setOrdersLoading(false);
    }
  }, [lang, t]);

  useEffect(() => {
    if (user) {
      void loadOrders();
    }
  }, [user, loadOrders]);

  useEffect(() => {
    if (!user && authReady) {
      nav("/login", { replace: true });
    }
  }, [user, authReady, nav]);

  // ⚠️ Hooks (useMemo) ҳатман ПЕШ аз ҳар гуна `return` меистанд — вагарна
  // React хатогии «Rendered more hooks than during the previous render»
  // медиҳад, вақте ки `user` баъди рендери аввал (скелетон) меояд.
  const uniqueGames = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of orders) {
      if (o.game_slug && !map.has(o.game_slug)) map.set(o.game_slug, o.game_name || o.game_slug);
    }
    return [...map.entries()];
  }, [orders]);

  const activeFilter = useMemo(
    () => (uniqueGames.some(([slug]) => slug === filter) ? filter : "all"),
    [uniqueGames, filter],
  );

  const filteredOrders = useMemo(
    () =>
      activeFilter === "all"
        ? orders
        : orders.filter((o) => o.game_slug === activeFilter),
    [orders, activeFilter],
  );

  if (!user) {
    if (authReady) return null;
    return (
      <div className="profile-soft min-h-[calc(100vh-4rem)]">
        <div className="mx-auto max-w-3xl space-y-4 px-4 pt-[calc(64px+env(safe-area-inset-top,0px))] md:pt-8">
          <div className="card h-12 w-64 bg-slate-100"><Skeleton lines={1} height={24} /></div>
          <div className="card h-40 bg-slate-100"><Skeleton lines={4} height={16} /></div>
          <div className="card h-40 bg-slate-100"><Skeleton lines={4} height={16} /></div>
        </div>
      </div>
    );
  }



  return (
    <div className="profile-soft min-h-[calc(100vh-4rem)]">
      <StickyHeader title={t("myOrders")} />
      {/* 📉 20.12.2026: pb-и мобилӣ (88px) ДУБОР бо pb-84-и сугроб мешуд
          → фазои холӣ дар поён. Десктоп: md:pb-8 ҳамон мемонад. */}
      <div className="mx-auto max-w-6xl space-y-4 px-4 pt-[calc(64px+env(safe-area-inset-top,0px))] md:pt-8 md:pb-8">
        <div className="hidden items-center gap-2.5 flex-wrap md:flex">
          <BackButton iconOnly />
          <h1 className="text-2xl md:text-3xl font-black tracking-tight">{t("myOrders")}</h1>
        </div>

        {ordersErr && <ErrorBox msg={ordersErr} retry={() => void loadOrders()} />}

        <div className="mx-auto w-full max-w-6xl space-y-3">
          <OrdersBlock
            body={
              <>
                {ordersLoading && filteredOrders.length === 0 && <OrdersSkeleton />}
                {!ordersLoading && !ordersErr && orders.length === 0 && (
                  <div className="card py-12 text-center">
                    <div className="mb-3 flex justify-center text-slate-300 dark:text-slate-600">
                      <Ic icon={PackageOpen} size="xl" strokeWidth={1.5} />
                    </div>
                    <p className="text-sm text-slate-500 dark:text-slate-400">{t("noOrdersYet")}</p>
                    <Link to="/home" className="btn-primary mt-4 text-sm">
                      <Ic icon={Inbox} />
                      {t("chooseGame")}
                    </Link>
                  </div>
                )}
                {ordersLoading && orders.length > 0 && (
                  <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
                    <Ic icon={Loader2} className="animate-spin" />
                    {t("loading")}
                  </div>
                )}
                {!ordersLoading && orders.length > 0 && (
                  <>
                    {uniqueGames.length > 0 && (
                      <div
                        className="flex gap-2 overflow-x-auto overscroll-x-contain pb-1 no-scrollbar scrollbar-hidden"
                        aria-label={t("filterAll")}
                      >
                        <button
                          type="button"
                          data-snow="chip"
                          onClick={() => setFilter("all")}
                          className={`min-h-[40px] shrink-0 rounded-full px-3 py-2 text-xs font-extrabold transition ${
                            activeFilter === "all"
                              ? "bg-brand-600 text-white shadow-sm"
                              : "border border-slate-200 bg-white text-slate-500 dark:border-white/10 dark:bg-white/10 dark:text-slate-300"
                          }`}
                        >
                          {t("filterAll")}
                        </button>
                        {uniqueGames.map(([slug, name]) => (
                          <button
                            key={slug}
                            type="button"
                            data-snow="chip"
                            onClick={() => setFilter(slug)}
                            className={`min-h-[40px] shrink-0 rounded-full px-3 py-2 text-xs font-extrabold transition ${
                              activeFilter === slug
                                ? "bg-brand-600 text-white shadow-sm"
                                : "border border-slate-200 bg-white text-slate-500 dark:border-white/10 dark:bg-white/10 dark:text-slate-300"
                            }`}
                          >
                            {name}
                          </button>
                        ))}
                      </div>
                    )}
                    {filteredOrders.length === 0 && (
                      <div className="card py-10 text-center text-sm text-slate-500">
                        {t("noOrdersYet")}
                      </div>
                    )}
                    {filteredOrders.map((o) => (
                      <OrderCard key={o.id} order={o} />
                    ))}
                  </>
                )}
              </>
            }
          />
        </div>

      </div>
    </div>
  );
}
