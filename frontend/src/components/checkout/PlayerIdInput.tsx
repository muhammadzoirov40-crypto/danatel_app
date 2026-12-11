import { useId, type ChangeEvent, type ReactNode } from "react";
import { ClipboardPaste, Check, Loader2, X } from "lucide-react";
import { onlyDigits } from "../../utils/playerName";

/**
 * <PlayerIdInput> — қуттии Player ID (талаби соҳиб 09.12.2026, rem-based).
 * ────────────────────────────────────────────────────────────────
 * · Сарлавҳаи `Player ID` ДАР ОҒОЗИ корт, бе uppercase, бе letter-spacing,
 *   вазн 600 + **нуқтаи сурхи ҳатмӣ** дар канор.
 * · ЯК САТР: [ input .... ✕ 📋 ] — иконкаҳо ДАР ОХИРИ input.
 *   Тугмаи «Санҷидан» 09.12.2026 БАРДОШТА ШУД (талаби соҳиб): ҷустуҷӯ
 *   ХУДКОРОНА аст (дебаунс 700ms) + Enter; ҳангоми дархост спиннер дар
 *   минтақаи натиҷа нишон дода мешавад.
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
  const filled = value.trim().length > 0;
  /** Рақамӣ → танҳо рақам; матнӣ (Growtopia/Hypixel/Rubolx/Telegram) → озод */
  const numeric = inputMode === "numeric";
  const canSearch = !searchDisabled && !loading && filled;

  /** Фавран тоза: ҳар ҳарфи ғайр аз рақам нест мешавад (рақамӣ). */
  const handleInput = (e: ChangeEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const raw = el.value;
    const next = numeric ? onlyDigits(raw) : raw;
    if (next !== raw) el.value = next;
    onChange(next);
  };

  return (
    <div className="ck-pid">
      <div className={`ck-pid-box${filled ? " ck-pid-box--clear" : ""}`}>
        {/* Сарлавҳа ДАР ОҒОЗИ корт + нуқтаи сурхи «ҳатмӣ» */}
        <span className="ck-pid-top">
          <span className="ck-pid-top-label">{label}</span>
          <span className="ck-pid-dot" aria-hidden="true" />
        </span>

        {/* ЯК САТР: [ input … ✕ ] [paste] [search] */}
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
              onKeyDown={(e) => {
                if (e.key === "Enter" && canSearch) onSearch();
              }}
            />
            {/* Иконкаҳо ДАР ОХИРИ input (талаби соҳиб 09.12.2026):
                танҳо ҳангоми пурра будан → ✕; ҳамеша → 📋 (часпондан) */}
            {filled && (
              <button
                type="button"
                className="ck-pid-clear"
                aria-label="Тоза кардан"
                title="Тоза кардан"
                onClick={() => onChange("")}
              >
                <X strokeWidth={2.6} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="ck-pid-paste"
              aria-label="Часпондан"
              title="Часпондан"
              onClick={onPaste}
            >
              <ClipboardPaste strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Ёрӣ: «Танҳо рақамҳо» + нишондиҳандаи «Сабт шуд» */}
      <p id={`${id}-help`} className="ck-pid-helper">
        {helperText && <span className="ck-pid-hint">{helperText}</span>}
        {saved && (
          <span className="ck-pid-saved" role="status">
            <Check strokeWidth={3.2} aria-hidden="true" />
            {savedLabel}
          </span>
        )}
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
