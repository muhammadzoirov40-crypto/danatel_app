import { useEffect, useState } from "react";
import { Gift, Loader2, X } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { formatSm } from "../utils/money";
import { useToast } from "./ui/micro";

interface TierRow {
  id?: number;
  threshold: string;
  bonus: string;
  active: boolean;
  dirty: boolean;
}

interface BonusTiersProps {
  live?: any;
  refreshKey?: any;
}

export default function BonusTiers({ live, refreshKey }: BonusTiersProps) {
  const { t, isAdmin } = useApp();
  const toast = useToast();

  const [rows, setRows] = useState<TierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    api.adminBonusTiers().then((d: any[]) => {
      if (!alive) return;
      setRows(
        d.map((t: any) => ({
          id: t.id,
          threshold: formatSm(t.threshold_amount),
          bonus: formatSm(t.bonus_amount),
          active: t.is_active,
          dirty: false,
        }))
      );
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>, rowIdx: number, field: "threshold" | "bonus") => {
    const value = e.target.value.trim();
    const newRows = [...rows];
    newRows[rowIdx][field] = value;
    newRows[rowIdx].dirty = true;
    setRows(newRows);
  };

  const toggleActive = (rowIdx: number) => {
    const newRows = [...rows];
    newRows[rowIdx].active = !newRows[rowIdx].active;
    newRows[rowIdx].dirty = true;
    setRows(newRows);
  };

  const addRow = () => {
    const newRows = [
      ...rows,
      { id: undefined, threshold: "", bonus: "", active: true, dirty: true },
    ];
    setRows(newRows);
  };

  const canSave = () => {
    for (const row of rows) {
      if (!row.threshold || !row.bonus || row.dirty && !row.id) return false;
      const th = parseFloat(row.threshold);
      const bn = parseFloat(row.bonus);
      if (th <= 0 || bn <= 0) return false;
    }
    return true;
  };

  const save = async () => {
    if (saving) return;
    if (!canSave()) {
      toast(t("bonusRowInvalid"), "error");
      return;
    }

    // Check duplicate active thresholds among rows
    const activeThresholds = rows
      .filter((r) => r.dirty && r.active)
      .map((r) => parseFloat(r.threshold));
    const hasDuplicate = activeThresholds.some(
      (th, i) => activeThresholds.indexOf(th) !== i && activeThresholds.indexOf(th) > -1
    );
    if (hasDuplicate) {
      toast(t("bonusDuplicate"), "error");
      return;
    }

    setSaving(true);
    setError("");

    try {
      for (const row of rows) {
        if (!row.dirty) continue;
        if (row.id) {
          // PATCH existing
          await api.updateBonusTier(row.id, {
            threshold_amount: row.threshold ? parseFloat(row.threshold) : undefined,
            bonus_amount: row.bonus ? parseFloat(row.bonus) : undefined,
            is_active: row.active,
          });
        } else {
          // POST new
          await api.createBonusTier({
            threshold_amount: parseFloat(row.threshold),
            bonus_amount: parseFloat(row.bonus),
          });
        }
      }
      // Refetch
      api.adminBonusTiers().then((d: any[]) => {
        setRows(
          d.map((t: any) => ({
            id: t.id,
            threshold: formatSm(t.threshold_amount),
            bonus: formatSm(t.bonus_amount),
            active: t.is_active,
            dirty: false,
          }))
        );
        toast(t("bonusSaved"), "success");
      });
    } catch (e: any) {
      toast(e?.detail ?? t("bonusSaved"), "error");
    } finally {
      setSaving(false);
    }
  };

  const del = (rowIdx: number) => {
    if (!rows[rowIdx].dirty && rows[rowIdx].id) {
      if (window.confirm(t("bonusDeleteConfirm"))) {
        api.deleteBonusTier(rows[rowIdx].id).then(() => {
          setRows(rows.filter((_, i) => i !== rowIdx));
          toast(t("bonusDeleted"), "success");
        });
      }
    } else {
      // marked dirty: just remove from local state
      setRows(rows.filter((_, i) => i !== rowIdx));
      toast(t("bonusDeleted"), "success");
    }
  };

  if (loading) {
    return <p className="text-center py-12">{t("loading")}</p>;
  }

  if (rows.length === 0) {
    return (
      <div className="card p-8 text-center text-slate-400">
        <Gift className="h-12 w-12 mx-auto mb-4 opacity-50" />
        <p>{t("bonusEmpty")}</p>
        <button
          className="btn btn-primary my-4"
          onClick={addRow}
          disabled={!isAdmin}
        >
          {t("bonusAddTier")}
        </button>
        <p className="text-xs">{t("bonusHint")}</p>
      </div>
    );
  }

  return (
    <div className="p-4">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="font-bold inline-flex items-center gap-2">
          <Gift className="text-brand-600" /> {t("adminBonusTiers")}
        </h2>
        <span className="text-xs text-slate-500">
          {rows.length} {rows.length === 1 ? "tier" : "tiers"}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {rows.map((row, i) => (
          <div
            key={row.id ?? i}
            className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 space-y-3 min-h-[120px]"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label text-xs uppercase tracking-wider">{t("bonusThreshold")}</label>
                <input
                  className="input"
                  inputMode="decimal"
                  value={row.threshold}
                  onChange={(e) => handleInput(e, i, "threshold")}
                  placeholder={t("bonusThreshold")}
                />
              </div>
              <div>
                <label className="label text-xs uppercase tracking-wider">{t("bonusAmount")}</label>
                <input
                  className="input"
                  inputMode="decimal"
                  value={row.bonus}
                  onChange={(e) => handleInput(e, i, "bonus")}
                  placeholder={t("bonusAmount")}
                />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <button
                role="switch"
                aria-checked={row.active}
                onClick={() => toggleActive(i)}
                className={`flex items-center gap-2 text-sm transition
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400`}
                >
                  <span>{row.active ? "Фаъол" : "Хомӯш"}</span>
                </button>
              <button
                onClick={() => del(i)}
                className="text-rose-600 text-sm min-h-[44px] px-3 py-1.5 rounded"
                title={t("delete")}
              >
                <X className="opacity-70" /> {t("delete")}
              </button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          <button
            className="btn min-h-[44px]"
            onClick={addRow}
            disabled={!isAdmin}
          >
            <Gift className="shrink-0" /> {t("bonusAddTier")}
          </button>
          <button
            className="btn-primary min-h-[44px]"
            onClick={save}
            disabled={saving || !canSave()}
          >
            <svg
              className="inline-block align-middle"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d="M0 0h24v24H0V0zm0 0h24v24H0V0zm0 0h24v24H0V0zm0 0h24v24H0V0zm0 0h24v24H0V0zm0 0h24v24H0V0zm0 0h24v24H0V0zm0 0h24v24H0V0zm0 0h24v24H0V0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87L15 3.87a4 4 0 0 0-3.5-1.85A4 4 0 0 0 11 8a4 4 0 0 0 1.39 5.35l3.39 3.39a4 4 0 0 0 5.36 0l3.39-3.39A4 4 0 0 0 19 21a4 4 0 0 0 3-3.87z" />
            </svg> {t("save")}
          </button>
        </div>
      </div>
  );
}