import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Package, Star } from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import type { AdminReviewList } from "../../types";
import { Ic } from "../../components/Icons";
import { ADMIN_ICONS } from "../../components/admin/icons";
import {
  Button,
  DangerButton,
  EmptyState,
  ErrorState,
  SkeletonRows,
  StatCard,
} from "../../components/admin/Primitives";

/** Рейтинги 5-ситорагӣ бо иконкаҳои касбӣ */
function Stars({ value }: { value: number }) {
  return (
    <span
      className="inline-flex items-center gap-0.5"
      role="img"
      aria-label={`${value}/5`}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <Ic
          key={i}
          icon={Star}
          size="xs"
          className={
            i <= value
              ? "fill-current text-[var(--ad-warning)]"
              : "text-[var(--ad-off)]"
          }
        />
      ))}
    </span>
  );
}

/** Санҷиши отзывҳо — админ тасдиқ / рад / нест мекунад */
export default function Reviews() {
  const { t } = useApp();
  const [data, setData] = useState<AdminReviewList | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState<number | null>(null);

  const load = () =>
    api
      .adminReviews()
      .then(setData)
      .catch((e) => setErr((e as Error).message));

  useEffect(() => {
    load();
  }, []);

  async function act(id: number, fn: () => Promise<unknown>) {
    setBusy(id);
    setErr("");
    try {
      await fn();
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (err) return <ErrorState message={err} onRetry={load} />;
  if (!data) return <SkeletonRows count={4} />;

  const pending = data.items.filter((r) => !r.is_approved);
  const approved = data.items.filter((r) => r.is_approved);

  return (
    <div className="space-y-5">
      {/* Омор — 3 картҳои баробар */}
      <div className="grid grid-cols-3 gap-3">
        <StatCard
          label={t("rating")}
          value={String(data.rating_avg || "—")}
          icon={Star}
          tone="yellow"
        />
        <StatCard
          label={t("approved")}
          value={String(data.reviews_total)}
          icon={CheckCircle2}
          tone="green"
        />
        <StatCard
          label={t("pendingReview")}
          value={String(data.pending)}
          icon={Clock}
          tone="blue"
        />
      </div>

      {/* Дар интизори тасдиқ */}
      <section>
        <h3 className="mb-3 inline-flex items-center gap-2 text-sm font-bold">
          <Ic icon={ADMIN_ICONS.pending} className="text-[var(--ad-warning)]" />
          {t("pendingReview")}
        </h3>
        {pending.length === 0 ? (
          <EmptyState icon={Clock} title={t("nothingPending")} />
        ) : (
          <div className="space-y-3">
            {pending.map((r) => (
              <Row
                key={r.id}
                r={r}
                busy={busy === r.id}
                t={t}
                onApprove={() => act(r.id, () => api.moderateReview(r.id, true))}
                onReject={() => act(r.id, () => api.moderateReview(r.id, false))}
                onDelete={() => act(r.id, () => api.deleteReview(r.id))}
              />
            ))}
          </div>
        )}
      </section>

      {/* Тасдиқшудаҳо */}
      <section>
        <h3 className="mb-3 inline-flex items-center gap-2 text-sm font-bold">
          <Ic icon={ADMIN_ICONS.accept} className="text-[var(--ad-success)]" />
          {t("approved")}
        </h3>
        {approved.length === 0 ? (
          <EmptyState icon={CheckCircle2} title={t("nothingApproved")} />
        ) : (
          <div className="space-y-3">
            {approved.map((r) => (
              <Row
                key={r.id}
                r={r}
                busy={busy === r.id}
                t={t}
                onApprove={undefined}
                onReject={() => act(r.id, () => api.moderateReview(r.id, false))}
                onDelete={() => act(r.id, () => api.deleteReview(r.id))}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Row({
  r,
  busy,
  t,
  onApprove,
  onReject,
  onDelete,
}: {
  r: AdminReviewList["items"][number];
  busy: boolean;
  t: (k: string) => string;
  onApprove?: () => void;
  onReject: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{r.author_name}</span>
        <Stars value={r.rating} />
        <span className="text-xs tabular-nums text-[var(--ad-muted)]">#{r.id}</span>
        {r.order_id && (
          <span className="inline-flex items-center gap-1 text-xs text-[var(--ad-muted)]">
            <Ic icon={Package} size="xs" />
            #{r.order_id}
          </span>
        )}
      </div>

      <p className="mt-2 whitespace-pre-wrap text-sm" style={{ color: "var(--ad-text)" }}>
        {r.text}
      </p>

      {r.created_at && (
        <time
          className="mt-1 block text-xs text-[var(--ad-muted)]"
          dateTime={r.created_at}
        >
          {new Date(r.created_at).toLocaleString()}
        </time>
      )}

      {/* Амалҳо: Қабул · Рад · Ҳазф — ҳама ≥44px */}
      <div className="mt-3 flex flex-wrap gap-2">
        {onApprove && (
          <Button
            variant="primary"
            icon={ADMIN_ICONS.accept}
            onClick={onApprove}
            disabled={busy}
            type="button"
            className="flex-1 sm:flex-none"
          >
            {t("approve")}
          </Button>
        )}
        <Button
          variant="danger"
          icon={ADMIN_ICONS.reject}
          onClick={onReject}
          disabled={busy}
          type="button"
          className="flex-1 sm:flex-none"
        >
          {t("reject")}
        </Button>
        <DangerButton
          type="button"
          disabled={busy}
          onClick={() => {
            // Тасдиқи корбар пеш аз нест кардан (амали бебозгашт)
            if (window.confirm(`${t("delete")}: #${r.id}?`)) onDelete();
          }}
          aria-label={t("delete")}
          title={t("delete")}
          className="flex-1 sm:flex-none"
        >
          {t("delete")}
        </DangerButton>
      </div>
    </article>
  );
}
