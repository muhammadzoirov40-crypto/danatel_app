/**
 * 🧩 КОМПОНЕНТҲОИ УМУМИИ ПАНЕЛИ ИДОРА (Admin Design System)
 * ═══════════════════════════════════════════════════════════
 * Ягона манбаъи унсурҳо — ҲАР ЭКРАН аз ҳамин истифода мебарад.
 * Токенҳо: `styles/admin-tokens.css` · Расмҳо: `admin/icons.ts`
 *
 * ✅ Танҳо UI: ҳеҷ API/state/route тағир намешавад.
 * ✅ Ҳамаи export-ҳои кӯҳна (Dashboard.tsx) нигоҳ дошта шуданд.
 * ✅ Танҳо Lucide (на emoji) · ҳамаи touch-target ≥ 44px
 * ✅ Ҳолатҳо: боркунӣ (skeleton) → хатогӣ («Аз нав») → холӣ
 */
import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import {
  AlertTriangle,
  ChevronRight,
  Inbox,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Search,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { Ic } from "../Icons";
import { statusStyle, type BadgeTone } from "./icons";

/**
 * Иконкаи 18px барои кнопка/карт (талаби соҳиб: 20px дар таб,
 * 18px дар кнопка/карт, stroke 2). `Ic` танҳо андозаҳои стандартӣ дорад.
 */
function Ic18({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <Icon size={18} strokeWidth={2} aria-hidden="true" className="shrink-0" />
  );
}

// ═══════════════════════════════════════════════════════════
// 1. TABBAR — навигатсияи боло (мобилӣ, скроллшаванда)
// ═══════════════════════════════════════════════════════════
export interface TabDef<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  /** Санҷиқаи рақам (масалан: дархостҳои интизорӣ) */
  count?: number;
}

