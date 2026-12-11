import { Check, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * 💳 <PaymentMethodCard> — як сатри радио-корти усули пардохт.
 * ────────────────────────────────────────────────────────────────
 * [logo/icon 40px] [ном] ......... [арзиш рост] [radio]
 * · Бе сарлавҳаи болоӣ; ҳар як корт ТАНҲО як сатр (white-space: nowrap).
 * · Танғо: 2px primary + фони равшан + radio бо check; бе танғо: neutral.
 * · `disabled` (opacity .6) → интихоб кардан мумкин нест.
 * · Танҳо UI — логика/пардохт дастнахӯрда. Бе emoji.
 */
interface Props {
  selected: boolean;
  onSelect: () => void;
  /** Логотип/иконка — агар `image` набошад */
  icon?: LucideIcon;
  /** Логотипи воқеӣ (масалан DC Wallet) — 40×40, contain */
  image?: string;
  accent?: "primary" | "success";
  title: string;
  /** Арзиш дар рост (баланс / «Намерасад» / «Вуруд») */
  value?: ReactNode;
  valueTone?: "success" | "warn" | "muted";
  disabled?: boolean;
  ariaLabel?: string;
}

export default function PaymentMethodCard({
  selected,
  onSelect,
  icon: Icon,
  image,
  accent = "primary",
  title,
  value,
  valueTone = "success",
  disabled = false,
  ariaLabel,
}: Props) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={ariaLabel ?? title}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onSelect();
      }}
      className={`ck-method${selected ? " is-on" : ""}${disabled ? " is-off" : ""}`}
      data-accent={accent}
    >
      <span className="ck-method-ic" aria-hidden="true">
        {image ? (
          <img src={image} alt="" width={40} height={40} loading="lazy" decoding="async" />
        ) : Icon ? (
          <Icon size={20} strokeWidth={2} />
        ) : null}
      </span>
      <span className="ck-method-name">{title}</span>
      {value != null && (
        <span className={`ck-method-val is-${valueTone}`}>{value}</span>
      )}
      <span className="ck-method-radio" aria-hidden="true">
        {selected && <Check size={13} strokeWidth={3.2} />}
      </span>
    </button>
  );
}
