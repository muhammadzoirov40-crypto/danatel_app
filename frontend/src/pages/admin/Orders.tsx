import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Gamepad2,
  KeyRound,
  Layers,
  Loader2,
  ReceiptText,
  RefreshCw,
  UserRound,
  X,
} from "lucide-react";
import { api } from "../../api/client";
import type { Order, OrderDetail, OrderStatus } from "../../types";
import { STATUS_META } from "../../types";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import GameLogo from "../../components/GameLogo";
import type { LiveEvent } from "../../hooks/useAdminLive";
import { formatSmNumber } from "../../utils/money";
import {
  Button,
  Chips,
  EmptyState,
  ErrorState,
  SearchInput,
  SkeletonRows,
  StatusBadge,
  type ChipDef,
} from "../../components/admin/Primitives";
import { ADMIN_ICONS } from "../../components/admin/icons";

const FILTERS: (OrderStatus | "all")[] = [
  "all",
  "pending",
  "checking",
  "paid",
  "delivered",
  "failed",
  "refunded",
  "cancelled",
];

/** Идораи фармоишҳо */
export default function Orders({
  live,
  refreshKey,
}: {
  live?: LiveEvent | null;
  refreshKey?: number;
} = {}) {
  const { t } = useApp();
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  /** Ҳузвати харидорон: {id: "Ном · @user · 📞 рақам"} — бе онҳам кор мекунад */
  const [labels, setLabels] = useState<Record<string, string>>({});
  /** 🎮 Логотипи бозӣ барои корт: {номи бозӣ (tj) → расм} аз /admin/games */
  const [gameImgs, setGameImgs] = useState<Record<string, string>>({});
  /** 🔍 Кодҳои махфияш: зер → тафсилот ЯК дафъа гирифта мешавад */
  const [openId, setOpenId] = useState<number | null>(null);
  const [details, setDetails] = useState<Record<number, OrderDetail>>({});
  const [query, setQuery] = useState("");
  const [dateFilter, setDateFilter] = useState<"all" | "today" | "week" | "month">("all");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState("");
  const PAGE_SIZE = 10;

  const toggleDetail = async (id: number) => {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    if (details[id]) return;
    try {
      const d = await api.orderDetail(id);
      setDetails((prev) => ({ ...prev, [id]: d }));
    } catch (e) {
      setErr((e as Error)?.message ?? t("error"));
      setOpenId(null);
    }
  };

  // Логотипҳо як дафъа бор мешаванд (админ танҳо иҷозат дорад)
  useEffect(() => {
    let alive = true;
    api
      .adminGames()
      .then((gs) => {
        if (!alive) return;
        const m: Record<string, string> = {};
        for (const g of gs) if (g.image_url) m[g.name] = g.image_url;
        setGameImgs(m);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api.adminOrders();
      setOrders(d);
      setErr("");
      // Сатри харидор дар корт (хатогӣ → сатр пинҳон мемонад)
      api
        .buyerLabels(d.map((o) => o.id))
        .then(setLabels)
        .catch(() => {});
    } catch (e) {
      setErr((e as Error)?.message ?? t("error"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  // 📡 Фармоиши нав / навсозӣ → рӯйхат дар ҷояш нав мешавад
  useEffect(() => {
    if (refreshKey != null && refreshKey > 0) void load();
  }, [load, refreshKey]);

  useEffect(() => {
    if (live?.msg.type === "purchase_new" || live?.msg.type === "topup_updated") {
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const setStatus = async (id: number, status: OrderStatus) => {
    if (status === "failed" || status === "cancelled") {
      const order = orders.find((item) => item.id === id);
      const buyer = labels[id] || order?.player_nickname || "номаълум";
      const amount = order ? formatSmNumber(order.amount_tjs) : "—";
      const confirmed = window.confirm(`Ин фармоишро рад мекунед?\nХаридор: ${buyer}\nМаблағ: ${amount} сомонӣ`);
      if (!confirmed) return;
    }
    setBusy(id);
    try {
      await api.updateOrder(id, status);
      await load();
      setNotice(`Фармоиши #${id} нав шуд`);
      window.setTimeout(() => setNotice(""), 3000);
    } catch (e) {
      setErr((e as Error)?.message ?? t("error"));
    } finally {
      setBusy(null);
    }
  };

  /** Ягона қатори филтри вазъият — чипҳои мечаппа (на тугмаҳои дароз) */
  const filterChips: ChipDef<string>[] = FILTERS.map((f) => ({
    id: f,
    label: `${f === "all" ? t("all") : f === "checking" ? "Чек дар санҷиш" : t(STATUS_META[f as OrderStatus].key ?? "status")} ${f === "all" ? orders.length : orders.filter((order) => order.status === f).length}`,
    icon: f === "all" ? Layers : STATUS_META[f as OrderStatus].icon,
  }));

  const visibleOrders = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const now = Date.now();
    const since = dateFilter === "today" ? now - 86_400_000 : dateFilter === "week" ? now - 7 * 86_400_000 : dateFilter === "month" ? now - 30 * 86_400_000 : 0;
    return orders.filter((order) => {
      const matchesStatus = filter === "all" || order.status === filter;
      const matchesQuery = !normalized || [order.id, order.game_name, order.product_name, order.player_id, order.player_nickname, labels[order.id]].some((value) => String(value ?? "").toLowerCase().includes(normalized));
      const matchesDate = !since || new Date(order.created_at).getTime() >= since;
      return matchesStatus && matchesQuery && matchesDate;
    });
  }, [dateFilter, filter, labels, orders, query]);
  const pageCount = Math.max(1, Math.ceil(visibleOrders.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageOrders = visibleOrders.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [dateFilter, filter, query]);

  return (
    <div className="space-y-4">
      <div className="ad-page-heading">
        <h2>Фармоишҳо</h2>
        <button type="button" className="ad-btn-icon" onClick={() => void load()} aria-label="Навсозӣ" title="Навсозӣ">
          <Ic icon={RefreshCw} size="md" className={loading ? "animate-spin" : ""} />
        </button>
      </div>
      {/* Филтрҳои вазъият — як қатор чипҳо (мечаппаад, ҳеҷ гоҳ дароз намешавад) */}
      <div className="ad-filter-strip"><Chips
        items={filterChips}
        value={filter}
        onChange={setFilter}
        ariaLabel="Филтри вазъият"
      /></div>

      <div className="card grid gap-3 p-3 md:grid-cols-[minmax(0,1fr)_180px]">
        <SearchInput value={query} onChange={setQuery} placeholder="Ҷустуҷӯ..." ariaLabel="Ҷустуҷӯи фармоишҳо" />
        <label className="relative flex items-center">
          <CalendarDays className="pointer-events-none absolute left-3 h-4 w-4" style={{ color: "var(--ad-muted)" }} aria-hidden="true" />
          <select className="input w-full pl-9" value={dateFilter} onChange={(event) => setDateFilter(event.target.value as typeof dateFilter)} aria-label="Филтр аз рӯи сана">
            <option value="all">Ҳамаи санаҳо</option><option value="today">Имрӯз</option><option value="week">7 рӯзи охир</option><option value="month">30 рӯзи охир</option>
          </select>
        </label>
      </div>

      {err && <ErrorState message={err} onRetry={() => void load()} />}
      {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700" role="status">{notice}</div>}

      {/* Мобилӣ: корт — Десктоп: ҷадвал */}
      {loading ? (
        <SkeletonRows count={5} />
      ) : visibleOrders.length === 0 ? (
        <EmptyState title={t("noOrders")} />
      ) : (
        <>
          {/* Десктоп */}
          <div className="card hidden md:block overflow-hidden">
            <table className="w-full text-sm">
              <thead
                className="text-xs"
                style={{
                  background: "var(--ad-canvas)",
                  color: "var(--ad-muted)",
                }}
              >
                <tr>
                  <th className="text-left px-4 py-3">#</th>
                  <th className="text-left px-4 py-3">{t("game")}</th>
                  <th className="text-left px-4 py-3">{t("product")}</th>
                  <th className="text-left px-4 py-3">Player ID</th>
                  <th className="text-right px-4 py-3">{t("amount")}</th>
                  <th className="text-left px-4 py-3">{t("status")}</th>
                  <th className="text-left px-4 py-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Ic icon={ReceiptText} size="xs" />
                      {t("receiptPhoto")}
                    </span>
                  </th>
                  <th className="text-right px-4 py-3">{t("actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ad-border)]">
                {pageOrders.map((o) => (
                  <Fragment key={o.id}>
                    <tr
                      className="transition-colors duration-150 hover:bg-[var(--ad-press)]"
                      tabIndex={0}
                      role="button"
                      onClick={() => void toggleDetail(o.id)}
                      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); void toggleDetail(o.id); } }}
                    >
                      <td className="px-4 py-3 font-mono font-semibold">
                        #{o.id}
                      </td>
                      <td className="px-4 py-3">
                        {/* 🎮 Иконкаи бозӣ + ном — ҳамон тавр мисли корти корбар */}
                        <span className="flex items-center gap-2">
                          <span aria-hidden className="w-6 h-6 shrink-0">
                            <GameLogo
                              game={{
                                name: o.game_name ?? "",
                                image_url: gameImgs[o.game_name ?? ""],
                              }}
                            />
                          </span>
                          {o.game_name}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold">
                        {o.product_name}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {o.player_id}
                        {o.region && (
                          <span className="ad-pill ad-pill--blue ml-1.5">
                            {o.region}
                          </span>
                        )}
                      </td>
                      <td
                        className="px-4 py-3 text-right font-semibold tabular-nums"
                        style={{ color: "var(--ad-primary)" }}
                      >
                        {Number(o.amount_tjs).toLocaleString("tj-TJ")}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={o.status}
                          label={t(STATUS_META[o.status].key ?? "status")}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div onClick={(event) => event.stopPropagation()}><ReceiptCell order={o} t={t} /></div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap" onClick={(event) => event.stopPropagation()}>
                          {/* 🔍 Кодҳои махфияш */}
                          <Button
                            variant={openId === o.id ? "primary" : "secondary"}
                            icon={KeyRound}
                            onClick={() => void toggleDetail(o.id)}
                            aria-expanded={openId === o.id}
                            aria-label={t("hiddenCodes")}
                            title={t("hiddenCodes")}
                          />
                          <RowActions
                            order={o}
                            busy={busy === o.id}
                            onSet={setStatus}
                            t={t}
                          />
                        </div>
                      </td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Мобилӣ */}
          <div className="md:hidden space-y-3">
            {pageOrders.map((o) => (
              <div key={o.id} className="card p-4">
                {/* 1. Сарлавҳа: #ID + барчасби вазъият (рост) + стрелка */}
                <button
                  type="button"
                  onClick={() => void toggleDetail(o.id)}
                  aria-expanded={openId === o.id}
                  aria-controls={`odetail-${o.id}`}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <span
                    className="font-mono font-bold"
                    style={{ color: "var(--ad-text)" }}
                  >
                    #{o.id}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <ChevronDown
                      aria-hidden
                      className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                        openId === o.id ? "rotate-180" : ""
                      }`}
                      style={{ color: "var(--ad-muted)" }}
                    />
                    <StatusBadge
                      status={o.status}
                      label={t(STATUS_META[o.status].key ?? "status")}
                    />
                  </span>
                </button>

                {/* 2. Номи маҳсулот (сахт) + бозӣ */}
                <div className="mt-3 flex items-center gap-2">
                  <span aria-hidden className="w-7 h-7 shrink-0">
                    <GameLogo
                      game={{
                        name: o.game_name ?? "",
                        image_url: gameImgs[o.game_name ?? ""],
                      }}
                    />
                  </span>
                  <span className="min-w-0">
                    <span
                      className="block truncate text-sm font-bold"
                      style={{ color: "var(--ad-text)" }}
                    >
                      {o.product_name}
                    </span>
                    <span
                      className="block truncate text-xs"
                      style={{ color: "var(--ad-muted)" }}
                    >
                      {o.game_name}
                    </span>
                  </span>
                </div>

                {/* 3. Player ID + минтақа — пилюл */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="ad-pill">ID: {o.player_id}</span>
                  {o.region && (
                    <span className="ad-pill ad-pill--blue">{o.region}</span>
                  )}
                </div>

                {/* 4. Нарх — ранги асосӣ, сахт, рақамҳои баробар */}
                <div
                  className="mt-2 text-base font-bold tabular-nums"
                  style={{ color: "var(--ad-primary)" }}
                >
                  {formatSmNumber(o.amount_tjs)} сомонӣ
                </div>

                {/* 5. Харидор + телефон (хаста, 12px) */}
                {labels[o.id] && (
                  <div
                    className="mt-1.5 flex items-center gap-1.5 text-xs"
                    style={{ color: "var(--ad-muted)" }}
                  >
                    <Ic icon={UserRound} size="xs" className="shrink-0" />
                    <span className="truncate" title={labels[o.id]}>
                      {labels[o.id]}
                    </span>
                  </div>
                )}

                {/* 6. Расми чек — тугмаи дуюмдарҷа */}
                {(o.receipt_file || o.receipt_text) && (
                  <div className="mt-3">
                    <ReceiptCell order={o} t={t} />
                  </div>
                )}

                {/* 7. Амали асосӣ — тугмаи пурраи ранги асосӣ */}
                {o.status !== "delivered" && (
                  <div className="mt-3">
                    <RowActions
                      order={o}
                      busy={busy === o.id}
                      onSet={setStatus}
                      t={t}
                    />
                  </div>
                )}
                {/* 🔍 Кодҳои махфияш — баъд аз зер ба сарлавҳа */}
              </div>
            ))}
          </div>
          {pageCount > 1 && (
            <nav className="flex items-center justify-center gap-2" aria-label="Саҳифабандии фармоишҳо">
              <button type="button" className="btn btn-ghost grid h-11 w-11 place-items-center p-0" disabled={currentPage === 1} onClick={() => setPage((value) => Math.max(1, value - 1))} aria-label="Саҳифаи пешина"><ChevronLeft size={18} /></button>
              <span className="text-sm font-semibold" style={{ color: "var(--ad-muted)" }}>{currentPage} / {pageCount}</span>
              <button type="button" className="btn btn-ghost grid h-11 w-11 place-items-center p-0" disabled={currentPage === pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} aria-label="Саҳифаи баъдӣ"><ChevronRight size={18} /></button>
            </nav>
          )}
        </>
      )}
      {openId != null && typeof document !== "undefined" && createPortal(
        <OrderDetailPanel
          order={orders.find((item) => item.id === openId)}
          detail={details[openId]}
          loading={!details[openId]}
          busy={busy === openId}
          labels={labels}
          onClose={() => setOpenId(null)}
          onSet={setStatus}
          t={t}
        />,
        document.body,
      )}
    </div>
  );
}

function OrderDetailPanel({
  order,
  detail,
  loading,
  busy,
  labels,
  onClose,
  onSet,
  t,
}: {
  order?: Order;
  detail?: OrderDetail;
  loading: boolean;
  busy: boolean;
  labels: Record<string, string>;
  onClose: () => void;
  onSet: (id: number, status: OrderStatus) => void;
  t: (key: string) => string;
}) {
  if (!order) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-end" role="dialog" aria-modal="true" aria-label={`Фармоиши #${order.id}`}>
      <button type="button" className="absolute inset-0 bg-slate-950/50" aria-label="Пӯшидан" onClick={onClose} />
      <aside className="relative z-[91] flex max-h-[86vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border bg-[var(--ad-surface)] shadow-2xl md:h-full md:max-h-none md:rounded-none md:rounded-l-3xl" style={{ borderColor: "var(--ad-border)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
        <div className="flex items-center justify-between gap-3 border-b p-4" style={{ borderColor: "var(--ad-border)" }}>
          <div><p className="text-xs" style={{ color: "var(--ad-muted)" }}>Тафсилоти фармоиш</p><h2 className="text-lg font-bold">#{order.id}</h2></div>
          <button type="button" className="btn btn-ghost grid h-11 w-11 place-items-center p-0" aria-label="Пӯшидан" onClick={onClose}><X size={20} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="mb-4 rounded-2xl border p-3" style={{ borderColor: "var(--ad-border)", background: "var(--ad-canvas)" }}>
            <p className="font-bold">{order.product_name || "Маҳсулот"}</p>
            <p className="mt-1 text-sm" style={{ color: "var(--ad-muted)" }}>{order.game_name || "Бозӣ"} · Player ID: {order.player_id}</p>
            <p className="mt-2 text-lg font-extrabold" style={{ color: "var(--ad-primary)" }}>{formatSmNumber(order.amount_tjs)} сомонӣ</p>
            {labels[order.id] && <p className="mt-1 text-xs" style={{ color: "var(--ad-muted)" }}>{labels[order.id]}</p>}
            <div className="mt-2"><StatusBadge status={order.status} label={t(STATUS_META[order.status].key ?? "status")} /></div>
          </div>
          {loading ? <span className="inline-flex items-center gap-2 text-sm" style={{ color: "var(--ad-muted)" }}><Loader2 className="h-4 w-4 animate-spin" />{t("loading")}</span> : detail ? <DetailCodes d={detail} t={t} /> : null}
        </div>
        {order.status !== "delivered" && <div className="border-t p-4" style={{ borderColor: "var(--ad-border)" }}><RowActions order={order} busy={busy} onSet={onSet} t={t} /></div>}
      </aside>
    </div>
  );
}

/** 🧾 Чеки пардохти корбар — расми бехатар (бо токени админ) + матн */
function ReceiptCell({ order, t }: { order: Order; t: (k: string) => string }) {
  const [err, setErr] = useState("");

  const open = async () => {
    if (!order.receipt_file) return;
    setErr("");
    try {
      const url = await api.fetchReceipt(order.receipt_file);
      const w = window.open(url, "_blank", "noopener");
      if (!w) setErr(t("popupBlocked"));
      // 1 дақиқа баъд blob-ро нест мекунем
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setErr((e as Error)?.message ?? t("error"));
    }
  };

  if (!order.receipt_file && !order.receipt_text) {
    return (
      <span style={{ color: "var(--ad-muted)" }}>—</span>
    );
  }
  return (
    <div className="space-y-1.5 md:max-w-[240px]">
      {order.receipt_file && (
        <Button
          variant="secondary"
          icon={ADMIN_ICONS.receipt}
          onClick={() => void open()}
          className="w-full md:w-auto"
        >
          {t("receiptPhoto")}
        </Button>
      )}
      {err && (
        <div className="text-[11px]" style={{ color: "var(--ad-danger)" }}>
          {err}
        </div>
      )}
      {order.receipt_text && (
        <div
          className="break-words text-xs"
          style={{ color: "var(--ad-muted)" }}
        >
          {order.receipt_text}
        </div>
      )}
    </div>
  );
}

function RowActions({
  order,
  busy,
  onSet,
  t,
}: {
  order: Order;
  busy: boolean;
  onSet: (id: number, s: OrderStatus) => void;
  t: (k: string) => string;
}) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:justify-end">
      {/* 🧾 Чек расид — админ қабул ё рад мекунад */}
      {order.status === "checking" && (
        <>
          <Button
            variant="primary"
            icon={ADMIN_ICONS.accept}
            disabled={busy}
            onClick={() => onSet(order.id, "paid")}
            className="w-full md:w-auto"
          >
            {t("approve")}
          </Button>
          <Button
            variant="danger"
            icon={ADMIN_ICONS.reject}
            disabled={busy}
            onClick={() => onSet(order.id, "cancelled")}
            className="w-full md:w-auto"
          >
            {t("reject")}
          </Button>
        </>
      )}

      {order.status !== "delivered" && (
        <Button
          variant="primary"
          icon={Gamepad2}
          disabled={busy}
          onClick={() => onSet(order.id, "delivered")}
          className="w-full md:w-auto"
        >
          {t("markDelivered")}
        </Button>
      )}
      {order.status === "pending" && (
        <Button
          variant="danger"
          icon={ADMIN_ICONS.reject}
          disabled={busy}
          onClick={() => onSet(order.id, "failed")}
          aria-label={t("failed")}
          title={t("failed")}
          className="w-full md:w-auto"
        >
          {t("failed")}
        </Button>
      )}
    </div>
  );
}

/** 🔍 Кодҳои махфияши фармоиш — ник, fl_ref, транзаксия, ҳисоби DC … */
function DetailCodes({ d, t }: { d: OrderDetail; t: (k: string) => string }) {
  const fmt = (v?: string | null) =>
    v ? new Date(v).toLocaleString("tj-TJ") : "—";
  const rows: { k: string; v: string }[] = [
    { k: t("nickname"), v: d.player_nickname || "—" },
    { k: t("qtyLabel"), v: String(d.quantity || 1) },
    { k: t("flRef"), v: d.fl_ref || "—" },
    { k: t("txnId"), v: d.transaction_id || "—" },
    { k: t("dcInvoice"), v: d.dc_invoice_id || "—" },
    { k: t("language"), v: d.language || "—" },
    { k: t("payMethod"), v: d.payment_method || "—" },
    { k: t("date"), v: fmt(d.created_at) },
    { k: t("updatedAt"), v: fmt(d.updated_at) },
  ];
  return (
    <div
      className="rounded-2xl border p-3"
      style={{
        borderColor: "var(--ad-border)",
        background: "var(--ad-surface)",
      }}
    >
      <div
        className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-bold"
        style={{ color: "var(--ad-muted)" }}
      >
        <Ic icon={KeyRound} size="xs" />
        {t("hiddenCodes")}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
        {rows.map((r) => (
          <Fragment key={r.k}>
            <dt
              className="whitespace-nowrap"
              style={{ color: "var(--ad-muted)" }}
            >
              {r.k}
            </dt>
            <dd
              className="break-all font-mono"
              style={{ color: "var(--ad-text)" }}
            >
              {r.v}
            </dd>
          </Fragment>
        ))}
      </dl>
    </div>
  );
}