export function TabBar<T extends string>({
  items,
  value,
  onChange,
  ariaLabel = "Навигатсия",
}: {
  items: TabDef<T>[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const [edge, setEdge] = useState({ left: false, right: true });

  // ▶ Таби фаъол ДАР МИЁН оварда мешавад (бе ҷустуҷӯи дастӣ)
  useEffect(() => {
    activeRef.current?.scrollIntoView({
      block: "nearest",
      inline: "center",
      behavior: "smooth",
    });
  }, [value]);

  // ▶ Градиентҳо: рост ҳамеша (сармояи иддор), чап танҳо вақте скролл шуд
  const measure = () => {
    const el = scrollRef.current;
    if (!el) return;
    const right = el.scrollWidth - el.clientWidth - el.scrollLeft > 8;
    setEdge({ left: el.scrollLeft > 8, right });
  };

  useEffect(() => {
    measure();
    const el = scrollRef.current;
    if (!el) return;
    el.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      el.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, []);

  return (
    <nav className="ad-tabbar" aria-label={ariaLabel}>
      <div className={`ad-tabbar__fade ad-tabbar__fade--left ${edge.left ? "is-on" : ""}`} />
      {/* 🌫️ градиенти рост ҲАМЕША (даркори скролл); чап — танҳо вақте скролл шуд */}
      <div className="ad-tabbar__fade ad-tabbar__fade--right is-on" />
      <div ref={scrollRef} className="ad-tabbar__scroll no-scrollbar" role="tablist">
        {items.map((it) => {
          const active = it.id === value;
          const Icon = it.icon;
          return (
            <button
              key={it.id}
              ref={active ? activeRef : undefined}
              role="tab"
              aria-selected={active}
              aria-pressed={active}
              onClick={() => onChange(it.id)}
              className="ad-tab"
            >
              <Ic icon={Icon} size="sm" strokeWidth={2} className="shrink-0" />
              <span>{it.label}</span>
              {typeof it.count === "number" && it.count > 0 && (
                <span className="ad-tab__count" aria-label={`${it.count}`}>
                  {it.count > 99 ? "99+" : it.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

// ═══════════════════════════════════════════════════════════
// 2. CHIPS — қатори филтр (Ҳама / Интизорӣ / Пардохт шуд …)
// ═══════════════════════════════════════════════════════════
export interface ChipDef<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
}

/** Қатори филтр — дар мобилӣ ба 2 сатр мечаппа (на тугмаҳои дароз). */
export function Chips<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
}: {
  items: ChipDef<T>[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex flex-wrap gap-2"
    >
      {items.map((c) => {
        const active = c.id === value;
        const Icon = c.icon;
        return (
          <button
            key={c.id}
            aria-pressed={active}
            onClick={() => onChange(c.id)}
            className="ad-chip"
          >
            {Icon && <Ic icon={Icon} size="sm" strokeWidth={2} />}
            {c.label}
          </button>
        );
      })}
    </div>
  );
}

/** ✅ Алиаси кӯҳна — барои мутобиқати Dashboard (давраҳо). */
export interface TabItem<T extends string> {
  id: T;
  label: string;
}
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="ad-period-tabs flex flex-wrap gap-2">
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          aria-selected={it.id === value}
          aria-pressed={it.id === value}
          onClick={() => onChange(it.id)}
          className="ad-chip"
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
// 3. STATCARD — икона дар дохили доираи ранги мулоим
// ═══════════════════════════════════════════════════════════
export type Tone = "green" | "red" | "yellow" | "blue" | "neutral" | "orange";

const ACCENT: Record<Tone, { bg: string; fg: string; wrap: string }> = {
  green: { bg: "var(--ad-success-soft)", fg: "var(--ad-success)", wrap: "ad-stat--green" },
  red: { bg: "var(--ad-danger-soft)", fg: "var(--ad-danger)", wrap: "ad-stat--red" },
  yellow: { bg: "var(--ad-warning-soft)", fg: "var(--ad-warning)", wrap: "ad-stat--orange" },
  orange: { bg: "var(--ad-warning-soft)", fg: "var(--ad-warning)", wrap: "ad-stat--orange" },
  blue: { bg: "var(--ad-primary-soft)", fg: "var(--ad-primary-strong)", wrap: "ad-stat--blue" },
  neutral: { bg: "var(--ad-canvas)", fg: "var(--ad-muted)", wrap: "" },
};

export function StatCard({
  label,
  value,
  sub,
  icon,
  tone = "neutral",
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: LucideIcon;
  tone?: Tone;
}) {
  const a = ACCENT[tone] ?? ACCENT.neutral;
  return (
    <div className={`ad-stat ${a.wrap}`}>
      {icon && (
        <span className="ad-stat__icon" style={{ background: a.bg, color: a.fg }}>
          <Ic18 icon={icon} />
        </span>
      )}
      <div className="ad-stat__value">{value}</div>
      <div className="ad-stat__label">{label}</div>
      {sub && <div className="ad-stat__sub">{sub}</div>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
// 4. INPUT / SELECT / SEARCHINPUT — 48px, фокус-ринги primary
// ═══════════════════════════════════════════════════════════
export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label?: string;
  hint?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="min-w-0">
      {label && (
        <label className="label" htmlFor={htmlFor}>
          {label}
        </label>
      )}
      {children}
      {hint && <p className="mt-1.5 text-xs text-[var(--ad-muted)]">{hint}</p>}
    </div>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  const { className = "", ...rest } = props;
  return <input {...rest} className={`input ${className}`} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const { className = "", children, ...rest } = props;
  return (
    <select {...rest} className={`input ${className}`}>
      {children}
    </select>
  );
}

/** Ҷустуҷӯ: икона ДАР дохили padding (left 42px) — ҳеҷ гоҳ матнро намепӯшонад. */
export function SearchInput({
  value,
  onChange,
  placeholder = "Ҷустуҷӯ…",
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  return (
    <div className="ad-search">
      <Search className="ad-search__icon" size={18} strokeWidth={2} aria-hidden="true" />
      <input
        type="search"
        className="input"
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
// 5. TOGGLE — ON = сабз, OFF = slate-300 (як хел дар ҳама экран)
// ═══════════════════════════════════════════════════════════
export function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="ad-toggle"
    />
  );
}

// ═══════════════════════════════════════════════════════════
// 6. STATUSBADGE — икона + матн + ранги мулоим
// ═══════════════════════════════════════════════════════════
export function StatusBadge({
  status,
  label,
  tone,
  icon,
}: {
  /** Калиди backend (pending / paid / delivered …) */
  status?: string;
  /** Матни тайёр (агар набошад, аз `status` гирифта мешавад) */
  label?: string;
  /** Илова: агар набошад, аз `status` худкор */
  tone?: BadgeTone;
  icon?: LucideIcon;
}) {
  const s = status ? statusStyle(status) : null;
  const T = tone ?? s?.tone ?? "neutral";
  const Icon = icon ?? s?.icon;
  return (
    <span className={`ad-badge ad-badge--${T}`}>
      {Icon && <Ic icon={Icon} size="xs" strokeWidth={2.25} />}
      {label ?? status ?? "—"}
    </span>
  );
}

// ═══════════════════════════════════════════════════════════
// 7. ТУГМАҲО
// ═══════════════════════════════════════════════════════════
type BtnVariant = "primary" | "secondary" | "danger" | "ghost";

const BTN_CLS: Record<BtnVariant, string> = {
  primary: "btn btn-primary",
  secondary: "btn",
  ghost: "btn btn-ghost",
  danger: "ad-btn-danger-soft",
};

export function Button({
  variant = "secondary",
  icon,
  loading = false,
  children,
  className = "",
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  icon?: LucideIcon;
  loading?: boolean;
}) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`${BTN_CLS[variant]} ${className}`}
    >
      {loading ? (
        <Loader2 size={17} strokeWidth={2.25} className="animate-spin" />
      ) : (
        icon && <Ic18 icon={icon} />
      )}
      {children}
    </button>
  );
}

/** Тугмаҳои ягонаи амали асосӣ/дуюмдараҷа барои ҳолати интерфейси сода. */
export function PrimaryButton(props: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; icon?: LucideIcon }) {
  return <Button {...props} variant="primary" />;
}

export function SecondaryButton(props: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; icon?: LucideIcon }) {
  return <Button {...props} variant="secondary" />;
}

export type MoreMenuItem = {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
};

/** Менюи «Боз» барои амалҳои камистифода; амалҳои серверӣ ҳамон callback-и пешинаро истифода мебаранд. */
export function MoreMenu({
  items,
  label = "Боз",
  className = "",
}: {
  items: MoreMenuItem[];
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`admin-simple-more ${className}`}>
      <button
        type="button"
        className="ad-btn-icon"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreHorizontal size={19} aria-hidden="true" />
      </button>
      {open && (
        <div className="admin-simple-more__menu" role="menu" aria-label={label}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className={item.danger ? "is-danger" : undefined}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Сатри ягонаи фаъол/хомӯш бо нишони дастрас. */
export function SwitchRow({
  label,
  hint,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="admin-simple-switch-row">
      <span>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <Toggle checked={checked} onChange={onChange} disabled={disabled} label={label} />
    </div>
  );
}

/** Bottom-sheet-и кӯтоҳи тасдиқ барои амалҳои хатарнок. */
export function ConfirmSheet(props: Parameters<typeof ConfirmDialog>[0]) {
  return <ConfirmDialog {...props} />;
}

/** Тугмаи хатарнок: НЕ матни сурхи оддӣ — кнопкаи мулоими сурх + икона. */
export function DangerButton({
  children = "Ҳазф кардан",
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} className={`ad-btn-danger-soft ${className}`}>
      <Ic18 icon={Trash2} />
      {children}
    </button>
  );
}

/** Тугмаи иконавӣ 44×44 (масалан: Ҳамоҳангсозӣ). */
export function IconButton({
  icon,
  label,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button {...rest} aria-label={label} title={label} className={`ad-btn-icon ${className}`}>
      <Ic icon={icon} size="md" strokeWidth={2} />
    </button>
  );
}

// ═══════════════════════════════════════════════════════════
// 8. SECTIONCARD — икона + сарлавҳа + санҷиқа + танӯр
// ═══════════════════════════════════════════════════════════
export function SectionCard({
  icon,
  title,
  count,
  action,
  children,
  flush = false,
  className = "",
}: {
  icon?: LucideIcon;
  title: ReactNode;
  /** Санҷиқаи рақам дар рост */
  count?: ReactNode;
  /** Унсури иловагӣ дар рост (масалан: тугма) */
  action?: ReactNode;
  children?: ReactNode;
  /** Бе padding дарунӣ (барои рӯйхатҳо бо ҷудокунанда) */
  flush?: boolean;
  className?: string;
}) {
  return (
    <section className={`ad-section ${className}`} data-snow="panel">
      <header className="ad-section__head">
        {icon && (
          <span className="ad-section__icon">
            <Ic18 icon={icon} />
          </span>
        )}
        <h2 className="ad-section__title">{title}</h2>
        {typeof count === "number" || typeof count === "string" ? (
          <span className="ad-pill">{count}</span>
        ) : (
          count
        )}
        {action}
      </header>
      {children != null && (
        <div className={`ad-section__body ${flush ? "ad-section__body--flush" : ""}`}>
          {children}
        </div>
      )}
    </section>
  );
}

// ═══════════════════════════════════════════════════════════
// 9. LISTROW — сатри рӯйхат бо ҷудокунанда ва нишона
// ═══════════════════════════════════════════════════════════
export function ListRow({
  leading,
  title,
  sub,
  trailing,
  chevron = false,
  onClick,
  as = "button",
}: {
  leading?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  trailing?: ReactNode;
  /** Стрелкаи рост (агар сатр кушода шавад) */
  chevron?: boolean;
  onClick?: () => void;
  as?: "button" | "div";
}) {
  const inner = (
    <>
      {leading && <span className="ad-row__lead">{leading}</span>}
      <span className="ad-row__main">
        <span className="ad-row__title">{title}</span>
        {sub != null && <span className="ad-row__sub block">{sub}</span>}
      </span>
      <span className="ad-row__trail">
        {trailing}
        {chevron && <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />}
      </span>
    </>
  );

  if (as === "div") {
    return (
      <div
        className="ad-row"
        style={{ cursor: onClick ? "pointer" : "default" }}
        onClick={onClick}
        role={onClick ? "button" : undefined}
        tabIndex={onClick ? 0 : undefined}
        onKeyDown={
          onClick
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onClick();
                }
              }
            : undefined
        }
      >
        {inner}
      </div>
    );
  }
  if (!onClick) {
    return <div className="ad-row" style={{ cursor: "default" }}>{inner}</div>;
  }
  return (
    <button type="button" className="ad-row" onClick={onClick}>
      {inner}
    </button>
  );
}

// ═══════════════════════════════════════════════════════════
// 10. ҲОЛАТҲО: боркунӣ / хатогӣ / холӣ
// ═══════════════════════════════════════════════════════════
export function Skeleton({ className = "h-24" }: { className?: string }) {
  return (
    <div
      className={`ad-skel ${className}`}
      aria-busy="true"
      aria-label="Боркунӣ"
    />
  );
}

/** Скеleton барои сети картҳо */
export function SkeletonCards({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className="h-28" />
      ))}
    </div>
  );
}

/** Скеleton барои рӯйхат (сатрҳо) */
export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="ad-section">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="ad-row" style={{ cursor: "default" }}>
          <span className="ad-row__lead ad-skel" style={{ background: "" }} />
          <span className="ad-row__main">
            <span className="ad-skel mb-2 block h-3.5 w-2/3" />
            <span className="ad-skel block h-3 w-1/3" />
          </span>
        </div>
      ))}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="card p-4" style={{ borderColor: "var(--ad-danger)" }}>
      <div
        className="flex items-start gap-2"
        style={{ color: "var(--ad-danger)" }}
      >
        <AlertTriangle size={18} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Хатогӣ</p>
          <p className="mt-1 break-words text-sm opacity-90">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button
          variant="secondary"
          icon={RefreshCw}
          onClick={onRetry}
          className="mt-3"
        >
          Аз нав
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  icon = Inbox,
  title,
  hint,
}: {
  icon?: LucideIcon;
  title: string;
  hint?: string;
}) {
  return (
    <div className="ad-empty">
      <Ic icon={icon} size="lg" strokeWidth={1.5} className="opacity-50" />
      <p className="text-sm font-semibold" style={{ color: "var(--ad-text)" }}>
        {title}
      </p>
      {hint && <p className="text-xs">{hint}</p>}
    </div>
  );
}

