import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/client";
import type { SnowIntensity, WinterTheme, WinterThemeAdmin, WinterThemeInput } from "../../types";

/**
 * ❄️ Зимняя тема — танзимоти мавзӯи зимистон (панели идора).
 *
 * • Ҳамаи тағйирот ДАР СЕРВЕР (`/api/admin/winter-settings`) нигоҳ дошта
 *   мешавад → ба мизоқон БЕ reload мерасад (`/api/public/theme`).
 * • Санҷиши иҷозат ДАР СЕРВЕР аст (require_admin) — ин ҷо танҳо нишон дода
 *   мешавад; агар сервер403 баргардонад, хатогӣ нишон дода мешавад.
 * • Пешниҳод (preview) ҳангоми ивазкунӣ ҳамон лаҳза дар саҳифа пайдо
 *   мешавад; ҳангоми баромадан ҳолати ВОҚЕИИ сервер барқарор мешавад.
 *
 * ⚠️ Дар ин файл ЭМОJI истифода намешавад (check:no-emoji).
 */

const INTENSITIES: { id: SnowIntensity; label: string }[] = [
  { id: "low", label: "Кам" },
  { id: "medium", label: "Миёна" },
  { id: "high", label: "Зиёд" },
];

/** Классҳое, ки WinterTheme / SnowCanvas истифода мебаранд */
const WINTER_CLASSES = [
  "winter",
  "winter-caps",
  "winter-icy",
  "winter-snow-low",
  "winter-snow-medium",
  "winter-snow-high",
];

function applyPreview(cfg: WinterTheme | null): void {
  const el = document.documentElement;
  el.classList.remove(...WINTER_CLASSES);
  if (!cfg || !cfg.enabled) return;
  el.classList.add("winter");
  if (cfg.snowCaps) el.classList.add("winter-caps");
  if (cfg.icyStyle) el.classList.add("winter-icy");
  el.classList.add(`winter-snow-${cfg.snowIntensity}`);
}

/** 🔄 Ба WinterTheme хабар додан, ки танзимот дигар шуд */
function notifyChanged(): void {
  window.dispatchEvent(new Event("winter-theme-changed"));
}

function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={`flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900 ${
        disabled ? "opacity-60" : ""
      }`}
    >
      <span className="min-w-0">
        <span className="block text-[13px] font-bold text-slate-700 dark:text-slate-200">
          {label}
        </span>
        {hint ? (
          <span className="mt-0.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {hint}
          </span>
        ) : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-[26px] w-[46px] shrink-0 rounded-full transition-colors ${
          checked ? "bg-[#0a5ce6]" : "bg-slate-300 dark:bg-slate-600"
        }`}
      >
        <span
          className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all ${
            checked ? "left-[23px]" : "left-[3px]"
          }`}
        />
      </button>
    </label>
  );
}

const EMPTY: WinterTheme = {
  enabled: false,
  configured: false,
  snowIntensity: "medium",
  snowCaps: true,
  icyStyle: true,
  mobileSnow: true,
  autoStart: null,
  autoEnd: null,
};

