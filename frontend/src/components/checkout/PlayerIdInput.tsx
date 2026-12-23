import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "framer-motion";
import { ClipboardPaste, Check, Loader2, X, History } from "lucide-react";
import { useParams } from "react-router-dom";
import { onlyDigits } from "../../utils/playerName";
import { useApp } from "../../context/AppContext";
import { usePlayerIdHistory } from "../../hooks/usePlayerIdHistory";

/**
 * <PlayerIdInput> — қуттии Player ID (талаби соҳиб 09.12.2026, rem-based).
 * ────────────────────────────────────────────────────────────────
 * · Сарлавҳаи `Player ID` ДАР ОҒОЗИ корт, бе uppercase, бе letter-spacing,
 *   вазн 600 + **нуқтаи сурхи ҳатмӣ** дар канор.
 * · ЯК САТР: [ input .... 📋 │ 🕘 ] — ҳамаи иконкаҳо ДАР ДОХИЛИ майдон.
 *   Тугмаи «Санҷидан» 09.12.2026 БАРДОШТА ШУД (талаби соҳиб): ҷустуҷӯ
 *   ХУДКОРОНА аст (дебаунс 700ms) + Enter; ҳангоми дархост спиннер дар
 *   минтақаи натиҷа нишон дода мешавад.
 * · ✕ (тоза) 16.12.2026 БАРДОШТА ШУД → ҷои онро 📋 (часпондан) гирифт.
 * · 🕘 16.12.2026 (талаби соҳиб): **таърихи Player ID** — иконка дар
 *   дохили майдон, дар тарафи рост → рӯйхати ID-ҳои қаблан
 *   истифодашуда. Ҳар бозӣ ва
 *   ҳар корбар АЛОҲИДА (`danatel_pid_hist:{user|guest}:{slug}`) →
 *   таърихи дигар корбар ҲЕЧ ГОҲ намоиш дода намешавад. Захираи
 *   худкори ID-и дуруст-форматӣ, бе дубликат, охирин дар боло,
 *   хорици ягона + пок кардани ҳама; холӣ → «Таърихча холӣ аст».
 * · `inputmode="numeric"` + `pattern="[0-9]*"` + тозаи фаврӣ (`onlyDigits`).
 * · Часпондан: clipboard → фақат рақамҳо; агар иҷозат дода нашавад ё
 *   дастгирӣ накунад → **хатогӣ намедиҳад**, танҳо input-ро интихоб мекунад.
 * · Ёрӣ: «Танҳо рақамҳо» 0.75rem хокистарӣ, `user-select: none`.
 * · Ҳолатҳо: loading (спиннер) / сабз (ном + бейҷаи минтақа) / сурх.
 * · Номи бозигар `sanitizePlayerName` мешавад; холӣ → огоҳинома.
 * · Танҳо UI — логика/API дастнахӯрда. Бе emoji.
 */
interface Props {
  /** Ҳам лейбли намоён дар корт, ҳам `aria-label`-и input */
  label?: string;
  /** Мисоли намоён дар қуттии холӣ */
  placeholder?: string;
  /** Матни ёрӣ («Танҳо рақамҳо») */
  helperText?: string;
  value: string;
  onChange: (v: string) => void;
  inputMode?: "numeric" | "text";
  onPaste: () => void;
  onSearch: () => void;
  /** Аз модар: `uidValue.length < 3` */
  searchDisabled?: boolean;
  loading?: boolean;
  /** Зона/Server ID ё ҳар гуна майдони иловагӣ */
  children?: ReactNode;
  /** Натиҷаи санҷиш — дар минтақаи aria-live */
  result?: ReactNode;
  /** Нишондиҳандаи «Сабт шуд» */
  saved?: boolean;
  savedLabel?: string;
  /** Номи охирини санҷидашуда; таърихи қаблӣ танҳо ID нигоҳ медорад. */
  playerName?: string;
}

