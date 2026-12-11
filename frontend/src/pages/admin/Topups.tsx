import { useCallback, useEffect, useState } from "react";
import type { LiveEvent } from "../../hooks/useAdminLive";
import { RefreshCw } from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import { formatSm } from "../../utils/money";
import type { AdminTopup } from "../../types";
import {
  Button,
  Chips,
  EmptyState,
  ErrorState,
  SkeletonRows,
  StatusBadge,
} from "../../components/admin/Primitives";
import { ADMIN_ICONS } from "../../components/admin/icons";

type Filter = "" | "pending" | "approved" | "reverted" | "rejected";

const STATUS_LABEL: Record<AdminTopup["status"], string> = {
  awaiting_receipt: "topupAwaiting",
  pending: "topupWaitReview",
  approved: "topupApproved",
  rejected: "topupRejected",
  reverted: "topupReverted",
  expired: "topupExpiredShort",
};

/**
 * 💳 Дархостҳои пур кардани баланс — санҷиш + қабул/рад.
 * Ҳамон амалиётҳо аз Telegram-бот ҳам кор мекунанд (як хидмат).
 */
export default function Topups({
  live,
  refreshKey,
}: {
  live?: LiveEvent | null;
  refreshKey?: number;
} = {}) {
  const { t, lang } = useApp();
  const [rows, setRows] = useState<AdminTopup[]>([]);
  const [filter, setFilter] = useState<Filter>("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await api.adminTopups(filter || undefined));
      setErr("");
    } catch {
      setErr(t("error"));
    } finally {
      setLoading(false);
    }
  }, [filter, t]);

  useEffect(() => {
    void load();
  }, [load]);

  // 📡 Дархостҳо дар ҷояшон нав мешаванд (WX + fallback polling)
  useEffect(() => {
    if (refreshKey != null && refreshKey > 0) void load();
  }, [load, refreshKey]);

  useEffect(() => {
    if (live?.msg.type === "topup_updated" || live?.msg.type === "balance_changed") {
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const decide = async (id: number, approve: boolean) => {
    if (busy !== null) return; // бе дубликация
    setBusy(id);
    setErr("");
    try {
      if (approve) await api.adminTopupApprove(id);
      else await api.adminTopupReject(id);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("error"));
    } finally {
      setBusy(null);
    }
  };

  /** 🔄 Возвратка — бо тасдиқи корбар */
  const revert = async (id: number) => {
    if (busy !== null) return; // бе дубликация
    if (!window.confirm(t("topupRevertConfirm"))) return;
    setBusy(id);
    setErr("");
    try {
      await api.adminTopupRevert(id);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("error"));
    } finally {
      setBusy(null);
    }
  };

  const viewReceipt = async (path: string) => {
    try {
      const url = await api.fetchReceipt(path);
      window.open(url, "_blank");
    } catch {
      setErr(t("error"));
    }
  };

  const allLabel = lang === "ru" ? "Все" : "Ҳама";
  const filters: { id: Filter; label: string }[] = [
    { id: "", label: allLabel },
    { id: "pending", label: t("topupWaitReview") },
    { id: "approved", label: t("topupApproved") },
    { id: "reverted", label: t("topupReverted") },
    { id: "rejected", label: t("topupRejected") },
  ];

  return (
    <div>
      {/* Филтрҳои вазъият — чипҳои мечаппа + навсозӣ */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <Chips
            items={filters}
            value={filter}
            onChange={setFilter}
            ariaLabel="Филтри вазъият"
          />
        </div>
        <button
          onClick={() => void load()}
          className="ad-btn-icon shrink-0"
          aria-label={t("refresh") || "↻"}
          title={t("refresh")}
        >
          <Ic
            icon={RefreshCw}
            size="md"
            className={loading ? "animate-spin" : ""}
          />
        </button>
      </div>

      {err && (
        <div role="alert" className="mb-3">
          <ErrorState message={err} onRetry={() => void load()} />
        </div>
      )}

      {loading && rows.length === 0 ? (
        <SkeletonRows count={4} />
      ) : rows.length === 0 ? (
        <EmptyState title={t("topupNoRequests")} />
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  {/* Маблағ — калон, сахт, ранги асосӣ */}
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className="text-xs font-semibold"
                      style={{ color: "var(--ad-muted)" }}
                    >
                      #{r.id}
                    </span>
                    <span
                      className="text-lg font-bold tabular-nums"
                      style={{ color: "var(--ad-primary)" }}
                    >
                      {formatSm(r.amount_tjs)}
                    </span>
                  </div>
                  <div
                    className="mt-1 truncate text-xs"
                    style={{ color: "var(--ad-muted)" }}
                  >
                    {r.user_name ||
                      r.user_phone ||
                      (r.user_id ? `#${r.user_id}` : "—")}
                  </div>
                  <div
                    className="mt-0.5 text-xs"
                    style={{ color: "var(--ad-muted)" }}
                  >
                    {new Date(r.created_at).toLocaleString(
                      lang === "ru" ? "ru-RU" : "tj-TJ",
                    )}
                  </div>
                </div>

                <StatusBadge
                  status={r.status}
                  label={t(STATUS_LABEL[r.status])}
                />
              </div>

              {/* Амалҳо: чек · қабул · рад · возвратка */}
              <div className="mt-3 flex flex-wrap gap-2">
                {r.receipt_file && (
                  <Button
                    variant="secondary"
                    icon={ADMIN_ICONS.receipt}
                    onClick={() => void viewReceipt(r.receipt_file!)}
                    aria-label={t("topupReceipt")}
                  >
                    {t("receiptPhoto")}
                  </Button>
                )}

                {r.status === "pending" && (
                  <>
                    <Button
                      variant="primary"
                      icon={ADMIN_ICONS.accept}
                      loading={busy === r.id}
                      disabled={busy !== null}
                      onClick={() => void decide(r.id, true)}
                      aria-label={t("approve")}
                    >
                      {t("approve")}
                    </Button>
                    <Button
                      variant="danger"
                      icon={ADMIN_ICONS.reject}
                      loading={busy === r.id}
                      disabled={busy !== null}
                      onClick={() => void decide(r.id, false)}
                      aria-label={t("reject")}
                    >
                      {t("reject")}
                    </Button>
                  </>
                )}

                {r.status === "approved" && (
                  <Button
                    variant="danger"
                    icon={ADMIN_ICONS.revert}
                    loading={busy === r.id}
                    disabled={busy !== null}
                    onClick={() => void revert(r.id)}
                    aria-label={t("topupRevert")}
                  >
                    {t("topupRevert")}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
