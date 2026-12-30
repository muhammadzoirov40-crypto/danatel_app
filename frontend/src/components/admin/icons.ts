/**
 * 🎯 РАСМҲО ВАЗЪИЯТҲО — ягона манбаъ барои Панели идора
 * ═══════════════════════════════════════════════════════════
 * ✅ ТАНҲО Lucide (на emoji). Ҳама 20px дар табҳо, 18px дар
 *    кнопка/карт, stroke=2.
 * ➕ Осон васеъ кардан: як сатр илова кунед.
 *
 * Ранг ТАНҲО бо матн + икона нишон дода мешавад (дастрасӣ) —
 * ҳеҷ ҷой танҳо ба ранг такя намекунад.
 */
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  Droplet,
  Flame,
  Gamepad2,
  Gift,
  Globe,
  Inbox,
  LayoutDashboard,
  Package,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Star,
  Tag,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
  XCircle,
  Zap,
  type LucideIcon,
} from "lucide-react";

/* ─────────────────────────────────────────────────────────
   1) РАСМИ БАХШҲО (TabBar + SectionCard)
   ───────────────────────────────────────────────────────── */
export const ADMIN_ICONS = {
  /** Омор */
  dashboard: LayoutDashboard,
  /** Фармоишҳо */
  orders: ShoppingBag,
  /** Нархҳо */
  prices: Tag,
  /** Бозиҳо */
  games: Gamepad2,
  /** Минтақаҳо */
  regions: Globe,
  /** Корбарон */
  users: Users,
  /** Тақризҳо */
  reviews: Star,
  /** Дархостҳо */
  requests: Inbox,
  /** Пеналти */
  penalty: Trophy,
  /** Амният */
  security: ShieldCheck,
  /** Бонусҳо */
  bonus: Gift,
  /** Танзимот */
  settings: Settings,
  /** FireLoot */
  fireloot: Flame,
  /** ALU */
  alu: Zap,
  /** Leak Studio */
  leakstudio: Droplet,
  /** Toplane B2B */
  toplane: Store,
  /** Баланс */
  balance: Wallet,
  /** Ҳамоҳангсозӣ */
  sync: RefreshCw,
  /** Чек */
  receipt: Receipt,
  /** Ҳазф */
  delete: Trash2,
  /** Рад */
  reject: XCircle,
  /** Қабул */
  accept: CheckCircle2,
  /** Интизорӣ */
  pending: Clock,
  /** Ҷустуҷӯ */
  search: Search,
  /** Фоида */
  profit: TrendingUp,
  /** Боркунӣ / тасдиқшуда */
  verified: BadgeCheck,
  /** Маҳсулот / баста */
  package: Package,
  /** Вақт */
  timer: Timer,
  /** Баргардонидан */
  revert: RotateCcw,
} as const satisfies Record<string, LucideIcon>;

export type AdminIconKey = keyof typeof ADMIN_ICONS;

/** Гирифтани расм — агар калид ёфт нашавад, бехатар бармегардад */
export function adminIcon(key: AdminIconKey | string): LucideIcon {
  return (ADMIN_ICONS as Record<string, LucideIcon>)[key] ?? Inbox;
}

/* ─────────────────────────────────────────────────────────
   2) ВАЗЪИЯТҲО — ранг + икона + нишондиҳандаи матнӣ
   ───────────────────────────────────────────────────────── */
export type BadgeTone =
  | "warning" /* интизорӣ */
  | "info" /* пардохт / қабул */
  | "success" /* расид / иҷро шуд */
  | "danger" /* рад / бекор / ноком */
  | "indigo" /* баргардонида шуд */
  | "neutral"; /* номаълум */

export interface StatusStyle {
  tone: BadgeTone;
  icon: LucideIcon;
}

/**
 * Навъҳои вазъият → { ранг, икона }.
 * Калидҳо: OrderStatus (backend) + TopupStatus (backend).
 */
export const STATUS_STYLES: Record<string, StatusStyle> = {
  // ── Фармоиш ──
  pending: { tone: "warning", icon: Clock }, // ⏳ интизори пардохт
  checking: { tone: "warning", icon: Receipt }, // 🧾 чек расид, интизори тасдиқ
  paid: { tone: "info", icon: CheckCircle2 }, // ✅ пардохт шуд
  delivered: { tone: "success", icon: CheckCircle2 }, // 🎮 расид
  failed: { tone: "danger", icon: XCircle }, // ❌ ноком
  cancelled: { tone: "danger", icon: XCircle }, // 🚫 бекор шуд
  refunded: { tone: "indigo", icon: RotateCcw }, // 💰 баргардонида шуд

  // ── Дархости толли баланс ──
  awaiting_receipt: { tone: "warning", icon: Receipt }, // чек дар роҳ
  approved: { tone: "success", icon: CheckCircle2 }, // ✅ тасдиқ
  rejected: { tone: "danger", icon: XCircle }, // ❌ рад
  reverted: { tone: "indigo", icon: RotateCcw }, // 🔄 возвратка
  expired: { tone: "neutral", icon: Timer }, // ⌛ вақт гузашт

  // ── Амният / фаъолият ──
  login: { tone: "info", icon: ShieldCheck },
  register: { tone: "success", icon: BadgeCheck },
  block: { tone: "danger", icon: XCircle },
};

/** Омода кардани {tone, icon} барои барчасб — бо фолбибии бехатар. */
export function statusStyle(status: string | null | undefined): StatusStyle {
  if (!status) return { tone: "neutral", icon: Clock };
  return (
    STATUS_STYLES[status] ?? { tone: "neutral", icon: Clock }
  );
}

/**
 * 🎮 Расми бозӣ: танҳо иконави битарф / логотипи хурди даврашуда.
 * Emoji ҲАРГОЗ истифода намешавад (талаби соҳиб).
 */
export function gameFallbackIcon(): LucideIcon {
  return Gamepad2;
}