export default function PlayerIdInput({
  label = "Player ID",
  placeholder,
  helperText,
  value,
  onChange,
  inputMode = "numeric",
  onPaste,
  onSearch,
  searchDisabled = false,
  loading = false,
  children,
  result,
  playerName,
  saved = false,
  savedLabel = "Сабт шуд",
}: Props) {
  const id = useId();
  const { t, user } = useApp();
  /** Слоти бозӣ аз масир (`/game/:slug`) — бе тағйири `OrderForm` */
  const { slug = "" } = useParams();

  const filled = value.trim().length > 0;
  /** Рақамӣ → танҳо рақам; матнӣ (Growtopia/Hypixel/Rubolx/Telegram) → озод */
  const numeric = inputMode === "numeric";
  const canSearch = !searchDisabled && !loading && filled;

  // 🕘 Таърихи ID — ҳар бозӣ + ҳар корбар алоҳида
  const hist = usePlayerIdHistory({
    userId: user?.id ?? null,
    gameSlug: slug,
    value,
    numeric,
  });
  const { open: histOpen, close: histClose } = hist;
  const reduceMotion = useReducedMotion();
  const historySheetRef = useRef<HTMLDivElement | null>(null);
  const historyDragRef = useRef({ startY: 0, current: 0, dragging: false });
  const [historyMounted, setHistoryMounted] = useState(histOpen);
  const [historyVisible, setHistoryVisible] = useState(false);

  // Кушодани рӯйхат → клик берун аз он → пӯшидан; Escape → пӯшидан
  useEffect(() => {
    if (histOpen) {
      setHistoryMounted(true);
      if (reduceMotion) {
        setHistoryVisible(true);
      } else {
        const timer = window.setTimeout(() => setHistoryVisible(true), 20);
        return () => window.clearTimeout(timer);
      }
      return;
    }
    if (historyMounted) {
      setHistoryVisible(false);
      const timer = window.setTimeout(
        () => setHistoryMounted(false),
        reduceMotion ? 0 : 260,
      );
      return () => window.clearTimeout(timer);
    }
  }, [histOpen, historyMounted, reduceMotion]);

  useEffect(() => {
    if (!histOpen || !historyMounted) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        histClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [histOpen, historyMounted, histClose]);

  const onHistoryPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    historyDragRef.current = { startY: e.clientY, current: 0, dragging: true };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (historySheetRef.current) historySheetRef.current.style.transition = "none";
  };

  const onHistoryPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = historyDragRef.current;
    if (!drag.dragging || !historySheetRef.current) return;
    const dy = Math.max(0, e.clientY - drag.startY);
    drag.current = dy;
    historySheetRef.current.style.transform = `translateY(${dy}px)`;
  };

  const onHistoryPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = historyDragRef.current;
    if (!drag.dragging || !historySheetRef.current) return;
    drag.dragging = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    historySheetRef.current.style.transition = "";
    if (drag.current > 96) histClose();
    else historySheetRef.current.style.transform = "";
  };

  /** Фавран тоза: ҳар ҳарфи ғайр аз рақам нест мешавад (рақамӣ). */
  const handleInput = (e: ChangeEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const raw = el.value;
    const next = numeric ? onlyDigits(raw) : raw;
    if (next !== raw) el.value = next;
    onChange(next);
  };

  /**
   * 🌊 Мавҷи зарбаҳангоми (ripple) ҳангоми задани 📋 / 🕘
   * (16.12.2026, дархости соҳиб): доираи синӣ аз маркази клик мепоёд,
   * ба тадриҷ шаффоф мешавад ва нест мешавад. Ягона элементи муваққатӣ,
   * ки 700ms баъд аз DOM хориҷ мешавад — DOM-и доимӣ иваз намеёбад.
   */
  const rip = (e: MouseEvent<HTMLButtonElement>) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const size = Math.round(Math.max(r.width, r.height) * 1.6);
    const s = document.createElement("span");
    s.className = "ck-rip";
    s.style.width = `${size}px`;
    s.style.height = `${size}px`;
    s.style.left = `${Math.round(e.clientX - r.left - size / 2)}px`;
    s.style.top = `${Math.round(e.clientY - r.top - size / 2)}px`;
    el.insertBefore(s, el.firstChild);
    window.setTimeout(() => s.remove(), 700);
  };

  return (
    <div className="ck-pid">
      <div className="ck-pid-box">
        {/* Сарлавҳа ДАР ОҒОЗИ корт + нуқтаи сурхи «ҳатмӣ»
            16.12.2026: иконкаи таърих АЗ САРЛАВҲА БАРДОШТА ШУД →
            ҳоло ДАР ДОХИЛИ майдон, дар тарафи рост аст. */}
        <div className="ck-pid-top">
          <span className="ck-pid-top-label">{label}</span>
          <span className="ck-pid-dot" aria-hidden="true" />
          {/* 17.12.2026 (талаби соҳиб): нишондиҳандаи «Сабт шуд» АЗ ЗЕРИ
              рӯйхати таърих ба САРЛАВҲА кӯчид → ҷои алоҳида дар болои
              майдон, ҳеҷ гоҳ бо «Таърихи ID» ҳампушӣ НАМЕШАВАД ва
              кликро низ мегирад. Намоён то 3 сония, баъд нопадид. */}
          {saved && (
            <span className="ck-pid-saved" role="status">
              <Check strokeWidth={3.2} aria-hidden="true" />
              {savedLabel}
            </span>
          )}
        </div>

        {/* ЯК САТР: [ input … 📋 │ 🕘 ] */}
        <div className="ck-pid-row">
          <div className="ck-pid-field">
            <input
              id={id}
              className="ck-pid-input"
              inputMode={inputMode}
              pattern={numeric ? "[0-9]*" : undefined}
              maxLength={numeric ? 20 : 32}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder={placeholder || " "}
              value={value}
              aria-label={label}
              aria-describedby={`${id}-help`}
              onChange={handleInput}
              /* Баромадан аз майдон → захираи фаврии ID-и дуруст */
              onBlur={() => hist.save()}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canSearch) onSearch();
              }}
            />
            {/* 16.12.2026 (талаби соҳиб) — ҲАМА чиз ДАР ДОХИЛИ майдон,
                аз рост ба чап:  [ .... 📋 │ 🕘 ]
                ✕ (тоза) БАРДОШТА ШУД → ҷои онро 📋 (часпондан) гирифт;
                таърих аз сарлавҳа ба ин ҷо кӯчид. Иконкаҳо ЯК АНДОЗА,
                байни онҳо симии тунук. */}
            <button
              type="button"
              className="ck-pid-paste"
              aria-label="Часпондан"
              title="Часпондан"
              onClick={(e) => {
                rip(e);
                onPaste();
              }}
            >
              <ClipboardPaste strokeWidth={2} aria-hidden="true" />
            </button>

            <span className="ck-pid-sep" aria-hidden="true" />

            <div className="ck-pid-hist">
              <button
                type="button"
                className="ck-pid-hist-btn"
                aria-label={t("pidHistoryTitle")}
                title={t("pidHistoryTitle")}
                aria-expanded={histOpen}
                aria-haspopup="true"
                aria-controls={histOpen ? `${id}-hist` : undefined}
                onClick={(e) => {
                  rip(e);
                  hist.toggle();
                }}
              >
                <History strokeWidth={2} aria-hidden="true" />
              </button>

            </div>
          </div>
        </div>
      </div>

      {/* Ёрӣ: «Танҳо рақамҳо» — ТАНҲО дар ин ҷо («Сабт шуд» ба сарлавҳа
          кӯчид, то бо рӯйхати таърих ҳампушӣ нашавад) */}
      <p id={`${id}-help`} className="ck-pid-helper">
        {helperText && <span className="ck-pid-hint">{helperText}</span>}
      </p>

      {children}

      <div aria-live="polite" className="ck-pid-result">
        {/* Спиннер-и санҷиш — ТАНҲО ҳангоми дархост (тугмаи «Санҷидан}
            09.12.2026 бардошта шуд → ҷустуҷӯ ХУДКОРОНА аст) */}
        {loading && (
          <span className="ck-res ck-res-loading" role="status">
            <Loader2
              strokeWidth={2.4}
              className="ck-res-spin animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          </span>
        )}
        {result}
      </div>

      {historyMounted && createPortal(
        <div
          className={`fixed inset-0 z-[100] ${histOpen || historyVisible ? "pointer-events-auto" : "pointer-events-none"}`}
          data-snow="panel"
        >
          <div
            className={`absolute inset-0 bg-slate-950/55 backdrop-blur-[2px] transition-opacity duration-200 ${
              historyVisible ? "opacity-100" : "opacity-0"
            }`}
            onClick={histClose}
            aria-hidden="true"
          />
          <div
            ref={historySheetRef}
            id={`${id}-hist`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-hist-title`}
            className={`absolute inset-x-0 bottom-0 flex max-h-[70vh] flex-col rounded-t-[28px]
              border-t border-white/60 bg-[rgba(255,255,255,0.92)] px-5 pt-3
              pb-[calc(16px+env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(0,0,0,0.22)]
              backdrop-blur-[28px] dark:border-white/10 dark:bg-[rgba(28,28,30,0.94)] ${
                reduceMotion ? "" : "transition-transform duration-[250ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
              } ${historyVisible ? "translate-y-0" : "translate-y-full"}`}
          >
            <div
              className="mx-auto mb-4 h-1.5 w-10 shrink-0 cursor-grab touch-none rounded-full bg-slate-300 dark:bg-slate-600"
              onPointerDown={onHistoryPointerDown}
              onPointerMove={onHistoryPointerMove}
              onPointerUp={onHistoryPointerEnd}
              onPointerCancel={onHistoryPointerEnd}
              aria-hidden="true"
            />

            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-brand-50 text-brand-600 dark:bg-brand-950/50 dark:text-brand-300">
                  <History className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                </span>
                <h2 id={`${id}-hist-title`} className="truncate text-[20px] font-bold leading-tight text-slate-900 dark:text-white">
                  {t("pidHistoryTitle")}
                </h2>
              </div>
              <button
                type="button"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:bg-slate-800 dark:text-slate-300"
                onClick={histClose}
                aria-label={t("close")}
                title={t("close")}
              >
                <X className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {hist.items.length === 0 ? (
                <p className="py-10 text-center text-[14px] text-slate-500 dark:text-slate-400">
                  {t("pidHistoryEmpty")}
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {hist.items.map((item) => (
                    <li key={item} className="flex min-h-[52px] items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/80 px-3 dark:border-white/10 dark:bg-white/5">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 flex-col items-start justify-center gap-0.5 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                        onClick={() => {
                          hist.pick(item);
                          onChange(item);
                        }}
                      >
                        <span className="ck-pid-hist-id max-w-full">{item}</span>
                        <span className="max-w-full truncate text-xs text-slate-500 dark:text-slate-400">
                          {item === value.trim() && playerName ? playerName : t("playerNameHidden")}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-rose-500 transition hover:bg-rose-50 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:hover:bg-rose-950/30"
                        aria-label={`${t("pidHistoryRemove")}: ${item}`}
                        title={t("pidHistoryRemove")}
                        onClick={() => {
                          if (window.confirm(`${t("pidHistoryRemove")}: ${item}?`)) hist.remove(item);
                        }}
                      >
                        <X className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button
              type="button"
              className="mt-4 min-h-[48px] w-full rounded-2xl border border-rose-200 bg-rose-50 px-4 text-sm font-bold text-rose-600 transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
              onClick={hist.clear}
              disabled={hist.items.length === 0}
            >
              {t("pidHistoryClear")}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
