import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";
import * as m from "framer-motion/m";
import { Link, useNavigate } from "react-router-dom";
import { Gamepad2, PackageOpen, RefreshCw } from "lucide-react";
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
  const [pullDistance, setPullDistance] = useState(0);
  const touchStartY = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();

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

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (ordersLoading || window.scrollY > 0) return;
    touchStartY.current = event.touches[0]?.clientY ?? null;
  };
  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartY.current === null || ordersLoading) return;
    const currentY = event.touches[0]?.clientY ?? touchStartY.current;
    const distance = currentY - touchStartY.current;
    if (distance <= 0) {
      setPullDistance(0);
      return;
    }
    event.preventDefault();
    setPullDistance(Math.min(88, distance * 0.55));
  };
  const handleTouchEnd = () => {
    const shouldRefresh = pullDistance >= 56 && !ordersLoading;
    touchStartY.current = null;
    setPullDistance(0);
    if (shouldRefresh) void loadOrders();
  };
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
      <div
        className="relative mx-auto max-w-6xl space-y-4 overscroll-none px-4 pt-[calc(64px+env(safe-area-inset-top,0px))] pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pt-8 md:pb-8"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        <m.div
          className="pointer-events-none absolute inset-x-0 top-[calc(64px+env(safe-area-inset-top,0px))] z-10 flex h-9 items-center justify-center gap-2 text-xs font-semibold text-slate-500 md:hidden"
          animate={{
            y: pullDistance - 36,
            opacity: Math.min(1, pullDistance / 56),
          }}
          transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
          aria-live="polite"
        >
          <m.span
            animate={{ rotate: pullDistance >= 56 ? 180 : 0 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.18 }}
          >
            <Ic icon={RefreshCw} size="sm" />
          </m.span>
          <span>{pullDistance >= 56 ? t("releaseToRefresh") : t("pullToRefresh")}</span>
        </m.div>
      {/* 📉 20.12.2026: pb-и мобилӣ (88px) ДУБОР бо pb-84-и сугроб мешуд
          → фазои холӣ дар поён. Десктоп: md:pb-8 ҳамон мемонад. */}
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
                  <div className="flex min-h-[calc(100dvh-12rem)] items-center justify-center py-4">
                    <div className="card w-full max-w-md rounded-[24px] px-6 py-8 text-center shadow-[0_18px_45px_-24px_rgba(15,23,42,0.45)]">
                      <m.div
                        className="mx-auto mb-5 grid h-24 w-24 place-items-center rounded-full bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"
                        animate={reduceMotion ? undefined : { y: [0, -5, 0] }}
                        transition={reduceMotion ? { duration: 0 } : { duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
                        aria-hidden="true"
                      >
                        <Ic icon={PackageOpen} size="3xl" strokeWidth={1.6} />
                      </m.div>
                      <h2 className="text-[18px] font-bold text-slate-900 dark:text-white">
                        {t("noOrdersYet")}
                      </h2>
                      <p className="mx-auto mt-2 max-w-[260px] text-[14px] leading-5 text-slate-500 dark:text-slate-400">
                        {t("ordersEmptyHint")}
                      </p>
                      <Link
                        to="/home"
                        className="empty-orders-cta btn-primary mx-auto mt-6 inline-flex min-h-[48px] w-full max-w-[220px] items-center justify-center gap-2 rounded-[14px] px-4 text-[15px] font-bold whitespace-nowrap transition-transform active:scale-[0.97] motion-reduce:active:scale-100"
                      >
                        <Ic icon={Gamepad2} size="md" />
                        {t("chooseGame")}
                      </Link>
                    </div>
                  </div>
                )}
                {ordersLoading && orders.length > 0 && (
                  <OrdersSkeleton n={2} />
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
