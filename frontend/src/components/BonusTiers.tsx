import { useEffect, useState } from "react";
import { Gift, Plus, Save } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { formatSmNumber } from "../utils/money";
import { useToast } from "./ui/micro";
import { ADMIN_ICONS } from "./admin/icons";
import {
  Button,
  DangerButton,
  EmptyState,
  Field,
  Input,
  MoreMenu,
  SectionCard,
  Toggle,
} from "./admin/Primitives";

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
          threshold: formatSmNumber(t.threshold_amount),
          bonus: formatSmNumber(t.bonus_amount),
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
            threshold: formatSmNumber(t.threshold_amount),
            bonus: formatSmNumber(t.bonus_amount),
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
    return <p className="py-12 text-center text-sm text-[var(--ad-muted)]">{t("loading")}</p>;
  }

  if (rows.length === 0) {
    return (
      <SectionCard icon={ADMIN_ICONS.bonus} title={t("adminBonusTiers")}>
        <EmptyState icon={Gift} title={t("bonusEmpty")} hint={t("bonusHint")} />
        <div className="mt-3">
          <Button
            type="button"
            variant="primary"
            icon={Plus}
            className="w-full"
            onClick={addRow}
            disabled={!isAdmin}
          >
            {t("bonusAddTier")}
          </Button>
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard
      icon={ADMIN_ICONS.bonus}
      title={t("adminBonusTiers")}
      count={rows.length}
      action={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="primary"
            icon={Save}
            loading={saving}
            disabled={saving || !canSave()}
            onClick={save}
          >
            {t("save")}
          </Button>
          <MoreMenu
            label="Амалҳои бонус"
            items={[{ label: t("bonusAddTier"), disabled: !isAdmin, onSelect: addRow }]}
          />
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row, i) => (
          <div key={row.id ?? i} className="card min-h-[120px] space-y-3 p-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("bonusThreshold")}>
                <Input
                  className="w-full"
                  inputMode="decimal"
                  value={row.threshold}
                  onChange={(e) => handleInput(e, i, "threshold")}
                  placeholder={t("bonusThreshold")}
                />
              </Field>
              <Field label={t("bonusAmount")}>
                <Input
                  className="w-full"
                  inputMode="decimal"
                  value={row.bonus}
                  onChange={(e) => handleInput(e, i, "bonus")}
                  placeholder={t("bonusAmount")}
                />
              </Field>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex min-w-0 items-center gap-2">
                <Toggle
                  checked={row.active}
                  onChange={() => toggleActive(i)}
                  label={row.active ? "Фаъол" : "Хомӯш"}
                />
                <span
                  className="text-sm font-semibold"
                  style={{ color: row.active ? "var(--ad-success)" : "var(--ad-muted)" }}
                >
                  {row.active ? "Фаъол" : "Хомӯш"}
                </span>
              </span>
              <DangerButton
                type="button"
                onClick={() => del(i)}
                title={t("delete")}
                aria-label={t("delete")}
                className="shrink-0"
              >
                {t("delete")}
              </DangerButton>
            </div>
          </div>
        ))}
      </div>

      <div className="admin-simple-secondary-action mt-4">
        <Button
          type="button"
          variant="primary"
          icon={Plus}
          className="w-full"
          onClick={addRow}
          disabled={!isAdmin}
        >
          {t("bonusAddTier")}
        </Button>
      </div>
    </SectionCard>
  );
}
