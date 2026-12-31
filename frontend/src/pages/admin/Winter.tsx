import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ApiError, api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import type {
  SnowIntensity,
  SnowSize,
  SnowSpeed,
  WinterTheme,
  WinterThemeAdmin,
  WinterThemeInput,
} from "../../types";
import {
  dispatchWinterChanged,
  dispatchWinterPreview,
} from "../../components/winter/themeClasses";

/**
 * Зимняя тема — панели идораи мавзӯи зимистон (дефект 3: аз нав тарҳрезӣ).
 *
 * • Ҳамаи тағйирот ДАР СЕРВЕР (`/api/admin/winter-settings`) нигоҳ дошта
 *   мешавад → ба мизоқон БЕ reload мерасад (`/api/public/theme`).
 * • Санҷиши иҷозат ДАР СЕРВЕР аст (require_admin); ин ҷо танҳо нишон
 *   дода мешавад — агар сервер 403 баргардонад, хатогӣ нишон дода мешавад.
 * • Пешниҳоди зинда: ҳар як ивазкунӣ ҳамон лаҳза ба саҳифа фиристода
 *   мешавад (`winter-theme-preview`) — БЕ «Сабт». Ҳангоми баромадан
 *   ҳолати ВОҚЕИИ сервер барқарор мешавад.
 * • Ҳифзи тағйироти носабтшуда: `sessionStorage` + `beforeunload`.
 *
 * Забон: сарлавҳаҳо ва номҳои танзимот аз рӯи талаби соҳиб (русӣ);
 * ҳамаи тавсияҳо (hint) ба забони тоҷикӣ.
 *
 * Дар ин файл ЭМОJI дар матни намоёнда истифода намешавад (check:no-emoji).
 */

const DRAFT_KEY = "admin:winter-draft:v2";

/** Пешфарзи сервер (ҳамон чизе ки `database.py` мегузорад) */
const DEFAULT: WinterTheme = {
  enabled: false,
  configured: false,
  snowIntensity: "medium",
  snowSize: "medium",
  snowSpeed: "medium",
  snowCaps: true,
  tileCaps: true,
  buttonCaps: true,
  frostPanels: true,
  icicles: true,
  drifts: true,
  icyStyle: true,
  mobileSnow: true,
  scheduleEnabled: false,
  autoStart: null,
  autoEnd: null,
};

/** Танҳо майдонҳои танзимот (updatedAt / updatedBy намехостаем → dirty дуруст) */
function toBase(t: WinterThemeAdmin): WinterTheme {
  return {
    enabled: t.enabled,
    configured: t.configured,
    snowIntensity: t.snowIntensity,
    snowSize: t.snowSize,
    snowSpeed: t.snowSpeed,
    snowCaps: t.snowCaps,
    tileCaps: t.tileCaps,
    buttonCaps: t.buttonCaps,
    frostPanels: t.frostPanels,
    icicles: t.icicles,
    drifts: t.drifts,
    icyStyle: t.icyStyle,
    mobileSnow: t.mobileSnow,
    scheduleEnabled: t.scheduleEnabled,
    autoStart: t.autoStart,
    autoEnd: t.autoEnd,
  };
}

type Seg<T extends string> = { id: T; label: string };

const INTENSITY: Seg<SnowIntensity>[] = [
  { id: "low", label: "Мало" },
  { id: "medium", label: "Средне" },
  { id: "high", label: "Много" },
];
const SIZES: Seg<SnowSize>[] = [
  { id: "small", label: "Малые" },
  { id: "medium", label: "Средние" },
  { id: "large", label: "Большие" },
];
const SPEEDS: Seg<SnowSpeed>[] = [
  { id: "slow", label: "Медленно" },
  { id: "medium", label: "Средне" },
  { id: "fast", label: "Быстро" },
];

/* ─────────────────────────── Ҷузъҳои UI ─────────────────────────── */

