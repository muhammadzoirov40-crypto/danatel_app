/**
 * 💎 <PackageCard> — Free Fire diamond package card. VISUAL ONLY.
 * ═══════════════════════════════════════════════════════════
 * ✅ No emoji. Real square icon via getDiamondIcon(amount); image error → Lucide `Gem`.
 * ✅ <img width=64 height=64 object-fit:contain border-radius:16px flex-shrink:0>,
 *    NEVER only height/width, NEVER object-fit:fill. srcset 256→1x, 512→2x.
 * ✅ lazy + async + explicit size (no layout shift) + alt = package name.
 * ✅ NO business logic / price change. `price` rendered as-is; `onClick`,`selected`,
 *    `name`,`amount`,`id` passed through. Icon bg matches card `#1C1830`; NO
 *    background removal / crop / transparency conversion on the assets.
 *
 * Dark card even on a light page (see diamond-grid.css). Inside <DiamondGrid>.
 */
import { useState } from "react";
import { Check, Gem } from "lucide-react";
import { getDiamondIcon } from "./getDiamondIcon";
import "../styles/diamond-grid.css";

export interface PackageCardProps {
  /** diamond amount → icon + title number */
  amount: number;
  /** price value (UNCHANGED — only formatted for display) */
  price: number | string;
  /** existing name (data untouched); used for alt, NOT the title number */
  name?: string;
  /** калимаи «алмос»; пешфарз тоҷикӣ «алмос» (бахш=АЛМОСҲО); label="Алмаз" имкон дорад */
  label?: string;
  /** currency suffix; default "с." */
  currency?: string;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
}

function formatPrice(v: number | string): string {
  const n = typeof v === "string" ? Number(v) : v;
  if (!Number.isFinite(n)) return typeof v === "string" ? v : "0.00";
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function PackageCard({
  amount,
  price,
  name,
  label = "алмос",
  currency = "с.",
  selected = false,
  disabled = false,
  onClick,
  className = "",
}: PackageCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const icon = getDiamondIcon(amount);
  // 📝 "2398 алмос" — рақам БЕ фосилаи ҳазор → барнамемонад; nowrap
  const titleNumber = String(Math.trunc(Number(amount) || 0)).replace(/\s/g, "");
  const title = `${titleNumber} ${label}`;
  const alt = name ?? title;

  return (
    <button
      type="button"
      className={`diamond-card ${selected ? "diamond-card--selected" : ""} ${className}`.trim()}
      aria-pressed={selected}
      aria-label={`${title} — ${formatPrice(price)} ${currency}`}
      disabled={disabled}
      onClick={onClick}
    >
      {selected && (
        <span className="diamond-card__check" aria-hidden="true">
          <Check size={13} strokeWidth={3} />
        </span>
      )}

      {/* 💎 EXACT square 64x64, contain, flex-shrink:0, radius16, lazy, no shift */}
      <span className="diamond-card__icon" aria-hidden="true">
        {!imgFailed ? (
          <img
            src={icon.src}
            srcSet={icon.srcSet}
            alt={alt}
            width={64}
            height={64}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setImgFailed(true)}
          />
        ) : (
          <Gem size={40} strokeWidth={1.75} />
        )}
      </span>

      {/* text column: title top, price below */}
      <span className="diamond-card__text">
        <span className="diamond-card__title">{title}</span>
        <span className="diamond-card__price">
          {formatPrice(price)} <span className="diamond-card__cur">{currency}</span>
        </span>
      </span>
    </button>
  );
}

/** 🧩 2-сутун (>=360px) / 1-сутун (<360px), 12px gap, equal height. */
export function DiamondGrid({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`diamond-grid ${className}`.trim()}>{children}</div>;
}

export interface DiamondPackageInput {
  id?: number | string;
  amount: number;
  price_tjs?: number | string;
  price?: number | string;
  name?: string;
  name_tj?: string;
}

/**
 * 🎮 Free Fire diamond grid — drop-in. Filters NOTHING, changes NOTHING.
 * Title = `${amount} алмос` (тоҷикӣ); passes onSelect/selectedId straight through.
 */
export function FreeFireDiamondGrid({
  packages,
  selectedId,
  onSelect,
  label,
  currency,
  className = "",
}: {
  packages: DiamondPackageInput[];
  selectedId?: number | string | null;
  onSelect?: (pkg: DiamondPackageInput) => void;
  label?: string;
  currency?: string;
  className?: string;
}) {
  return (
    <DiamondGrid className={className}>
      {packages.map((p, i) => {
        const price = p.price_tjs ?? p.price ?? 0;
        const key = p.id ?? `${p.amount}-${i}`;
        return (
          <PackageCard
            key={key}
            amount={p.amount}
            price={price}
            name={p.name ?? p.name_tj}
            label={label}
            currency={currency}
            selected={selectedId != null && p.id === selectedId}
            onClick={onSelect ? () => onSelect(p) : undefined}
          />
        );
      })}
    </DiamondGrid>
  );
}

export default PackageCard;
