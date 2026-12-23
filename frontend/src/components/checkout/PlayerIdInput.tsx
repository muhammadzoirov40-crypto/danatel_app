import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { useReducedMotion } from "framer-motion";
import * as m from "framer-motion/m";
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
  const histRef = useRef<HTMLDivElement | null>(null);
  const hist = usePlayerIdHistory({
    userId: user?.id ?? null,
    gameSlug: slug,
    value,
    numeric,
  });
  const { open: histOpen, close: histClose } = hist;
  const reduceMotion = useReducedMotion();
  const [swipedId, setSwipedId] = useState<string | null>(null);

  // Кушодани рӯйхат → клик берун аз он → пӯшидан; Escape → пӯшидан
  useEffect(() => {
    if (!histOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const box = histRef.current;
      if (box && e.target instanceof Node && !box.contains(e.target)) histClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") histClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [histOpen, histClose]);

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

            <div className="ck-pid-hist" ref={histRef}>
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

              {histOpen && (
                <div
                  id={`${id}-hist`}
                  className="ck-pid-hist-pop"
                  role="group"
                  aria-label={t("pidHistoryTitle")}
                >
                  <div className="ck-pid-hist-head">
                    <span className="ck-pid-hist-title">{t("pidHistoryTitle")}</span>
                    {hist.items.length > 0 && (
                      <button
                        type="button"
                        className="ck-pid-hist-clear"
                        onClick={hist.clear}
                      >
                        {t("pidHistoryClear")}
                      </button>
                    )}
                  </div>

                  {hist.items.length === 0 ? (
                    <p className="ck-pid-hist-empty">{t("pidHistoryEmpty")}</p>
                  ) : (
                      <ul className="ck-pid-hist-list">
                        {hist.items.map((item) => {
                          const revealed = swipedId === item;
                          return (
                            <li key={item} className="ck-pid-hist-row relative overflow-hidden">
                              <div className="absolute inset-y-0 right-0 flex w-20 items-center justify-center bg-rose-500">
                                <button
                                  type="button"
                                  className="inline-flex h-full w-full items-center justify-center text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                                  aria-label={`${t("pidHistoryRemove")}: ${item}`}
                                  title={t("pidHistoryRemove")}
                                  onClick={() => {
                                    if (window.confirm(`${t("pidHistoryRemove")}: ${item}?`)) {
                                      hist.remove(item);
                                      setSwipedId(null);
                                    }
                                  }}
                                >
                                  <X strokeWidth={2.6} aria-hidden="true" />
                                </button>
                              </div>
                              <m.div
                                className="relative z-10 flex w-full items-center bg-inherit"
                                drag="x"
                                dragConstraints={{ left: -80, right: 0 }}
                                dragElastic={{ left: 0.12, right: 0.04 }}
                                animate={{ x: revealed ? -80 : 0 }}
                                transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 38, mass: 0.7 }}
                                onDragEnd={(_, info) => {
                                  if (info.offset.x < -42 || info.velocity.x < -500) setSwipedId(item);
                                  else if (info.offset.x > 24 || info.velocity.x > 300) setSwipedId(null);
                                }}
                              >
                                <button
                                  type="button"
                                  className="ck-pid-hist-item flex-1"
                                  onClick={() => {
                                    if (revealed) {
                                      setSwipedId(null);
                                      return;
                                    }
                                    hist.pick(item);
                                    onChange(item);
                                  }}
                                >
                                  <span className="ck-pid-hist-id">{item}</span>
                                </button>
                              </m.div>
                            </li>
                          );
                        })}
                      </ul>
                  )}
                </div>
              )}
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
    </div>
  );
}