export default function Winter() {
  const [draft, setDraft] = useState<WinterTheme>(EMPTY);
  const [saved, setSaved] = useState<WinterThemeAdmin | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState(false);

  const set = <K extends keyof WinterTheme>(k: K, v: WinterTheme[K]) => {
    setDraft((d) => {
      const next = { ...d, [k]: v };
      applyPreview(next); // пешниҳод дар ҳамон лаҳза
      return next;
    });
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api.winterSettings();
      setDraft(d);
      setSaved(d);
      applyPreview(d);
      setErr(false);
    } catch {
      setErr(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      // Ҳангоми баромад → ҳолати ВОҚЕИИ сервер (пешниҳоди носабтшуда нест)
      applyPreview(null);
      notifyChanged();
    };
  }, [load]);

  const save = async () => {
    setSaving(true);
    setMsg(null);
    setErr(false);
    try {
      // ⚠️ `configured` ДАР ИН ҶО НЕСТ — сервер худаш ҳисоб мекунад
      const payload: WinterThemeInput = {
        enabled: draft.enabled,
        snowIntensity: draft.snowIntensity,
        snowCaps: draft.snowCaps,
        icyStyle: draft.icyStyle,
        mobileSnow: draft.mobileSnow,
        autoStart: draft.autoStart,
        autoEnd: draft.autoEnd,
      };
      const d = await api.putWinterSettings(payload);
      setDraft(d);
      setSaved(d);
      applyPreview(d);
      notifyChanged();
      setMsg("Сабт шуд");
    } catch (e) {
      setErr(true);
      setMsg(`Хато дар сабт: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
      window.setTimeout(() => setMsg(null), 3000);
    }
  };

  if (loading) {
    return (
      <section className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
        <p className="text-[13px] font-bold text-slate-500 dark:text-slate-400">
          Боркунии танзимот...
        </p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[16px] font-extrabold text-slate-900 dark:text-white">
            Зимняя тема
          </h3>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-full border border-slate-200 px-3 py-1 text-[12px] font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            Аз нав хондан
          </button>
        </div>

        <p className="mt-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">
          Танзимот дар сервер нигоҳ дошта мешавад ва барои ҳамаи мизоқон БЕ
          reload иваз мешавад. Ҳангоми «Хомӯш» ҳамаи эффектҳо нест мешаванд.
        </p>

        {err ? (
          <p className="mt-2 rounded-2xl bg-red-50 px-3 py-2 text-[12px] font-bold text-red-600 dark:bg-red-950/40 dark:text-red-300">
            {msg ?? "Хатогӣ — сервер ҷавоб надод (санҷиши иҷозат дар сервер)"}
          </p>
        ) : null}

        <div className="mt-3 flex flex-col gap-2">
          <Toggle
            label="Фурӯзон / Хомӯш"
            hint="Хомӯш = ҲАМАИ эффектҳо нест мешаванд: барф, шохаи барф ва ях"
            checked={draft.enabled}
            onChange={(v) => set("enabled", v)}
            disabled={saving}
          />

          <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900">
            <span className="block text-[13px] font-bold text-slate-700 dark:text-slate-200">
              Шиддати барф
            </span>
            <div
              role="radiogroup"
              aria-label="Шиддати барф"
              className="mt-2 flex gap-1.5"
            >
              {INTENSITIES.map((i) => {
                const active = draft.snowIntensity === i.id;
                return (
                  <button
                    key={i.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={saving}
                    onClick={() => set("snowIntensity", i.id)}
                    className={`h-[36px] flex-1 rounded-xl text-[13px] font-extrabold transition ${
                      active
                        ? "bg-[#0a5ce6] text-white"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {i.label}
                  </button>
                );
              })}
            </div>
          </div>

          <Toggle
            label="Шохаи барф дар кортҳо"
            hint="Сарпӯши барф дар болои корти бозӣ ва маҳсулот"
            checked={draft.snowCaps}
            onChange={(v) => set("snowCaps", v)}
            disabled={saving}
          />
          <Toggle
            label="Услуби яхдӯшта"
            hint="Сарҳадҳои сард, сояи яхӣ ва дурахши болоии корт"
            checked={draft.icyStyle}
            onChange={(v) => set("icyStyle", v)}
            disabled={saving}
          />
          <Toggle
            label="Барф дар телефон"
            hint="Ҳангоми хомӯшӣ дар телефон барф намеафтирад (сарфаи батария)"
            checked={draft.mobileSnow}
            onChange={(v) => set("mobileSnow", v)}
            disabled={saving}
          />
        </div>

        <div className="mt-3 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900">
          <span className="block text-[13px] font-bold text-slate-700 dark:text-slate-200">
            Худкор: санаҳои фурӯзон/хомӯш
          </span>
          <span className="mt-0.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Холӣ = ҳамеша (то он даме ки «Фурӯзон» аст)
          </span>
          <div className="mt-2 flex gap-2">
            <label className="flex-1 text-[12px] font-bold text-slate-600 dark:text-slate-300">
              Аз
              <input
                type="date"
                value={draft.autoStart ?? ""}
                disabled={saving}
                onChange={(e) => set("autoStart", e.target.value || null)}
                className="mt-1 h-[40px] w-full rounded-xl border border-slate-200 px-2 text-[13px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
            <label className="flex-1 text-[12px] font-bold text-slate-600 dark:text-slate-300">
              То
              <input
                type="date"
                value={draft.autoEnd ?? ""}
                disabled={saving}
                onChange={(e) => set("autoEnd", e.target.value || null)}
                className="mt-1 h-[40px] w-full rounded-xl border border-slate-200 px-2 text-[13px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="mt-3 inline-flex h-[44px] w-full items-center justify-center rounded-full bg-[linear-gradient(135deg,#0a5ce6,#2f7bff)] text-[15px] font-extrabold text-white active:scale-[.97] disabled:opacity-60"
        >
          {saving ? "Сабт..." : "Сабт кардан"}
        </button>

        <p
          aria-live="polite"
          className={`mt-2 text-center text-[12px] font-bold ${
            msg === "Сабт шуд"
              ? "text-green-600 dark:text-green-400"
              : "text-slate-500 dark:text-slate-400"
          }`}
        >
          {msg ?? ""}
        </p>

        {saved?.updatedAt ? (
          <p className="mt-1 text-center text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Охирин тағйирот: {saved.updatedAt.replace("T", " ").slice(0, 16)}
          </p>
        ) : null}
      </div>
    </section>
  );
}