function Toggle({
  id,
  label,
  hint,
  checked,
  onChange,
  disabled,
  size = "sm",
  stateLabel,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  size?: "sm" | "lg";
  /** Дар зери ном ҳолати фурӯзон/хомӯш нишон дода шавад */
  stateLabel?: string;
}) {
  const hintId = `${id}-hint`;
  const stateId = `${id}-state`;
  const lg = size === "lg";
  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900 ${
        disabled ? "opacity-60" : ""
      }`}
    >
      <span className="min-w-0">
        <span
          id={id}
          className={`block font-bold text-slate-700 dark:text-slate-200 ${
            lg ? "text-[17px] font-extrabold text-slate-900 dark:text-white" : "text-[13px]"
          }`}
        >
          {label}
        </span>
        {stateLabel ? (
          <span
            id={stateId}
            className={`mt-1.5 inline-flex rounded-full px-2.5 py-1 text-[12px] font-extrabold ${
              checked
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            {stateLabel}
          </span>
        ) : null}
        <span
          id={hintId}
          className="mt-1 block text-[11px] font-medium leading-snug text-slate-500 dark:text-slate-400"
        >
          {hint}
        </span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        aria-describedby={stateLabel ? `${hintId} ${stateId}` : hintId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-1 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a5ce6] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
          lg ? "h-9 w-[64px]" : "h-[26px] w-[46px]"
        } ${checked ? "bg-[#0a5ce6]" : "bg-slate-300 dark:bg-slate-600"}`}
      >
        <span
          className={`absolute rounded-full bg-white shadow transition-all ${
            lg
              ? "top-[5px] h-[26px] w-[26px]"
              : "top-[3px] h-5 w-5"
          } ${checked ? (lg ? "left-[33px]" : "left-[23px]") : lg ? "left-[5px]" : "left-[3px]"}`}
        />
      </button>
    </div>
  );
}

function Segmented<T extends string>({
  id,
  label,
  hint,
  value,
  options,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  hint: string;
  value: T;
  options: Seg<T>[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const hintId = `${id}-hint`;
  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900 ${
        disabled ? "opacity-60" : ""
      }`}
    >
      <span id={id} className="block text-[13px] font-bold text-slate-700 dark:text-slate-200">
        {label}
      </span>
      <span
        id={hintId}
        className="mt-1 block text-[11px] font-medium leading-snug text-slate-500 dark:text-slate-400"
      >
        {hint}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={id}
        aria-describedby={hintId}
        className="mt-2 flex gap-1.5"
      >
        {options.map((o) => {
          const active = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(o.id)}
              className={`h-[36px] flex-1 rounded-xl text-[13px] font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a5ce6] focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900 ${
                active
                  ? "bg-[#0a5ce6] text-white"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Group({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      role="group"
      aria-labelledby={id}
      className="rounded-3xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900"
    >
      <h4
        id={id}
        className="text-[13px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400"
      >
        {title}
      </h4>
      <div className="mt-2 flex flex-col gap-2">{children}</div>
    </section>
  );
}

/**
 * Пешниҳоди зинда — мини-макет бо ҲАМОН классҳои сайт.
 * Ҳангоми ивазкунӣ дар админ бе «Сабт» ҳамон лаҳза тағйир меёбад.
 */
function Preview({ draft }: { draft: WinterTheme }) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 lg:order-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[13px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Пешниҳоди зинда
        </h4>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
            draft.enabled
              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          }`}
        >
          {draft.enabled ? "Включено" : "Выключено"}
        </span>
      </div>
      <p className="admin-simple-copy mt-1 text-[11px] font-medium leading-snug text-slate-500 dark:text-slate-400">
        Тағйирот дар ҳамон лаҳза намоён аст — бе «Сабт».
      </p>

      <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-950/40">
        {/* Сарлавҳаи сайт + ларзишҳои ях */}
        <div className="w-prev-head relative mb-5 rounded-t-xl bg-[linear-gradient(135deg,#0a5ce6,#2f7bff)] px-3 py-2">
          <span className="text-[11px] font-extrabold text-white">donatshop</span>
        </div>

        {/* Плиткаҳои бозӣ бо шохаи барф */}
        <div className="grid grid-cols-3 gap-2 px-1">
          {[1, 2, 3].map((v) => (
            <div key={v} className="w-tile relative mx-auto w-full max-w-[76px]">
              <span aria-hidden="true" data-snow="tile" data-variant={v} className="w-tile-cap" />
              <div className="w-full aspect-square rounded-[22%] bg-gradient-to-br from-sky-300 to-blue-600" />
              <div className="mt-1 text-center text-[9px] font-bold leading-tight text-slate-700 dark:text-slate-200">
                Бозӣ
              </div>
            </div>
          ))}
        </div>

        {/* Корти маҳсулот бо шохаи барф */}
        <div className="mt-3 px-1">
          <div className="pk-panel">
            <div className="pk-card" aria-hidden="true" data-snow="card">
              <div className="pk-icon">
                <div className="h-full w-full rounded-lg bg-gradient-to-br from-indigo-300 to-blue-600" />
              </div>
              <div className="pk-text">
                <div className="pk-name">Баста</div>
                <div className="pk-sub">12 000 алмос</div>
              </div>
              <div className="pk-price">
                <span className="pk-price-num">100</span>
                <span className="pk-cur">сомонӣ</span>
              </div>
            </div>
          </div>
        </div>

        {/* Тугма бо ледяной дурахш */}
        <div className="mt-3 px-1">
          <div
            aria-hidden="true"
            className="btn-primary flex h-10 w-full items-center justify-center rounded-xl text-[13px] font-semibold text-white"
          >
            Тугма
          </div>
        </div>

        {/* Чип бо шохаи барф (таъсири «Шапки на кнопках») */}
        <div className="mt-3 flex gap-2 px-1">
          <span
            aria-hidden="true"
            data-snow="chip"
            className="inline-flex items-center rounded-full border-2 border-slate-200 bg-white px-3 py-1.5 text-[11px] font-extrabold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            Чип
          </span>
          <span
            aria-hidden="true"
            data-snow="chip"
            data-variant="2"
            className="inline-flex items-center rounded-full border-2 border-brand-600 bg-brand-600 px-3 py-1.5 text-[11px] font-extrabold text-white"
          >
            Чип-2
          </span>
        </div>

        {/* Панел бо иней (таъсири «Лёд и иней на панелях») */}
        <div className="mt-3 px-1">
          <div
            aria-hidden="true"
            data-snow="panel"
            className="card rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">Панел</div>
            <div className="mt-1 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
              Сосульки + инейи канор
            </div>
          </div>
        </div>

        {/* Зарраҳои барф — андоза ва суръат */}
        <div aria-hidden="true" className="mt-3 flex items-end gap-2.5 px-2 pb-1">
          <span className="w-prev-flake" />
          <span className="w-prev-flake" style={{ animationDelay: "0.6s" }} />
          <span className="w-prev-flake" style={{ animationDelay: "1.2s" }} />
        </div>

        {/* Сугроб дар поён */}
        <div aria-hidden="true" className="w-prev-drift relative mt-1 h-8" />
      </div>
    </div>
  );
}

