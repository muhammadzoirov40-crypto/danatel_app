import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Inbox, Loader2, PackageOpen, RefreshCw } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api } from "../api/client";
import type { GameId, Order } from "../types";
import BackButton from "../components/BackButton";
import StickyHeader from "../components/StickyHeader";
import OrderCard from "../components/OrderCard";
import GameIdCard from "../components/GameIdCard";
import TwoPaneLayout from "../components/TwoPaneLayout";
import { Ic, Skeleton } from "../components/ui/micro";

interface PaneShellProps {
  title: string;
  count: number;
  body: ReactNode;
}

function PaneShell({ title, count, body }: PaneShellProps) {
  return (
    <div className="min-w-full space-y-3">
      <div
        className="sticky top-0 z-10 -mx-4 rounded-2xl border-b border-slate-200/80 bg-[#f5f9ff]/85 px-4 py-3 backdrop-blur dark:border-white/10 dark:bg-slate-950/85 md:mx-0"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="truncate text-base font-extrabold tracking-tight text-slate-700 dark:text-slate-200">
            {title}
          </h2>
          <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold text-slate-500 shadow-sm dark:bg-white/10 dark:text-slate-300">
            {count}
          </span>
        </div>
      </div>
      {body}
    </div>
  );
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

function IdsSkeleton({ n = 3 }: { n?: number }) {
  return (
    <ul className="space-y-2">
      {Array.from({ length: n }, (_, i) => (
        <li
          key={i}
          className="flex gap-3 rounded-xl border border-slate-200 p-4 dark:border-white/10"
        >
          <div aria-hidden className="h-11 w-11 rounded-xl bg-slate-200 dark:bg-slate-700" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton lines={1} height={20} />
            <Skeleton lines={1} height={12} />
          </div>
        </li>
      ))}
    </ul>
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
  const [ids, setIds] = useState<GameId[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [idsLoading, setIdsLoading] = useState(true);
  const [ordersErr, setOrdersErr] = useState("");
  const [idsErr, setIdsErr] = useState("");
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

  const loadIds = useCallback(async () => {
    setIdsLoading(true);
    setIdsErr("");
    try {
      setIds(await api.gameIds(lang));
    } catch (e) {
      setIdsErr((e as Error)?.message || t("error"));
    } finally {
      setIdsLoading(false);
    }
  }, [lang, t]);

  useEffect(() => {
    if (user) {
      void loadOrders();
      void loadIds();
    }
  }, [user, loadOrders, loadIds]);

  useEffect(() => {
    if (!user && authReady) {
      nav("/login", { replace: true });
    }
  }, [user, authReady, nav]);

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

  const updateGameId = async (id: number, nickname: string | null) => {
    const updated = await api.updateGameId(id, { nickname });
    setIds((list) => list.map((x) => (x.id === id ? updated : x)));
  };

  const deleteGameId = async (id: number) => {
    await api.deleteGameId(id);
    setIds((list) => list.filter((x) => x.id !== id));
  };

  return (
    <div className="profile-soft min-h-[calc(100vh-4rem)]">
      <StickyHeader title={t("myOrders")} />
      <div className="mx-auto max-w-6xl space-y-4 px-4 pt-[calc(64px+env(safe-area-inset-top,0px))] md:pt-8">
        <div className="hidden items-center gap-2.5 flex-wrap md:flex">
          <BackButton iconOnly />
          <h1 className="text-2xl md:text-3xl font-black tracking-tight">{t("myOrders")}</h1>
        </div>

        {ordersErr && <ErrorBox msg={ordersErr} retry={() => void loadOrders()} />}
        {idsErr && <ErrorBox msg={idsErr} retry={() => void loadIds()} />}

        <TwoPaneLayout
          left={
            <PaneShell
              title={t("ordersColumn")}
              count={filteredOrders.length}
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
          }
          right={
            <PaneShell
              title={t("idsColumn")}
              count={ids.length}
              body={
                <>
                  {idsLoading && <IdsSkeleton />}
                  {!idsLoading && !idsErr && ids.length === 0 && (
                    <div className="card py-12 text-center">
                      <div className="mb-3 flex justify-center text-slate-300 dark:text-slate-600">
                        <Ic icon={PackageOpen} size="xl" strokeWidth={1.5} />
                      </div>
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {t("gameIdsEmpty")}
                      </p>
                      <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                        {t("gameIdsListHint")}
                      </p>
                    </div>
                  )}
                  {!idsLoading && ids.length > 0 && (
                    <ul className="space-y-2">
                      {ids.map((g) => (
                        <GameIdCard
                          key={g.id}
                          item={g}
                          onNicknameChange={updateGameId}
                          onDelete={deleteGameId}
                        />
                      ))}
                    </ul>
                  )}
                </>
              }
            />
          }
          leftLabel={t("myOrders")}
          rightLabel={t("tabIdsMine")}
        />
      </div>
    </div>
  );
}
