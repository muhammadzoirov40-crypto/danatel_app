import { useCallback, useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import type { LiveEvent } from "../../hooks/useAdminLive";
import type { LoginBlock } from "../../types";

/** 🚫 Кӯшишҳои басташудаи вуруд — танҳо барои админ. */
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
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50">
        <h2 className="inline-flex items-center gap-2 text-sm font-bold">
          <Ic icon={ShieldAlert} size="sm" className="text-rose-600 dark:text-rose-400" />
          {t("blockedAttempts")}
        </h2>
        {rows.length > 0 && (
          <span className="badge bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">
            {rows.length}
          </span>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-2 p-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="p-6 text-center text-sm text-slate-500">{t("noBlocks")}</p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                {r.phone_masked}
              </span>
              <span className="text-xs text-slate-500">{r.ip_masked}</span>
              <span className="badge bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {r.endpoint}
              </span>
              <span className="ml-auto text-xs tabular-nums text-slate-500">{when(r.created_at)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