/* ───────────────────── Сабаби воқеии хатогӣ ───────────────────── */

/**
 * Ҳолати хатогӣ барои нишондани админ.
 *
 * Пеш ҲАР як нокомӣ → матни ягонаи гумнома
 * «Хатогӣ — сервер ҷавоб надод (санҷиши иҷозат дар сервер)»,
 * хатто агар сабаб токени кӯҳна (401) бошад. Ин соҳибро ба хато
 * мебурд: сервер солим буд, вале UI гуфта истода буд «сервер
 * ҷавоб надод». Акнун ҳолат (HTTP) + тафсилоти сервер нишон
 * дода мешавад, барои 401-роҳи аз нав воридшавӣ пешниҳод мешавад.
 */
function errState(e: unknown): { status: number; text: string } {
  const status = e instanceof ApiError ? e.status : 0;
  const detail = e instanceof Error ? e.message : String(e);
  if (status === 401) {
    return {
      status,
      text: "Сессия кӯҳна шуд ё токен бекор шуд — аз нав ворид шавед.",
    };
  }
  if (status === 403) {
    return { status, text: "Иҷозат нест: ин ҳисоб админ нест." };
  }
  if (status === 404) {
    return {
      status,
      text: "Эндпоинти танзими зимистон дар сервер ёфт нашуд.",
    };
  }
  if (status === 422) {
    return { status, text: `Додаҳо қабул нашуданд: ${detail}` };
  }
  if (status >= 500) {
    return {
      status,
      text: `Сервер хатогӣ дод (HTTP ${status}) — сабаб дар сервер аст.`,
    };
  }
  if (status === 0) {
    return {
      status,
      text: "Ба сервер пайваст нашод — интернет ё сурати серверро санҷед.",
    };
  }
  return { status, text: detail || `Хатогӣ (HTTP ${status})` };
}

