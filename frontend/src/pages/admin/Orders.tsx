import { Fragment, useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  Gamepad2,
  KeyRound,
  Layers,
  Loader2,
  ReceiptText,
  UserRound,
} from "lucide-react";
import { api } from "../../api/client";
import type { Order, OrderDetail, OrderStatus } from "../../types";
import { STATUS_META } from "../../types";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import GameLogo from "../../components/GameLogo";
import type { LiveEvent } from "../../hooks/useAdminLive";
import { formatSm } from "../../utils/money";
import {
  Button,
  Chips,
  EmptyState,
  ErrorState,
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
      const d = await api.adminOrders(filter === "all" ? undefined : filter);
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
  }, [filter, t]);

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
    setBusy(id);
    try {
      await api.updateOrder(id, status);
      await load();
    } catch (e) {
      setErr((e as Error)?.message ?? t("error"));
    } finally {
      setBusy(null);
    }
  };

  /** Ягона қатори филтри вазъият — чипҳои мечаппа (на тугмаҳои дароз) */
  const filterChips: ChipDef<string>[] = FILTERS.map((f) => ({
    id: f,
    label:
      f === "all" ? t("all") : t(STATUS_META[f as OrderStatus].key ?? "status"),
    icon: f === "all" ? Layers : STATUS_META[f as OrderStatus].icon,
  }));

  return (
    <div className="space-y-4">
      {/* Филтрҳои вазъият — як қатор чипҳо (мечаппаад, ҳеҷ гоҳ дароз намешавад) */}
      <Chips
        items={filterChips}
        value={filter}
        onChange={setFilter}
        ariaLabel="Филтри вазъият"
      />

      {err && <ErrorState message={err} onRetry={() => void load()} />}

      {/* Мобилӣ: корт — Десктоп: ҷадвал */}
      {loading ? (
        <SkeletonRows count={5} />
      ) : orders.length === 0 ? (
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
                {orders.map((o) => (
                  <Fragment key={o.id}>
                    <tr
                      className="transition-colors duration-150 hover:bg-[var(--ad-press)]"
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
                        <ReceiptCell order={o} t={t} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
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
                    {openId === o.id && (
                      <tr style={{ background: "var(--ad-canvas)" }}>
                        <td colSpan={8} className="px-4 py-3">
                          {details[o.id] ? (
                            <DetailCodes d={details[o.id]} t={t} />
                          ) : (
                            <span
                              className="inline-flex items-center gap-2 text-xs"
                              style={{ color: "var(--ad-muted)" }}
                            >
                              <Loader2
                                className="h-4 w-4 animate-spin"
                                aria-hidden
                              />
                              {t("loading")}
                            </span>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Мобилӣ */}
          <div className="md:hidden space-y-3">
            {orders.map((o) => (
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
                  {formatSm(o.amount_tjs)}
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
                {openId === o.id && (
                  <div id={`odetail-${o.id}`} className="mt-3">
                    {details[o.id] ? (
                      <DetailCodes d={details[o.id]} t={t} />
                    ) : (
                      <span
                        className="inline-flex items-center gap-2 text-xs"
                        style={{ color: "var(--ad-muted)" }}
                      >
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden
                        />
                        {t("loading")}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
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
