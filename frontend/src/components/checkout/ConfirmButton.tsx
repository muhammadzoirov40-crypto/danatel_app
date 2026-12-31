import { Check, Lock } from "lucide-react";
import DonatshopAnimation from "../DonatshopAnimation";

/**
 * 🔒 <ConfirmButton> — тугмаи асосии пардохт (rem-based, талаби соҳиб 09.12.2026).
 * ────────────────────────────────────────────────────────────────
 * · 3.25rem баландӣ, radius 1rem, gradient кабуд, Lucide Lock, вазн 700.
 * · `padding-bottom: calc(0.75rem + env(safe-area-inset-bottom))`.
 * · **Фони сафед + сояи боло, БЕ fade/gradient** → матни поён омехта намешавад.
 * · Хомӯш → хокистарии кабуд-мулоим + **ёрии кӯтоҳ дар поён**.
 * · Пас аз клик: loading → «Фармоиш қабул шуд ✓».
 * · Танҳо UI — пардохт дастнахӯрда. Бе emoji.
 */
interface Props {
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  /** Ҳолати анҷомёфта («Фармоиш қабул шуд ✓») */
  success?: boolean;
  label?: string;
  loadingLabel?: string;
  successLabel?: string;
  /** Ёрии кӯтоҳ дар поён (танҳо ҳангоми хомӯшӣ) */
  hint?: string;
  hintShow?: boolean;
}

export default function ConfirmButton({
  onClick,
  disabled = false,
  loading = false,
  success = false,
  label = "Пардохт кардан",
  loadingLabel,
  successLabel,
  hint,
  hintShow = false,
}: Props) {
  const blocked = disabled || loading;
  return (
    <div className="ck-confirm">
      <button
        type="button"
        className={`ck-confirm-btn${success ? " is-done" : ""}`}
        aria-disabled={blocked && !success}
        disabled={blocked && !success}
        onClick={() => {
          if (!blocked || success) onClick();
        }}
      >
        {loading ? (
          <>
            <DonatshopAnimation name="wave" size={30} />
            {loadingLabel ?? label}
          </>
        ) : success ? (
          <>
            <Check strokeWidth={3} aria-hidden="true" />
            {successLabel ?? label}
          </>
        ) : (
          <>
            <Lock strokeWidth={2.4} aria-hidden="true" />
            {label}
          </>
        )}
      </button>
      <p className="ck-confirm-hint" role="status">
        {hintShow && hint ? hint : ""}
      </p>
    </div>
  );
}