export function OkNote({ children }: { children: ReactNode }) {
  return (
    <div
      className="card p-3 text-sm"
      style={{
        background: "var(--ad-success-soft)",
        borderColor: "transparent",
        color: "var(--ad-success)",
      }}
    >
      {children}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
// 11. ЧАРТИ ХУРД — бе китобхонаи нав (flex + div)
// ═══════════════════════════════════════════════════════════
export interface ChartBar {
  label: string;
  value: number;
}

/** ⚠️ Тақсим ба 0 ҳеҷ гоҳ рух намедиҳад: max=0 → сатрҳои 3px. */
export function MiniBars({
  bars,
  tone = "green",
  height = 64,
}: {
  bars: ChartBar[];
  tone?: "green" | "red" | "mixed";
  height?: number;
}) {
  if (bars.length === 0) return null;
  const max = Math.max(...bars.map((b) => Math.abs(b.value)), 0);
  const barColor =
    tone === "red" ? "var(--ad-danger)" : "var(--ad-success)";

  return (
    <div>
      <div className="flex items-end gap-[3px]" style={{ height }}>
        {bars.map((b, i) => {
          const h = max > 0 ? Math.max(3, Math.round((Math.abs(b.value) / max) * height)) : 3;
          const negative = b.value < 0;
          return (
            <div
              key={`${b.label}-${i}`}
              title={`${b.label}: ${b.value}`}
              className="min-w-[3px] flex-1 rounded-t opacity-85"
              style={{ height: h, background: negative ? "var(--ad-danger)" : barColor }}
            />
          );
        })}
      </div>
      <div
        className="mt-1 flex justify-between text-[10px]"
        style={{ color: "var(--ad-muted)" }}
      >
        <span>{bars[0]?.label}</span>
        <span>{bars[bars.length - 1]?.label}</span>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
// 12. ТАСДИҚИ АМАЛИ ХАТАРНОК (бо сабт ба AuditLog дар backend)
// ═══════════════════════════════════════════════════════════
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Тасдиқ",
  cancelLabel = "Бекор",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <div className="card w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="mt-2 text-sm opacity-80">{message}</p>
        <div className="mt-4 flex gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy} className="flex-1">
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            onClick={onConfirm}
            disabled={busy}
            className="flex-1"
          >
            {busy ? "…" : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