/* ─────────────────────────── Саҳифа ─────────────────────────── */

export default function Winter() {
  const [draft, setDraft] = useState<WinterTheme>(DEFAULT);
  const [saved, setSaved] = useState<WinterThemeAdmin | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<{ status: number; text: string } | null>(null);
  const [restored, setRestored] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  /** Барои 401: клики «Аз нав ворид шавед» → LoginGate (Admin.tsx:194) */
  const { logout } = useApp();

  const dirty = saved !== null && JSON.stringify(draft) !== JSON.stringify(toBase(saved));

  /** Навиштани тағйирот + пешниҳоди зинда (дар ҳамон лаҳза, бе «Сабт») */
  useEffect(() => {
    if (loading || !saved) return;
    try {
      if (JSON.stringify(draft) !== JSON.stringify(toBase(saved))) {
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      } else {
        sessionStorage.removeItem(DRAFT_KEY);
      }
    } catch {
      /* sessionStorage дастрас нест → танҳо пешниҳод */
    }
    dispatchWinterPreview(draft);
  }, [draft, loading, saved]);

  /** Ҳангоми баромад → ҳолати ВОҚЕИИ сервер (пешниҳоди носабтшуда нест) */
  useEffect(
    () => () => {
      dispatchWinterPreview(null);
    },
    [],
  );

  /** Ҳимоя аз баромади тасодуфӣ ҳангоми тағйироти носабтшуда */
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  /** Тост худкорона пинҳон мешавад */
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api.winterSettings();
      const b = toBase(d);
      let next = b;
      let had = false;
      try {
        const raw = sessionStorage.getItem(DRAFT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as WinterTheme | null;
          if (parsed && typeof parsed === "object" && JSON.stringify(parsed) !== JSON.stringify(b)) {
            next = { ...DEFAULT, ...parsed };
            had = true;
          } else {
            sessionStorage.removeItem(DRAFT_KEY);
          }
        }
      } catch {
        /* sessionStorage хароб → бе ҳифз */
      }
      setSaved(d);
      setDraft(next);
      setRestored(had);
      setErr(null);
    } catch (e) {
      // Сабаби воқеӣ (401/403/500/422/шабака) нигоҳ дошта мешавад —
      // қаблан ҳамааш партофта мешуд ва матни гумнома нишон дода мешуд.
      setErr(errState(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const set = <K extends keyof WinterTheme>(k: K, v: WinterTheme[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
  };

  const save = async () => {
    setSaving(true);
    setToast(null);
    try {
      // `configured` ДАР ИН ҶО НЕСТ — сервер худаш ҳисоб мекунад
      const payload: WinterThemeInput = {
        enabled: draft.enabled,
        snowIntensity: draft.snowIntensity,
        snowSize: draft.snowSize,
        snowSpeed: draft.snowSpeed,
        snowCaps: draft.snowCaps,
        tileCaps: draft.tileCaps,
        buttonCaps: draft.buttonCaps,
        frostPanels: draft.frostPanels,
        icicles: draft.icicles,
        drifts: draft.drifts,
        icyStyle: draft.icyStyle,
        mobileSnow: draft.mobileSnow,
        scheduleEnabled: draft.scheduleEnabled,
        autoStart: draft.autoStart,
        autoEnd: draft.autoEnd,
      };
      const d = await api.putWinterSettings(payload);
      const b = toBase(d);
      setSaved(d);
      setDraft(b);
      setRestored(false);
      try {
        sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
      dispatchWinterPreview(b);
      dispatchWinterChanged();
      setErr(null);
      setToast({ kind: "ok", text: "Сабт шуд" });
    } catch (e) {
      // Ҳам дар қуттии доимӣ ва ҳам дар тост ҳамон сабаб нишон дода
      // мешавад. Қаблан тост пас аз 3.5 сония нест мешуд ва қуттӣ
      // матни гумномаю «сервер ҷавоб надод»-ро мегузошт.
      const info = errState(e);
      setErr(info);
      setToast({ kind: "err", text: `Хато дар сабт: ${info.text}` });
    } finally {
      setSaving(false);
    }
  };

  /** Баргардондан ба пешфарз — ТАНҲО дар шакл; бояд «Сабт» пахш шавад */
  const resetToDefault = () => {
    setDraft({ ...DEFAULT, configured: draft.configured });
    setRestored(false);
    setToast({ kind: "ok", text: "Фарзҳо гузошта шуд — «Сохранить»-ро пахш кунед" });
  };

  /** Бекор кардани тағйироти носабтшуда → ҳолати сабтшуда */
  const discard = () => {
    if (!saved) return;
    const b = toBase(saved);
    setDraft(b);
    setRestored(false);
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    dispatchWinterPreview(b);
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
      {/* Тост */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed inset-x-3 bottom-24 z-[100] mx-auto max-w-sm rounded-2xl border px-4 py-3 text-center text-[13px] font-extrabold shadow-xl sm:inset-x-auto sm:left-1/2 sm:w-80 sm:-translate-x-1/2 ${
            toast.kind === "ok"
              ? "border-green-300 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-950 dark:text-green-300"
              : "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300"
          }`}
        >
          {toast.text}
        </div>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* ══════ РОСТ: танзимот ══════ */}
        <div className="flex flex-col gap-3 lg:order-1">
          {/* ── Калиди асосӣ ── */}
          <div className="rounded-3xl border-2 border-blue-200 bg-gradient-to-br from-blue-50 to-white p-4 dark:border-blue-900/70 dark:from-slate-900 dark:to-slate-900">
            <Toggle
              id="wt-master"
              label="Зимняя тема"
              hint="Хомӯш = ҲАМАИ эффектҳо, скриптҳо ва стилҳо нест мешаванд."
              stateLabel={draft.enabled ? "Включено" : "Выключено"}
              checked={draft.enabled}
              onChange={(v) => set("enabled", v)}
              disabled={saving}
              size="lg"
            />
            {err ? (
              <div
                role="alert"
                className="mt-2 rounded-2xl bg-red-50 px-3 py-2 text-[12px] font-bold text-red-700 dark:bg-red-950/40 dark:text-red-300"
              >
                <p>{err.text}</p>
                {err.status === 401 ? (
                  <button
                    type="button"
                    onClick={logout}
                    className="mt-2 rounded-xl bg-red-600 px-3 py-1.5 text-[12px] font-extrabold text-white transition hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                  >
                    Аз нав ворид шавед
                  </button>
                ) : null}
              </div>
            ) : null}
            {restored ? (
              <p className="mt-2 rounded-2xl bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                Тағйироти носабтшуда аз саҳифаи гузашта барқарор шуд.
              </p>
            ) : null}
          </div>

          {/* ── Гурӯҳи «Снег» ── */}
          <Group id="g-snow" title="Снег">
            <Segmented
              id="seg-intensity"
              label="Интенсивность"
              hint="Барф камё зиёд мешавад — дар ҳамаи саҳифаҳо."
              value={draft.snowIntensity}
              options={INTENSITY}
              onChange={(v) => set("snowIntensity", v)}
              disabled={saving}
            />
            <Segmented
              id="seg-size"
              label="Размер снежинок"
              hint="Андозаи як зарраи барф дар экран."
              value={draft.snowSize}
              options={SIZES}
              onChange={(v) => set("snowSize", v)}
              disabled={saving}
            />
            <Segmented
              id="seg-speed"
              label="Скорость падения"
              hint="Суръати афтодани барф аз боло ба поён."
              value={draft.snowSpeed}
              options={SPEEDS}
              onChange={(v) => set("snowSpeed", v)}
              disabled={saving}
            />
            <Toggle
              id="tg-mobile"
              label="Снег на телефонах"
              hint="Хомӯш = дар телефон барф намеафтиад (сарфаи батария)."
              checked={draft.mobileSnow}
              onChange={(v) => set("mobileSnow", v)}
              disabled={saving}
            />
          </Group>

          {/* ── Гурӯҳи «Оформление» ── */}
          <Group id="g-look" title="Оформление">
            <Toggle
              id="tg-tiles"
              label="Шапки на плитках игр"
              hint="Сарпӯши барф дар болои ҳар як плиткаи бозӣ."
              checked={draft.tileCaps}
              onChange={(v) => set("tileCaps", v)}
              disabled={saving}
            />
            <Toggle
              id="tg-cards"
              label="Шапки на карточках товаров"
              hint="Сарпӯши барф дар болои корти маҳсулот дар саҳифаи бозӣ."
              checked={draft.snowCaps}
              onChange={(v) => set("snowCaps", v)}
              disabled={saving}
            />
            <Toggle
              id="tg-button-caps"
              label="Шапки на кнопках"
              hint="Сарпӯши барф дар болои ҳамаи тугмаҳо, чипҳо ва табҳо (6–8px). Матн ва зонаи клик пурра кушода мемонад."
              checked={draft.buttonCaps}
              onChange={(v) => set("buttonCaps", v)}
              disabled={saving}
            />
            <Toggle
              id="tg-frost"
              label="Лёд и иней на панелях"
              hint="Сосульки зери сарлавҳаҳои калон, «замёрзшее стекло» дар панелҳои `.glass` ва инейи канори кортҳо. Ранги матн иваз намешавад."
              checked={draft.frostPanels}
              onChange={(v) => set("frostPanels", v)}
              disabled={saving}
            />
            <Toggle
              id="tg-icicles"
              label="Сосульки в шапке сайта"
              hint="Ларзишҳои ях дар поёни сарлавҳаи сайт."
              checked={draft.icicles}
              onChange={(v) => set("icicles", v)}
              disabled={saving}
            />
            <Toggle
              id="tg-icy"
              label="Ледяное свечение кнопок и рамок"
              hint="Сарҳадҳои сард ва дурахши яхӣ дар тугмаҳо ва рамзҳо."
              checked={draft.icyStyle}
              onChange={(v) => set("icyStyle", v)}
              disabled={saving}
            />
            <Toggle
              id="tg-drift"
              label="Сугроб внизу страницы"
              hint="Ягона блоки сугроб: охирин элементи потокӣ пеш аз навигатсияи поёнӣ. Дар саҳифаҳои кӯтоб ба поёни экран, дар дароз — танҳо дар охири скролл."
              checked={draft.drifts}
              onChange={(v) => set("drifts", v)}
              disabled={saving}
            />
          </Group>

          {/* ── Гурӯҳи «Расписание» ── */}
          <Group id="g-sched" title="Расписание">
            <Toggle
              id="tg-sched"
              label="Автовключение по датам"
              hint="Фурӯзон/хомӯш шудан худкор аз рӯи санаи гузошта."
              checked={draft.scheduleEnabled}
              onChange={(v) => set("scheduleEnabled", v)}
              disabled={saving}
            />
            <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900">
              <span className="block text-[13px] font-bold text-slate-700 dark:text-slate-200">
                Санаҳо
              </span>
              <span className="mt-1 block text-[11px] font-medium leading-snug text-slate-500 dark:text-slate-400">
                Холӣ = ҳамеша; санаҳо танҳо вақте кор мекунанд, ки боло фаъол аст.
              </span>
              <div className="mt-2 flex gap-2">
                <label className="flex-1 text-[12px] font-bold text-slate-600 dark:text-slate-300">
                  От
                  <input
                    type="date"
                    aria-label="Санаи оғози худкор"
                    value={draft.autoStart ?? ""}
                    disabled={saving}
                    onChange={(e) => set("autoStart", e.target.value || null)}
                    className="mt-1 h-[40px] w-full rounded-xl border border-slate-200 px-2 text-[13px] font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a5ce6] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </label>
                <label className="flex-1 text-[12px] font-bold text-slate-600 dark:text-slate-300">
                  До
                  <input
                    type="date"
                    aria-label="Санаи охири худкор"
                    value={draft.autoEnd ?? ""}
                    disabled={saving}
                    onChange={(e) => set("autoEnd", e.target.value || null)}
                    className="mt-1 h-[40px] w-full rounded-xl border border-slate-200 px-2 text-[13px] font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a5ce6] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </label>
              </div>
            </div>
          </Group>

          {/* ── Тағйироти носабтшуда ── */}
          {dirty ? (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-700 dark:bg-amber-950/40"
            >
              <p className="text-[12px] font-bold text-amber-800 dark:text-amber-200">
                Тағйироти носабтшуда мавҷуданд
              </p>
              <button
                type="button"
                onClick={discard}
                className="shrink-0 rounded-full border border-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 dark:border-amber-600 dark:text-amber-200"
              >
                Бекор кардан
              </button>
            </div>
          ) : null}

          {/* ── Тугмаҳо ── */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="h-[44px] flex-1 rounded-full bg-[linear-gradient(135deg,#0a5ce6,#2f7bff)] text-[15px] font-extrabold text-white transition active:scale-[.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a5ce6] focus-visible:ring-offset-2 disabled:opacity-60 dark:focus-visible:ring-offset-slate-900"
            >
              {saving ? "Сабт..." : "Сохранить"}
            </button>
            <button
              type="button"
              onClick={resetToDefault}
              disabled={saving}
              className="h-[44px] rounded-full border border-slate-300 px-5 text-[14px] font-extrabold text-slate-700 transition active:scale-[.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a5ce6] focus-visible:ring-offset-2 dark:border-slate-600 dark:text-slate-200 dark:focus-visible:ring-offset-slate-900"
            >
              Сбросить по умолчанию
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {saved?.updatedAt
                ? `Охирин тағйирот: ${saved.updatedAt.replace("T", " ").slice(0, 16)}`
                : "Тағйирот сабт нашудааст"}
            </p>
            <button
              type="button"
              onClick={() => void load()}
              disabled={saving}
              className="rounded-full border border-slate-200 px-3 py-1 text-[12px] font-bold text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a5ce6] disabled:opacity-60 dark:border-slate-700 dark:text-slate-300"
            >
              Аз нав хондан
            </button>
          </div>
        </div>

        {/* ══════ ЧАП (дар мобил БОЛӢ): пешниҳоди зинда ══════ */}
        <Preview draft={draft} />
      </div>
    </section>
  );
}
