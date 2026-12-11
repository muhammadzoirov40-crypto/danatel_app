import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import { ADMIN_ICONS } from "../../components/admin/icons";
import {
  EmptyState,
  ListRow,
  SectionCard,
  SkeletonRows,
  StatusBadge,
} from "../../components/admin/Primitives";
import type { LiveEvent } from "../../hooks/useAdminLive";
import type { LoginBlock } from "../../types";

/**
 * Кӯшишҳои басташудаи вуруд — танҳо барои админ.
 * Барчасби амал: login = кабур · register = сабз · дигар = сурх (баста).
 */
function actionKey(endpoint: string): string {
  if (endpoint === "login" || endpoint === "register") return endpoint;
  return "block";
}

export default function Security({
  live,
  refreshKey,
}: {
  live?: LiveEvent | null;
  refreshKey?: number;
}) {
  const { t, lang } = useApp();
  const [rows, setRows] = useState<LoginBlock[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setRows(await api.adminLoginBlocks());
    } catch {
      /* иҷозат нест ё хато — сатрҳо холӣ мемонанд */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    if (live?.msg.type === "login_blocked") void load();
  }, [live, load]);

  const when = (value: string) => {
    const d = new Date(value);
    return Number.isNaN(d.getTime())
      ? "—"
      : d.toLocaleString(lang === "tj" ? "tj-TJ" : lang === "ru" ? "ru-RU" : lang === "uz" ? "uz-UZ" : "en-GB", {
          dateStyle: "short",
          timeStyle: "short",
        });
  };

  return (
    <SectionCard
      icon={ADMIN_ICONS.security}
      title={t("blockedAttempts")}
      count={rows.length > 0 ? rows.length : undefined}
    >
      {loading ? (
        <SkeletonRows count={3} />
      ) : rows.length === 0 ? (
        <EmptyState icon={ADMIN_ICONS.security} title={t("noBlocks")} />
      ) : (
        <div className="-mx-4 -mb-4">
          {rows.map((r) => (
            <ListRow
              key={r.id}
              leading={<Ic icon={ADMIN_ICONS.security} size="sm" />}
              title={
                <span className="font-semibold tabular-nums">{r.phone_masked}</span>
              }
              sub={<span className="tabular-nums">{r.ip_masked}</span>}
              trailing={
                <>
                  <StatusBadge status={actionKey(r.endpoint)} label={r.endpoint} />
                  <time
                    className="text-right text-xs tabular-nums text-[var(--ad-muted)]"
                    dateTime={r.created_at}
                  >
                    {when(r.created_at)}
                  </time>
                </>
              }
            />
          ))}
        </div>
      )}
    </SectionCard>
  );
}
