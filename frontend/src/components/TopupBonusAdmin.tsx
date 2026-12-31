import { useCallback, useEffect, useState } from "react";
import {
  Gift,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Snowflake,
  Sun,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { formatSmNumber } from "../utils/money";
import { useToast } from "./ui/micro";
import BonusSettingsAdmin from "./BonusSettingsAdmin";
import type {
  TopupBonusGrant,
  TopupBonusSettings,
  TopupBonusStats,
  TopupBonusTier,
} from "../types";

interface Props {
  live?: unknown;
  refreshKey?: unknown;
}

const EMPTY_SETTINGS: TopupBonusSettings = {
  enabled: false,
  calc_mode: "highest",
  first_topup_only: false,
  daily_limit: null,
  monthly_limit: null,
  min_wager: null,
  promo_start: null,
  promo_end: null,
  reverse_on_refund: true,
  summary_days: 3,
  quick_amounts: [10, 20, 50, 100, 300, 500],
};

const numOr = (v: string): number | null => {
  const trimmed = v.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
};

/** 💰 "10, 20, 50" → [10, 20, 50] (барои маблағҳои зуд / chips) */
const listOr = (v: string): number[] => {
  const parts = v
    .split(/[\s,;]+/)
    .map((x) => Number(x))
    .filter((x) => Number.isFinite(x) && x > 0);
  return Array.from(new Set(parts)).sort((a, b) => a - b);
};

const dtOr = (v: string): string | null => (v ? v : null);

/**
 * 🛠️ ПАНЕЛИ АДМИН: «БОНУСИ ПУР КАРДАН»
 *
 * • Сатҳҳо (100→10, 300→30, 500→50) — илова / ҳузф / фаъол-хомӯш
 * • Танзимоти умумӣ: калид, режими ҳисоб, лимитҳо, мӯҳлати аксия
 * • Омор + рӯйхати охирин бонусҳо + боз гирифти дастӣ
 * • Манъ/барқарории бонус барои корбар
 *
 * Ҳамаи роутҳо дар backend ҳамеша `require_admin` доранд (на танҳо UI).
 */
export default function TopupBonusAdmin({ live, refreshKey }: Props) {
  const { t } = useApp();
  const toast = useToast();

  const [settings, setSettings] = useState<TopupBonusSettings>(EMPTY_SETTINGS);
  /** 💰 Матни маблағҳои зуд (chips) — "10, 20, 50, 100, 300, 500" */
  const [quickInput, setQuickInput] = useState(
    EMPTY_SETTINGS.quick_amounts.join(", "),
  );
  const [tiers, setTiers] = useState<TopupBonusTier[]>([]);
  const [stats, setStats] = useState<TopupBonusStats | null>(null);
  const [grants, setGrants] = useState<TopupBonusGrant[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  // Формаи сатҳи нав
  const [newMin, setNewMin] = useState("");
  const [newBonus, setNewBonus] = useState("");
  // Фриз
  const [freezeId, setFreezeId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const [s, ti, st, gr] = await Promise.all([
        api.adminTopupBonusSettings(),
        api.adminTopupBonusTiers(),
        api.adminTopupBonusStats(),
        api.adminTopupBonusGrants(30, 0),
      ]);
      setSettings(s);
      setQuickInput(
        Array.isArray(s.quick_amounts) && s.quick_amounts.length
          ? s.quick_amounts.join(", ")
          : [10, 20, 50, 100, 300, 500].join(", "),
      );
      setTiers(ti);
      setStats(st);
      setGrants(gr.items);
    } catch {
      setErr(t("tbLoadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  // 📡 Зинда: ҳар рӯйдоди нав → навсозии омор + дафтар
  useEffect(() => {
    if (!live) return;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const saveSettings = async () => {
    setSaving(true);
    try {
      const updated = await api.updateTopupBonusSettings({
        enabled: settings.enabled,
        calc_mode: settings.calc_mode,
        first_topup_only: settings.first_topup_only,
        daily_limit: settings.daily_limit,
        monthly_limit: settings.monthly_limit,
        min_wager: settings.min_wager,
        promo_start: settings.promo_start,
        promo_end: settings.promo_end,
        reverse_on_refund: settings.reverse_on_refund,
        summary_days: settings.summary_days,
        quick_amounts: listOr(quickInput),
      });
      setSettings(updated);
      setQuickInput(
        Array.isArray(updated.quick_amounts) && updated.quick_amounts.length
          ? updated.quick_amounts.join(", ")
          : [10, 20, 50, 100, 300, 500].join(", "),
      );
      toast(t("tbSaved"), "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : t("error"), "error");
    } finally {
      setSaving(false);
    }
  };

  const addTier = async () => {
    const min = numOr(newMin);
    const bonus = numOr(newBonus);
    if (min === null || bonus === null || min <= 0 || bonus <= 0) {
      toast(t("tbMinAmount") + " / " + t("tbBonusAmount"), "error");
      return;
    }
    try {
      await api.createTopupBonusTier({ min_amount: min, bonus_amount: bonus });
      setNewMin("");
      setNewBonus("");
      toast(t("bonusCreated"), "success");
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t("error"), "error");
    }
  };

  const toggleTier = async (tier: TopupBonusTier) => {
    try {
      await api.updateTopupBonusTier(tier.id, { is_active: !tier.is_active });
      setTiers((rows) =>
        rows.map((x) =>
          x.id === tier.id ? { ...x, is_active: !x.is_active } : x,
        ),
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : t("error"), "error");
    }
  };

  const removeTier = async (tier: TopupBonusTier) => {
    if (!window.confirm(t("bonusDeleteConfirm"))) return;
    try {
      await api.deleteTopupBonusTier(tier.id);
      toast(t("bonusDeleted"), "success");
      setTiers((rows) => rows.filter((x) => x.id !== tier.id));
    } catch (e) {
      toast(e instanceof Error ? e.message : t("error"), "error");
    }
  };

  const reverseGrant = async (grant: TopupBonusGrant) => {
    if (!window.confirm(t("tbReverse") + "?")) return;
    try {
      await api.adminReverseTopupBonus(grant.id);
      toast(t("tbReversed"), "success");
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t("error"), "error");
    }
  };

  const setFrozen = async (frozen: boolean) => {
    const id = Number(freezeId);
    if (!Number.isInteger(id) || id <= 0) {
      toast(t("users"), "error");
      return;
    }
    try {
      await api.freezeTopupBonus(id, frozen);
      toast(frozen ? t("tbFrozen") : t("tbUnfrozen"), "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : t("error"), "error");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t("loading")}
      </div>
    );
  }

  const field =
    "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-bold tabular-nums text-slate-900 outline-none transition focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-100";
  const label =
    "block text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500 mb-1.5";
  const card =
    "rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05)]";

  return (
    <div className="space-y-4">
      {err && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-700"
        >
          {err}
          <button
            type="button"
            onClick={() => void load()}
            className="ml-2 underline"
          >
            {t("retry")}
          </button>
        </div>
      )}

      {/* ============ ⚙️ ТАНЗИМОТ ============ */}
      <section className={card}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-slate-900">
            {t("tbSettings")}
          </h3>
          <button
            type="button"
            onClick={() => void load()}
            className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 text-slate-500 hover:text-slate-800"
            aria-label={t("retry")}
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        {/* Калиди умумӣ */}
        <label className="mb-4 flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <span className="text-sm font-bold text-slate-800">
            {t("tbEnabled")}
          </span>
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) =>
              setSettings({ ...settings, enabled: e.target.checked })
            }
            className="h-5 w-5 accent-brand-600"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="tb-calc">
              {t("tbCalcMode")}
            </label>
            <select
              id="tb-calc"
              className={field}
              value={settings.calc_mode}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  calc_mode: e.target.value as
                    | "highest"
                    | "exact",
                })
              }
            >
              <option value="highest">{t("tbCalcHighest")}</option>
              <option value="exact">{t("tbCalcExact")}</option>
            </select>
          </div>

          <div>
            <label className={label} htmlFor="tb-daily">
              {t("tbDailyLimit")}
            </label>
            <input
              id="tb-daily"
              type="number"
              min={0}
              className={field}
              value={settings.daily_limit ?? ""}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  daily_limit: numOr(e.target.value),
                })
              }
            />
          </div>

          <div>
            <label className={label} htmlFor="tb-monthly">
              {t("tbMonthlyLimit")}
            </label>
            <input
              id="tb-monthly"
              type="number"
              min={0}
              className={field}
              value={settings.monthly_limit ?? ""}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  monthly_limit: numOr(e.target.value),
                })
              }
            />
          </div>

          <div>
            <label className={label} htmlFor="tb-wager">
              {t("tbMinWager")}
            </label>
            <input
              id="tb-wager"
              type="number"
              min={0}
              className={field}
              value={settings.min_wager ?? ""}
              onChange={(e) =>
                setSettings({ ...settings, min_wager: numOr(e.target.value) })
              }
            />
          </div>

          <div>
            <label className={label} htmlFor="tb-summary-days">
              {t("tbSummaryDays")}
            </label>
            <input
              id="tb-summary-days"
              type="number"
              min={1}
              max={90}
              className={field}
              value={settings.summary_days ?? 3}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  summary_days: numOr(e.target.value) ?? 3,
                })
              }
            />
          </div>

          <div>
            <label className={label} htmlFor="tb-quick-amounts">
              {t("tbQuickAmounts")}
            </label>
            <input
              id="tb-quick-amounts"
              type="text"
              inputMode="text"
              className={field}
              value={quickInput}
              placeholder="10, 20, 50, 100, 300, 500"
              onChange={(e) => setQuickInput(e.target.value)}
            />
          </div>

          <div>
            <label className={label} htmlFor="tb-start">
              {t("tbPromoStart")}
            </label>
            <input
              id="tb-start"
              type="datetime-local"
              className={field}
              value={(settings.promo_start || "").slice(0, 16)}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  promo_start: dtOr(e.target.value),
                })
              }
            />
          </div>

          <div>
            <label className={label} htmlFor="tb-end">
              {t("tbPromoEnd")}
            </label>
            <input
              id="tb-end"
              type="datetime-local"
              className={field}
              value={(settings.promo_end || "").slice(0, 16)}
              onChange={(e) =>
                setSettings({ ...settings, promo_end: dtOr(e.target.value) })
              }
            />
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={settings.first_topup_only}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  first_topup_only: e.target.checked,
                })
              }
              className="h-5 w-5 accent-brand-600"
            />
            <span className="text-sm font-bold text-slate-800">
              {t("tbFirstTopup")}
            </span>
          </label>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={settings.reverse_on_refund}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  reverse_on_refund: e.target.checked,
                })
              }
              className="h-5 w-5 accent-brand-600"
            />
            <span className="text-sm font-bold text-slate-800">
              {t("tbReverseOnRefund")}
            </span>
          </label>
        </div>

        <button
          type="button"
          onClick={() => void saveSettings()}
          disabled={saving}
          className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 px-4 text-sm font-extrabold text-white transition hover:bg-brand-700 active:scale-[0.98] disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {t("save")}
        </button>
      </section>

      {/* ============ 📊 ОМОР ============ */}
      <section className={card}>
        <h3 className="mb-3 text-sm font-extrabold text-slate-900">
          {t("tbStats")}
        </h3>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat label={t("tbGrantsCount")} value={String(stats?.grants_count ?? 0)} />
          <Stat
            label={t("tbBonusPaid")}
            value={`${formatSmNumber(stats?.bonus_paid ?? 0)} сомонӣ`}
          />
          <Stat label={t("tbTopupsCount")} value={String(stats?.topups_count ?? 0)} />
          <Stat
            label={t("tbTopupsAmount")}
            value={`${formatSmNumber(stats?.topups_amount ?? 0)} сомонӣ`}
          />
        </div>

        {stats && stats.by_day.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {stats.by_day.map((d) => (
              <li
                key={d.day}
                className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold tabular-nums text-slate-700"
              >
                <span>{d.day}</span>
                <span className="text-slate-500">
                  {d.count} × {formatSmNumber(d.amount)} сомонӣ
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ============ 📊 САТҲҲО ============ */}
      <section className={card}>
        <h3 className="mb-3 text-sm font-extrabold text-slate-900">
          {t("tbTiers")}
        </h3>

        <div className="space-y-2">
          {tiers.length === 0 && (
            <p className="text-xs font-bold text-slate-400">
              {t("bonusEmpty")}
            </p>
          )}
          {tiers.map((tier) => (
            <div
              key={tier.id}
              className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5"
            >
              <span className="flex-1 text-sm font-extrabold tabular-nums text-slate-800">
                {formatSmNumber(tier.min_amount)} сомонӣ
                <span className="mx-1.5 text-slate-400">→</span>
                <span className="text-emerald-600">
                  +{formatSmNumber(tier.bonus_amount)} сомонӣ
                </span>
              </span>
              <label className="flex min-h-[36px] cursor-pointer items-center gap-1.5 text-xs font-bold text-slate-600">
                <input
                  type="checkbox"
                  checked={tier.is_active}
                  onChange={() => void toggleTier(tier)}
                  className="h-4 w-4 accent-emerald-600"
                />
                {t("tbActive")}
              </label>
              <button
                type="button"
                onClick={() => void removeTier(tier)}
                className="grid h-9 w-9 place-items-center rounded-xl text-rose-600 hover:bg-rose-50"
                aria-label={t("delete")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="tb-new-min">
              {t("tbMinAmount")}
            </label>
            <input
              id="tb-new-min"
              type="number"
              min={1}
              className={field}
              value={newMin}
              onChange={(e) => setNewMin(e.target.value)}
            />
          </div>
          <div>
            <label className={label} htmlFor="tb-new-bonus">
              {t("tbBonusAmount")}
            </label>
            <input
              id="tb-new-bonus"
              type="number"
              min={1}
              className={field}
              value={newBonus}
              onChange={(e) => setNewBonus(e.target.value)}
            />
          </div>
          <button
            type="button"
            onClick={() => void addTier()}
            className="col-span-2 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50 px-3 text-sm font-extrabold text-brand-700 transition hover:bg-brand-100 sm:col-span-1"
          >
            <Plus className="h-4 w-4" />
            {t("tbAddTier")}
          </button>
        </div>
      </section>

      {/* ============ 🧊 ФРИЗ ============ */}
      <section className={card}>
        <h3 className="mb-3 text-sm font-extrabold text-slate-900">
          {t("tbFreeze")}
        </h3>
        <div className="flex flex-wrap gap-2">
          <input
            type="number"
            min={1}
            className={`${field} w-36 flex-1`}
            placeholder={t("users")}
            value={freezeId}
            onChange={(e) => setFreezeId(e.target.value)}
            aria-label={t("users")}
          />
          <button
            type="button"
            onClick={() => void setFrozen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-sky-600 px-4 text-sm font-extrabold text-white transition hover:bg-sky-700"
          >
            <Snowflake className="h-4 w-4" />
            {t("tbFreeze")}
          </button>
          <button
            type="button"
            onClick={() => void setFrozen(false)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-extrabold text-white transition hover:bg-emerald-700"
          >
            <Sun className="h-4 w-4" />
            {t("tbUnfreeze")}
          </button>
        </div>
      </section>

      {/* ============ 📜 ОХИРИН БОНУСҲО ============ */}
      <section className={card}>
        <h3 className="mb-3 text-sm font-extrabold text-slate-900">
          {t("tbRecent")}
        </h3>
        {grants.length === 0 ? (
          <p className="text-xs font-bold text-slate-400">{t("tbNoGrants")}</p>
        ) : (
          <ul className="space-y-2">
            {grants.map((g) => (
              <li
                key={g.id}
                className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-extrabold text-slate-800">
                    {g.user_label ?? `#${g.user_id}`}
                  </div>
                  <div className="text-[11px] font-bold tabular-nums text-slate-500">
                    {g.created_at
                      ? new Date(g.created_at).toLocaleString("tj-TJ")
                      : "—"}{" "}
                    · {formatSmNumber(g.topup_amount)} сомонӣ → +
                    {formatSmNumber(g.bonus_amount)} сомонӣ
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    g.status === "credited"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {g.status === "credited"
                    ? t("topupBonusCredited")
                    : t("topupBonusReversed")}
                </span>
                {g.status === "credited" && (
                  <button
                    type="button"
                    onClick={() => void reverseGrant(g)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-rose-50 px-3 text-xs font-extrabold text-rose-600 transition hover:bg-rose-100"
                  >
                    <Gift className="h-3.5 w-3.5" />
                    {t("tbReverse")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 🎁 Танзимоти бонус — app_settings bonus_threshold_diram / bonus_percent */}
      <BonusSettingsAdmin />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5">
      <div className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-slate-400">
        {label}
      </div>
      <div className="mt-1 text-sm font-black tabular-nums text-slate-800">
        {value}
      </div>
    </div>
  );
}
