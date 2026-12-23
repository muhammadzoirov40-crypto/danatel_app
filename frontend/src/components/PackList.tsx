/**
 * 📦 <PackList> — рӯйхати бастаҳои бозӣ. Як компоненти УМУМИ барои
 *    ҲАМАИ саҳифаҳои бозӣ (Free Fire, PUBG, …): саҳифа танҳо
 *    маълумот ва расмҳоро мегузарад.
 * ═══════════════════════════════════════════════════════════
 * · Ҳама андоза дар rem (сарлавҳаи сайти `clamp(14px,4.3vw,17px)`);
 *   media query дар em; px танҳо барои сарҳад/соя.
 * · Grid: [расм] [ном] [нарх] → `4rem 1fr auto`, ҳамаи кортҳо
 *   ҳамон баландӣ (min-height 4.75rem), бе ҷаҳиши ҷой.
 * · Расм: `object-fit: contain` (ҳеҷ бурида намешавад), lazy,
 *   alt-и маънодор; расм накард → фолбэки сабук + иконкаи ҷойивазкунанда.
 * · Ном: `nowrap` + `tabular-nums` + фосилаҳои ғайримаҷоз (NBSP) →
 *   «2 398 алмос» ҲЕЧ ГОҲ ду сатр намешавад.
 * · Ҳолатҳо: hover/focus (сарҳади кабуд + лифт), active (0.98),
 *   интихобшуда (check + суръати кабуд), ғайрифаъол, скелети loading.
 * · Бе emoji, бе тағйири маълумот/нарх, бе истифодаи CDN-и хориҷӣ.
 */
import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import "../styles/packlist.css";

export interface PackItem {
  id: number | string;
  /** Номи намоёна (масалан «2 398 алмос») — фосилаҳо ба NBSP табдил меёбанд */
  name: string;
  /** Миқдор (ихтиёрӣ — танҳо барои додаҳои бозӣ) */
  amount?: number;
  price: number | string;
  currency?: string;
  /** Расми мавҷуди лоиҳа (`/images/…`) — CDN-и хориҷӣ нест */
  icon?: string | null;
  iconAlt?: string;
  /** Иконкаи ҷойивазкунанда, агар расм набошад ё накашад */
  iconFallback?: ReactNode;
  /** Бейҷи рости боло («Популярӣ», «-10%») */
  badge?: string | null;
  /** Бейҷи чапи боло (масалан 💎 90) — ҷойро намекашад */
  pill?: ReactNode | null;
  bonus?: string | null;
  sub?: string | null;
  /** Ғайрифаъол / тамом шуд */
  disabled?: boolean;
}

export interface PackListProps {
  items: PackItem[];
  selectedId?: number | string | null;
  onSelect?: (item: PackItem) => void;
  /** Скелети боркунӣ — ҳамон андоза, ҷаҳиши ҷой нест */
  loading?: boolean;
  /** Дар дохили корти `glass` → бо margin-и манфӣ ба сарҳад мечаспад */
  inset?: boolean;
  /** Барчасми гурӯҳ (aria-label) */
  label?: string;
  outOfStockLabel?: string;
  className?: string;
}

/** «2 398» → «2 398» бо фосилаи ғайримаҷоз (ҲЕЧ гоҳ ду сатр) */
function nbsp(s: string): string {
  return s.replace(/\s/g, "\u00A0");
}

function fmtPrice(v: number | string): string {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : v;
  if (!Number.isFinite(n)) return typeof v === "string" ? v : "0";
  return n.toLocaleString("tj-TJ");
}

export function PackList({
  items,
  selectedId,
  onSelect,
  loading = false,
  inset = false,
  label,
  outOfStockLabel = "Out of stock",
  className = "",
}: PackListProps) {
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  // 🔄 Як хатогии МУВАҚҚАТӢ (шабака/кэши кӯҳна) →2 бор кӯшиш ПЕШ аз
  //    иконкаи fallback. 09.12.2026: дар экран-и соҳиб 3 иконкаи Marvel
  //    Rivals «кабуд» шуданд (расм нодуруст бор шуд → `broken` то охири
  //    саҳифа мемонд). `retry=N` → URL нав → аз кэш намегузарад.
  const [tries, setTries] = useState<Record<string, number>>({});

  const panel = `pk-panel${inset ? " pk-panel--inset" : ""}${
    className ? ` ${className}` : ""
  }`;

  return (
    <div
      className={panel}
      role="group"
      aria-label={label}
      aria-busy={loading || undefined}
    >
      {loading ? (
        <div className="pk-list" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="pk-card pk-skel">
              <span className="pk-icon pk-skel-box" />
              <span className="pk-text">
                <span className="pk-skel-line pk-skel-name" />
                <span className="pk-skel-line pk-skel-sub" />
              </span>
              <span className="pk-price">
                <span className="pk-skel-line pk-skel-price" />
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="pk-list">
          {items.map((it) => {
            const key = String(it.id);
            const on = selectedId != null && it.id === selectedId;
            const off = !!it.disabled;
            const showImg = !!it.icon && !broken[key];
            // 🔄 Кӯшиши дубра бо URL-и нав (кэши кӯҳна/404 намегузарад)
            const n = tries[key] ?? 0;
            const rawIcon = it.icon as string;
            const src =
              n > 0
                ? `${rawIcon}${rawIcon.includes("?") ? "&" : "?"}retry=${n}`
                : rawIcon;
            return (
              <button
                key={key}
                data-product-id={it.id}
                data-snow="card"
                type="button"
                className={`pk-card${on ? " is-on" : ""}`}
                aria-pressed={on}
                aria-label={`${it.name} — ${fmtPrice(it.price)}${
                  it.currency ? ` ${it.currency}` : ""
                }`}
                disabled={off}
                onClick={() => {
                  if (!off) onSelect?.(it);
                }}
              >
                <span className="pk-icon">
                  {showImg ? (
                    <img
                      src={src}
                      alt={it.iconAlt ?? it.name}
                      width={64}
                      height={64}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      onError={() => {
                        if (n < 2) setTries((t) => ({ ...t, [key]: n + 1 }));
                        else setBroken((b) => ({ ...b, [key]: true }));
                      }}
                    />
                  ) : (
                    <span className="pk-fallback" aria-hidden="true">
                      {it.iconFallback ?? null}
                    </span>
                  )}
                </span>

                <span className="pk-text">
                  <span className="pk-name">{nbsp(it.name)}</span>
                  {it.bonus ? <span className="pk-bonus">{it.bonus}</span> : null}
                  {it.sub ? <span className="pk-sub">{it.sub}</span> : null}
                </span>

                <span className="pk-price">
                  {on && (
                    <Check
                      className="pk-check"
                      size={14}
                      strokeWidth={3}
                      aria-hidden="true"
                    />
                  )}
                  <span className="pk-price-num">{fmtPrice(it.price)}</span>
                  {it.currency ? (
                    <span className="pk-cur">{it.currency}</span>
                  ) : null}
                </span>

                {off && outOfStockLabel ? (
                  <span className="pk-badge pk-badge--oos">{outOfStockLabel}</span>
                ) : it.badge ? (
                  <span className="pk-badge">{it.badge}</span>
                ) : null}

                {it.pill ? (
                  <span
                    className={`pk-pillslot ${
                      it.badge ? "pk-pillslot--l" : "pk-pillslot--r"
                    }`}
                    aria-hidden="true"
                  >
                    {it.pill}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default PackList;
