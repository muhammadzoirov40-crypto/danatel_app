import { useEffect, useMemo, useRef, useState } from "react";
import {
  Banknote,
  CalendarClock,
  Check,
  CircleCheck,
  ClipboardList,
  Coins,
  Flame,
  Gem,
  Globe,
  Heart,
  Layers,
  Loader2,
  Lock,
  Package,
  Star,
  ThumbsUp,
  Ticket,
  TriangleAlert,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Game, Product, PlayerLookupResponse } from "../types";
import { api, ApiError } from "../api/client";
import { useApp } from "../context/AppContext";
import BankPicker from "./BankPicker";
import { Ic } from "./Icons";
import { PlayerIdInput, PriceSummary, ConfirmButton } from "./checkout";
import PackList from "./PackList";
import { sanitizePlayerName, onlyDigits } from "../utils/playerName";

interface Props {
  game: Game;
  /** Интихоби маҳсулот аз сарчашма (барои sticky-сумма) */
  selected?: Product | null;
  onSelected?: (p: Product | null) => void;
  onCreated: (orderId: number, paymentUrl?: string | null) => void;
}

/**
 * 📦 Номи кӯтоҳи корти баста (талаби корбар: танҳо иконка + рақам/ном + нарх):
 *   «FF 110 Diamonds»     → 💎 110 алмос   (асъори FF — алмос, на UC!)
 *   «MLBB RU 32 + 3 Diamonds» → 💎 32 + 3 алмос  (тӯҳфаи воқеӣ аз каталог)
 *   «PUBG 60 UC»          → 🪙 60 UC       (асъори воқеӣ аз номи маҳсулот)
 *   «Blood Strike 51 Gold» → 🪙 51 Gold
 *   «FF Level Up Pass 6»  → 🎟 «Level 6»   (бастаи номдор — рақам надорад)
 * ⚠️ Асъор ҲАМЕША аз номи воқеии маҳсулот гирифта мешавад.
 *    Хатогии 26.10: «UC» ба ҳамаи бастаҳо замима шуд → Free Fire
 *    «110 UC» нишон дод, дар ҳоле ки асъори FF алмос аст.
 * Номи ПУРРА дар `title`/`aria-label` мемонад (скринридер + муштарӣ).
 */
/** 💎 Тасвири алмос — барои бастаҳои Алмос (мувоиқи тасвири корбар).
 *    Танҳо барои бастаҳои алмос; бастаҳои дигар (UC/Gold/Pass) иконкаи худро доранд. */
function DiamondArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dmt" x1="12" y1="6" x2="36" y2="12" gradientUnits="userSpaceOnUse">
          <stop stopColor="#e0f2fe" />
          <stop offset="1" stopColor="#93c5fd" />
        </linearGradient>
        <linearGradient id="dmp" x1="24" y1="17" x2="24" y2="42" gradientUnits="userSpaceOnUse">
          <stop stopColor="#60a5fa" />
          <stop offset="1" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
      {/* Кунҷи болоӣ (crown) */}
      <path d="M4 17 L12 6 H36 L44 17 Z" fill="#3b82f6" />
      <path d="M12 6 H36 L33 12 H15 Z" fill="url(#dmt)" />
      <path d="M4 17 L15 12 L15 17 Z" fill="#60a5fa" />
      <path d="M44 17 L33 12 L33 17 Z" fill="#1e40af" />
      {/* Павillon (поён — нӯги алмос) */}
      <path d="M4 17 L44 17 L24 42 Z" fill="url(#dmp)" />
      <path d="M4 17 L16 17 L24 42 Z" fill="#2563eb" />
      <path d="M44 17 L32 17 L24 42 Z" fill="#1e3a8a" />
      {/* Кунҷҳо / edges */}
      <g stroke="#eff6ff" strokeWidth="1" strokeLinejoin="round" fill="none" opacity="0.85">
        <path d="M4 17 L12 6 H36 L44 17 L24 42 Z" />
        <path d="M4 17 H44" />
        <path d="M15 17 L24 42 M33 17 L24 42 M12 6 L15 17 M36 6 L33 17" />
      </g>
      {/* Дурахши сафед */}
      <path d="M16.5 8 H23 L21 11.5 H18 Z" fill="#ffffff" opacity="0.8" />
    </svg>
  );
}

/* =====================================================================
   🎯 ТАҲЛИЛИ МАҲСУЛОТ — миқдори воқеӣ, бонус, бахш, эмодзи
   ---------------------------------------------------------------------
   Сабаби парешонӣ (таҳқиқот 04.12.2026): барои `8_ball_pool` ҲАМАИ
   маҳсулот `amount=8` доранд (хатогии import), вале миқдори воқеӣ дар
   `name` аст («💵 110 Cash», «🪙 20 000 Coins»). `packView` қаблан
   `amount`-ро бар ном бартарӣ медод → «8 Cash» / «8 Coins» (номаълум).

   Қоидаи бехатар (санҷиш дар 4,595 маҳсулот):
     • `amount>0` ва рақами аввал == `amount` → истифодаи `amount`   (109)
     • `amount>0` ва рақами аввал != `amount` → НОМ бартарӣ          (11, ҳама 8bp)
     • `amount>0` ва ҳеҷ рақам дар ном       → ном, миқдор номаълум  (2)
     • `amount==0`                            → ном (мисли пешин)     (2,442)
   ===================================================================== */

/** Эмодзиҳои аввали ном = иконкаи воқеии таъминкунанда (💵🪙🎟🎁) */
const EMOJI_RE =
  /^(\p{Extended_Pictographic}(?:‍\p{Extended_Pictographic}|️)*)/u;
function splitEmoji(name: string): { emoji: string; rest: string } {
  const m = name.match(EMOJI_RE);
  return m
    ? { emoji: m[1], rest: name.slice(m[1].length).trimStart() }
    : { emoji: "", rest: name };
}

/** Рақами аввалин дар матн: «💵 110 Cash»→110 · «20 000»→20000 · «Golden Spin»→null */
function firstNum(text: string): number | null {
  const m = text.match(/(\d[\d\s, ]*)/);
  if (!m) return null;
  const digits = m[1].replace(/\D/g, "");
  return digits ? Number(digits) : null;
}

/** Нормализатсияи ном барои дубликат: эмодзи + фосита бардошта */
function normName(name: string): string {
  return splitEmoji(name).rest.toLowerCase().replace(/\s+/g, " ").trim();
}

interface Parsed {
  /** Миқдори боэътимод (0 = номаълум → ном нишон дода мешавад) */
  realAmount: number;
  bonus: number;
  unit: string;
  emoji: string;
  /** Номи бе эмодзи — барои мантиқи «номдор» */
  rest: string;
  /** Калиди бахш барои чипҳо/иконка: cash · coins · scratchers · … */
  type: string;
}

/** Кэш: `parseProduct` дар ҳар render даҳҳо ҳазор бор даъват мешавад
 *    (тартиб + чипҳо + ренд) → як маротиба ҳисоб, баъд аз `WeakMap`.
 *    Калимаҳои объектӣ (`name`, `amount`) дар давраи як сессия намебаранд. */
const parseCache = new WeakMap<Product, Parsed>();
function parseProduct(p: Product): Parsed {
  const cached = parseCache.get(p);
  if (cached) return cached;
  const amount = Number(p.amount || 0);
  const { emoji, rest } = splitEmoji(p.name);
  const nm = firstNum(rest);

  let realAmount = 0;
  if (amount > 0) {
    if (nm === null) realAmount = 0; // «Golden Spin» — миқдор номаълум
    else if (nm !== amount) realAmount = nm; // 8bp: ном бартарӣ (110 ≠ 8)
    else realAmount = amount; // мутобиқ (109)
  }

  const bm = rest.match(/(\d[\d, ]*)\s*\+\s*(\d[\d, ]*)/);
  const bonus =
    bm && Number(bm[1].replace(/\D/g, "")) === realAmount
      ? Number(bm[2].replace(/\D/g, ""))
      : 0;

  // Асъор: ҳамаи занҷири «N + N + N» бартарӣ дода мешавад → «6480 + 1944 + 1944Delta
  // Coins» → «Delta Coins» (санҷиш: 194 маҳсулоти amount>0, танҳо 1 фарқият — ҳамин)
  const unit =
    realAmount > 0
      ? p.name
          .replace(/^\D*?\d[\d\s, ]*(?:\s*\+\s*\d[\d\s, ]*)*/, "")
          .trim()
      : "";

  const out: Parsed = { realAmount, bonus, unit, emoji, rest, type: typeKey(unit, p.name) };
  parseCache.set(p, out);
  return out;
}

/** Бахши маҳсулот барои чипҳо + иконка — аввал аз АСЪОР, вагарна аз НОМ.
 *    «UC (60 uc + 6 bonus uc)» → «uc» · «Wow Coins» → «coins» ·
 *    «Golden Shots» → «shots» (на «gold»!) · «Personal Rename Card» → «tickets» ·
 *    «600 тилло» → «coins» · «100 алмос» → «diamonds» · «100 лайк» → «likes» */
const TYPE_KEYWORDS: Array<[string, string]> = [
  ["scratchers", "scratchers"],
  ["scratch", "scratchers"],
  ["voucher", "voucher"],
  ["pass", "pass"],
  ["level", "pass"],
  ["card", "tickets"],
  ["cards", "tickets"],
  ["ticket", "tickets"],
  ["tickets", "tickets"],
  ["keys", "tickets"],
  ["vip", "tickets"],
  ["premium", "tickets"],
  ["cash", "cash"],
  ["diamonds", "diamonds"],
  ["diamond", "diamonds"],
  ["almoz", "diamonds"],
  ["olmaz", "diamonds"],
  ["алмос", "diamonds"],
  ["алмаз", "diamonds"],
  ["gems", "gems"],
  ["gem", "gems"],
  ["crystals", "gems"],
  ["crystal", "gems"],
  ["shards", "gems"],
  ["shard", "gems"],
  ["кристал", "gems"],
  ["jade", "gems"],
  ["shots", "shots"],
  ["shot", "shots"],
  ["spin", "spin"],
  ["coins", "coins"],
  ["coin", "coins"],
  ["gold", "coins"],
  ["robux", "coins"],
  ["tokens", "coins"],
  ["token", "coins"],
  ["points", "coins"],
  ["lattice", "coins"],
  ["bonds", "coins"],
  ["chips", "coins"],
  ["ingots", "coins"],
  ["tillo", "coins"],
  ["oltin", "coins"],
  ["тилло", "coins"],
  ["золото", "coins"],
  ["uc", "uc"],
  ["subscription", "days"],
  ["subscribe", "days"],
  ["season", "days"],
  ["monthly", "days"],
  ["weekly", "days"],
  ["month", "days"],
  ["week", "days"],
  ["days", "days"],
  ["daily", "days"],
  ["login", "days"],
  ["rewards", "rewards"],
  ["reward", "rewards"],
  ["offer", "rewards"],
  ["bonus", "rewards"],
  ["likes", "likes"],
  ["лайк", "likes"],
];

/** Як маротиба пешакӣ сохта мешавад (render → даҳҳо ҳазор баробар).
 *    Марз барои ҳам калимаҳои лотинӣ ва ҳам кириллӣ кор мекунад
 *    (`\b` барои кириллӣ кор НАМЕКУНАД — он танҳо \w-и ASCII дорад). */
const TYPE_PATTERNS: Array<[RegExp, string]> = TYPE_KEYWORDS.map(([kw, canon]) => [
  new RegExp(`(?:^|[^0-9A-Za-z])${kw}(?:[^0-9A-Za-z]|$)`, "i"),
  canon,
]);

const scanType = (text: string): string | null => {
  if (!text) return null;
  const s = text.replace(/\([^)]*\)/g, " ");
  for (const [re, canon] of TYPE_PATTERNS) {
    if (re.test(s)) return canon;
  }
  return null;
};

function typeKey(unit: string, name: string): string {
  const hit = scanType(unit);
  if (hit) return hit;
  if (unit) {
    const first = unit
      .replace(/\([^)]*\)/g, " ")
      .toLowerCase()
      .trim()
      .split(/\s+/)[0];
    if (first && !/^\d+$/.test(first)) return first;
  }
  const fromName = scanType(name);
  if (fromName) return fromName;
  const n = name.toLowerCase();
  if (n.includes("bundle") || n.includes("pack")) return "bundle";
  if (n.includes("gift") || n.includes("box") || n.includes("chest")) return "bundle";
  return "other";
}

/** 🏷️ Лейбли бахш БА 4 ЗАБОН (талаби соҳиб 05.12.2026: «bo 4 zabon navis»).
 *    Калимоҳои канонӣ аз `typeKey`; агар тарҷума набошад → худи калима. */
const TYPE_LABELS: Record<string, Record<string, string>> = {
  tj: {
    scratchers: "Скретчерҳо", voucher: "Ваучер", pass: "Пропуск",
    tickets: "Билетҳо", cash: "Пул", diamonds: "Алмосҳо", gems: "Гаҷҳо",
    shots: "Тирҳо", spin: "Чарх", coins: "Тангҳо", uc: "UC",
    days: "Рӯзҳо", rewards: "Ҷоизаҳо", likes: "Лайкҳо",
    bundle: "Бастаҳо", other: "Дигар",
  },
  ru: {
    scratchers: "Скретчеры", voucher: "Ваучер", pass: "Пропуск",
    tickets: "Билеты", cash: "Наличные", diamonds: "Алмазы", gems: "Кристаллы",
    shots: "Выстрелы", spin: "Вращения", coins: "Монеты", uc: "UC",
    days: "Дни", rewards: "Награды", likes: "Лайки",
    bundle: "Наборы", other: "Другое",
  },
  en: {
    scratchers: "Scratchers", voucher: "Voucher", pass: "Pass",
    tickets: "Tickets", cash: "Cash", diamonds: "Diamonds", gems: "Gems",
    shots: "Shots", spin: "Spins", coins: "Coins", uc: "UC",
    days: "Days", rewards: "Rewards", likes: "Likes",
    bundle: "Bundles", other: "Other",
  },
  uz: {
    scratchers: "Skretcherlar", voucher: "Voucher", pass: "Propusk",
    tickets: "Chiptalar", cash: "Naqd", diamonds: "Olmoslar", gems: "Gems",
    shots: "Otilar", spin: "Aylantirish", coins: "Tangalar", uc: "UC",
    days: "Kunlar", rewards: "Mukofotlar", likes: "Likellar",
    bundle: "To'plamlar", other: "Boshqa",
  },
};

function typeLabel(ty: string, lang: string): string {
  return TYPE_LABELS[lang]?.[ty] ?? ty;
}

/** Иконкаи БАХШ — танҳо вақте ки эмодзи/расми воқеӣ нест (талаби соҳиб:
 *    «иконкаи бахш»: Cash→Banknote, Coins→Coins, Scratchers→Ticket …).
 *    Калимаҳо аз `typeKey` канонӣ ҳастанд → мувофиқати дақиқ. */
function typeIcon(type: string): LucideIcon {
  const t = type.toLowerCase();
  if (t === "cash") return Banknote;
  if (t === "likes") return Heart;
  if (t === "days") return Layers;
  if (/^(uc|coins?|gold|robux|tokens?|points?|lattice|bonds?|tillo|oltin|тилло|золото)$/.test(t)) {
    return Coins;
  }
  if (/^(diamonds?|gems?|crystal|shards?|алмос|алмаз|кристал)/.test(t)) return Gem;
  if (/^(scratchers?|tickets?|voucher|pass|key|coupon|card)$/.test(t)) return Ticket;
  if (/^(shots?|spin|star|deal|rewards?|offers?|bonus)$/.test(t)) return Star;
  if (/^(bundle|packs?|chest|box|gift)$/.test(t)) return Package;
  return Package;
}

function packView(
  p: Product,
  game: Game,
  t: (key: string) => string,
): { icon: LucideIcon; text: string; sub?: string; diamond?: boolean; bonus?: number; emoji?: string; type: string } {
  const parsed = parseProduct(p);
  const amount = parsed.realAmount;
  // 🎯 Leak Studio (талаби соҳиб 20.11.2026: «лайкҳо аз Studio API»):
  //    лайк/авто-лайк → иконкаи воқеии бахш + рақам аз `amount`
  if (p.ls_kind === "likes") {
    const a = Number(p.amount || 0);
    return {
      icon: Heart,
      text: a > 0 ? `${a.toLocaleString("tj-TJ")} ${t("unitLikes")}` : p.name,
      emoji: parsed.emoji || undefined,
      type: parsed.type,
    };
  }
  if (p.ls_kind === "auto_likes") {
    const a = Number(p.amount || 0);
    return {
      icon: CalendarClock,
      text: a > 0 ? `${a.toLocaleString("tj-TJ")} ${t("unitDays")}` : p.name,
      sub: t("subAutoLikes"),
      emoji: parsed.emoji || undefined,
      type: parsed.type,
    };
  }
  // 1️⃣ Бастаи рақамдор — МИҚДОРИ ВОҚЕӢ (аз ном, агар `amount` хатогӣ бишавад)
  if (amount > 0) {
    const isDiamond = /^diamonds?$/i.test(parsed.unit);
    return {
      icon: isDiamond ? Gem : typeIcon(parsed.type),
      diamond: isDiamond || undefined,
      // Миқдори воқеӣ КАЛОН дар сатри аввал; БОНУС дар сатри алоҳида
      // (талаби соҳиб 04.12.2026: «show it big … under it the bonus»)
      text: `${amount.toLocaleString("tj-TJ")}${
        parsed.unit ? ` ${isDiamond ? t("unitDiamonds") : parsed.unit}` : ""
      }`,
      bonus: parsed.bonus || undefined,
      emoji: parsed.emoji || undefined,
      type: parsed.type,
    };
  }
  // 2️⃣ Бастаи номдор: номи бозӣ ва брендҳои ҳарфӣ (FF · PUBG · MLBB RU) канор
  //    `base` = номи БЕ эмодзи (эмодзи ҳамчун иконка → дар матн такрорӣ намешавад)
  const base = parsed.rest || p.name;
  const brand = game.slug.split("-").join(" ");
  let text = base
    .replace(new RegExp(`^${brand}\s+`, "i"), "")
    .replace(/^[A-Z]{2,8}(?:\s+[A-Z]{2,8})?\s+/, "");
  // 🎫 «Level Up Pass 6» → «Level 6» (танқо сатр ва рақам)
  text = text.replace(/^Level Up Pass\s+(\d+)/i, "Level $1");
  // 📅 «Weekly Lite Voucher» → «Weekly», «Monthly Voucher» → «Monthly»
  let sub: string | undefined;
  const voucherMatch = text.match(/^(Weekly|Monthly)(?:\s+(Lite|Basic|Pro|Plus))?/i);
  if (voucherMatch) {
    const tier = voucherMatch[2] ? voucherMatch[2].toLowerCase() : undefined;
    sub = tier ? tier : voucherMatch[1].toLowerCase() === "weekly" ? "week" : "month";
    text = text.replace(/^(Weekly|Monthly)(?:\s+(Lite|Basic|Pro|Plus))?/i, "").trim() || text;
  }
  // 📅 «1 Lite» / «2 Week» / «3 Month» — барои нишон додани давра
  const m = text.match(/^(\d+)\s+(Lite|Week|Month)/i);
  if (m) {
    const n = m[1];
    const unit = m[2].toLowerCase();
    sub = unit === "lite" ? "lite" : unit === "week" ? "week" : "month";
    // Вайрон кардани «2 Lite» → «2» (танқо рақам, давра дар sub)
    text = n;
  }
  return {
    icon: typeIcon(parsed.type),
    text: text || base || p.name,
    sub,
    emoji: parsed.emoji || undefined,
    type: parsed.type,
  };
}

/** 🗂 Калимаҳои бахшҳо — аз номи воқеии маҳсулотҳо. */
type GroupKey = "likes" | "diamonds" | "currency" | "vouchers" | "passes" | "packs";

function groupOf(p: Product): GroupKey {
  // 🎯 Leak Studio: лайкҳо/авто-лайк → бахши алоҳида (ПЕШ аз қоидаи amount>0,
  //    вагарна «220 лайк» ба бахши «асъор» мезанед)
  if (
    p.provider === "leakstudio" &&
    (p.ls_kind === "likes" || p.ls_kind === "auto_likes")
  ) {
    return "likes";
  }
  const n = p.name.toLowerCase();
  if (n.includes("лайк") || /\blikes?\b/i.test(n)) return "likes";
  // ✅ Номи махсус → бахш, БЕИЧОИ amount (соҳиб 05.12.2026: «diamond алоҳида,
  //    cash алоҳида»). acecraft ҳамааш amount=0 буд → ҳамааш TO'PLAMLAR мешуд.
  if (n.includes("diamond") || n.includes("алмос") || n.includes("алмаз") || n.includes("💎"))
    return "diamonds";
  if (n.includes("cash") || n.includes("м-каш") || n.includes("мкаш") || n.includes("💵"))
    return "currency";
  if (Number(p.amount || 0) > 0) return "currency";
  if (n.includes("voucher")) return "vouchers";
  if (n.includes("pass") || n.includes("level")) return "passes";
  return "packs";
}

/*🖼️ Расмҳои воқеии маҳсулотҳои Free Fire (талаби соҳиб 11.11.2026:
   «va dar vaycherho inro mon … inhoro … tanho suratho va almazhoro») —
   расмҳо аз скриншоти соҳиб бурида шуданд: узвиятҳои FF (кортҳои W/M)
   + бастаҳои алмос. Танҳо барои `free-fire`; бозии дигар → иконкаи ҳозира.
   Нархи $ аз скриншот НОГИРИФТА шуд (нархи мо TJS воқеӣ мемонад). */
/* 📁 15.12.2026: расмҳои расмии `icons-source/` (zip-и соҳиб, номгузории
   талабшуда: diamond-110 / pass-6-lvl / voucher-weekly) ба
   `public/assets/ff/` кӯчонда шуданд — 256×256 WebP + фони шаффоф,
   ҳама ≤30KB. Кӯҳнаҳо дар `public/images/ff/` барои Evo/Booyah мемонанд. */
const FF_DIA_TIERS: Record<number, string> = {
  100: "diamond-110", 110: "diamond-110",
  310: "diamond-341", 341: "diamond-341",
  520: "diamond-572", 572: "diamond-572",
  1060: "diamond-1166", 1166: "diamond-1166",
  2180: "diamond-2398", 2398: "diamond-2398",
  5600: "diamond-6160", 6160: "diamond-6160",
};

/*🖼️ Расмҳои воқеии бастаҳои UCи PUBG (талаби соҳиб 11.11.2026
   «inhoro mon dar pugj» + «dar injo ho ham mon») — расмҳои воқеии
   мағозаи UC (buffbuff.com): ҲАМАИ 10 баста, ҳамонҳое ки бо
   маълумоти мо мутобиқанд (12000+4200=16200 … 30000+10500=40500 —
   ҷамъи бонус маҳз бастаҳои мо ҳастанд). Нархҳо НАБУРИДА шуд. */
const PUBG_UC_TIERS: Record<number, string> = {
  60: "uc-60",
  325: "uc-325",
  660: "uc-660",
  1800: "uc-1800",
  3850: "uc-3850",
  8100: "uc-8100",
  16200: "uc-16200",
  24300: "uc-24300",
  32400: "uc-32400",
  40500: "uc-40500",
};

/*🖼️ Расмҳои воқеии ҳамаи бозиҳо (талаби соҳиб 12.11.2026:
   «va ba daruni boziho daromada hamamaro realni kun … xulosa ki
   hamai bozihoro kun»). Расмҳо аз мағозаҳои воқеӣ (firelootshop,
   buffbuff, seagm, mtcgame, epinby, gamecore, voodoo, get4card,
   famly, shefo-games, tokogame) гирифта, дар `public/images/{game}/`.
   Мутобиқат АЗ НОМИ воқеии маҳсулот + `amount` (284/284 ном дар
   4 забон якхела санҷида шуд → аз рӯи забон хатогӣ намешавад).
   Ҷои расм вуҷуд надорад (Honor Point) → иконкаи ҳозира
   (фолбэки рост) — расми бегона ҷо НАМЕШАВАД.
   09.12.2026: танҳо як истисно — «Blood Strike 0.99 Deal», ки дар ҳамаи
   манбаъҳои санҷидашуда фурӯхта намешавад → расми бастаи Blood Strike
   (bonoxs CDN) ҷои фолбэк гузошта шуд. */
/* 📁 Blood Strike → маблағи УМУМИИ тилло/кристалл → иконка.
   Манбаъ: bonoxs.com/za/blood-strike-ww (15.12.2026) — саҳифа бо curl
   403 мебандад, HTML тавассути Playwright гирифта шуд ва JSON-и
   маҳсулот (sku/name/image_url) аз он барорда гирифта шуд; расмҳо аз
   CDN `d148q8eudkfkrh.cloudfront.net/pdp/blood-strike/` бо curl +
   User-Agent-и браузер бевосита 200 бармегарданд.
   Табақаҳо мувофиқи тартиби bonoxs (56…6380) → ҳамон тартиби мо.
   Калид = НАМУДИ расм, на рақам: gold-51 = тиллои хурд, … */
const BS_GOLD_TIERS: Record<number, string> = {
  // хурд — bonoxs 56/105/116/320/352 (тиллоҳои якхела)
  49: "gold-51", 50: "gold-51", 51: "gold-51",
  99: "gold-100", 100: "gold-100", 105: "gold-100", 199: "gold-100",
  299: "gold-100",
  300: "gold-300", 320: "gold-300", 399: "gold-300",
  // миёна — bonoxs 540/594/645 (ду штаба тилло)
  499: "gold-500", 500: "gold-500", 540: "gold-500", 599: "gold-500",
  600: "gold-500", 645: "gold-500", 699: "gold-500", 799: "gold-500",
  800: "gold-500", 860: "gold-500",
  // калон — bonoxs 1100/1205/1210 (халтаи сиёҳ)
  899: "gold-1000", 999: "gold-1000", 1000: "gold-1000",
  1100: "gold-1000", 1500: "gold-1000",
  // хеле калон — bonoxs 2260/2486 (қутӣ бо тилло)
  2000: "gold-2000", 2260: "gold-2000",
  // кушода — bonoxs 5060/5800/6380
  5000: "gold-5000", 5800: "gold-5000",
};
/** Наздиктарин табақа → агар маблағи нав пайдо шуд, фолбэк надорад. */
const bsGoldKey = (n: number): string | null => {
  const hit = BS_GOLD_TIERS[n];
  if (hit) return hit;
  let best: string | null = null;
  let bd = Infinity;
  for (const k in BS_GOLD_TIERS) {
    const d = Math.abs(Number(k) - n);
    if (d < bd) {
      bd = d;
      best = BS_GOLD_TIERS[Number(k)];
    }
  }
  return best;
};
const MLBB_RU_TIERS: Record<number, string> = {
  32: "ru-32", 50: "ru-50", 150: "ru-150", 250: "ru-250", 500: "ru-500",
  1000: "ru-1000", 1500: "ru-1500", 2500: "ru-2500", 5000: "ru-5000",
};
/* CIS 50/150 → ҳамон расми RU (ҷамъи бонус 55/165 = ҳамон бастаҳо) */
const MLBB_CIS_TIERS: Record<number, string> = {
  50: "ru-50", 78: "cis-78", 150: "ru-150", 156: "cis-156", 234: "cis-234",
  625: "cis-625", 1860: "cis-1860", 3099: "cis-3099", 4649: "cis-4649",
  7740: "cis-7740",
};
const HOK_TOKEN_TIERS: Record<number, string> = {
  16: "tokens-16", 80: "tokens-80", 240: "tokens-240", 400: "tokens-400",
  560: "tokens-560", 800: "tokens-800", 1200: "tokens-1200",
  2400: "tokens-2400", 4000: "tokens-4000", 8000: "tokens-8000",
};
const AB_BOND_TIERS: Record<number, string> = {
  60: "bonds-60", 310: "bonds-310", 630: "bonds-630", 1580: "bonds-1580",
  3200: "bonds-3200", 6500: "bonds-6500",
};
const ABI_BOND_TIERS: Record<number, string> = {
  100: "bonds-100", 500: "bonds-500", 1000: "bonds-1000",
  2500: "bonds-2500", 5000: "bonds-5000", 10000: "bonds-10000",
};
const MR_LATTICE_TIERS: Record<number, string> = {
  100: "lattice-100", 500: "lattice-500", 1000: "lattice-1000",
  2180: "lattice-2180", 5680: "lattice-5680", 11680: "lattice-11680",
};
const PUBG_WOW_TIERS: Record<number, string> = {
  60: "wow-60", 325: "wow-325", 660: "wow-660",
  1800: "wow-1800", 3850: "wow-3850", 8100: "wow-8100",
};

/* 🚫 Бозиҳое, ки санҷиши номи бозигар ДАСТРАС НЕСТ (16.12.2026, санҷиши
   воқеӣ бо ID-и 8848921527 аз сомонаи зинда):
     · ALU  code=`bloodstrike` → HTTP 200, вале `host: -1 … role login failed`
       (дар тарафи ALU вайрон; ҲАМОН ID бо `freefire_global` → valid ✓)
     · FireLoot `partner.firelootshop.com` → timeout 25s (DNS беҳуда)
     · wzapiinfo.vercel.app → HTTP 500
   Ном гирифта намешавад → тафтиш НАБОЯД тугмаи пардохтро бандад
   (`pidFound` → «Аввал Player ID-ро санҷед» + `disabled`) ва ҷустуҷӯи
   беҳудаи 14–20 сония набояд иҷро шавад.
   ⚠️ Танҳо UI/логикаи тафтиш; нарх, SKU, ном, API ва фармоиш ДАСТНОХӮРДА. */
const NAME_CHECK_OFF: ReadonlySet<string> = new Set(["blood-strike"]);

/** Расми воқеии маҳсулоти ҲАМАИ бозиҳоё null (расм нест → иконкаи ҳозира). */
function productArt(game: Game, p: Product): string | null {
  // 🎯 Leak Studio (лайк/авто-лайк): расми бегона ҷо НАМЕШАВAD — «100 лайк»
  //    ба 100 алмос зада, расми Алмаз мегирифт (задамаи FF_DIA_TIERS,
  //    20.11.2026) → иконкаи Heart/CalendarClock-и худи бахш мемонад
  //    (мисли «220 лайк» ки art=null дошт — якхела кард)
  // 20.11.2026 (соҳиб «monandi bashad»): иконкаи сабзи воқеӣ
  //    «Пакеты лайков» — ҳамон расм дар ҳарду корт (аз акси соҳиб)
  if (p.ls_kind === "likes" || p.ls_kind === "auto_likes")
    return "/images/likes/like-thumb.webp?v=20261120";
  const name = p.name.trim();
  const amount = Number(p.amount || 0);
  // ?v= → cache-bust: сервер /images/* = max-age 7 рӯз медиҳад, соҳиб дар
  // телефони худ расми кӯҳнаро то 7 рӯз мебинад. 18.11.2026: фонҳои тирфа
  // аз расмҳои маҳсулот бардошта шуд → ҳангоми тағйири расм v = БАЛАНД кунед.
  // 09.12.2026: 15 иконкаи Free Fire + 11 иконкаи Blood Strike бо 512×512
  // иваз шуд (танҳо `ff` ва `bs`), дигар бозиҳо ҲЕҘ НАБУД → v-и онҳо дастнок.
  const img = (dir: string, key: string) =>
    `/images/${dir}/${key}.webp?v=${
      dir === "ff" || dir === "bs" ? "20261209" : "20261119"
    }`;
  /** 📁 Расми локалӣ аз `public/assets/ff/` (манбаъ: icons-source) —
      танҳо файлҳои маҳаллӣ, ягон пайвастагии берунӣ нест. */
  const asset = (key: string) => `/assets/ff/${key}.webp?v=20261215b`;
  /** Мутобиқати номдор → расм (тартиби сатрҳо муҳим: «Plus» пеш аз оддӣ) */
  const named = (dir: string, map: [RegExp, string][]): string | null => {
    for (const [re, key] of map) if (re.test(name)) return img(dir, key);
    return null;
  };

  switch (game.slug) {
    case "free-fire": {
      const sku = (p.sku || "").toLowerCase();
      const low = name.toLowerCase();
      // Ваучерҳо: sku ё номи тоҷикӣ/русӣ
      if (sku.startsWith("voucher") || low.includes("voucher") || low.includes("ваучер")) {
        if (sku.includes("week_lite") || low.includes("lite") || low.includes("лайт")) {
          return asset("voucher-lite");
        }
        if (sku.includes("month") || low.includes("month") || low.includes("месяц") || low.includes("моҳ")) {
          return asset("voucher-monthly");
        }
        if (sku.includes("week") || low.includes("week") || low.includes("недел") || low.includes("ҳафта")) {
          return asset("voucher-weekly");
        }
        return null;
      }
      // Пропускҳо: "Пропуск прокачки 6 LVL", "Level Up 6", "Level 6 LVL" ва ғайра
      const lm = name.match(/(?:Level Up(?: Pass)?|Пропуск прокачки|Level)\s*(\d+)/i);
      if (lm) {
        const n = Number(lm[1]);
        if ([6, 10, 15, 20, 25, 30].includes(n)) return asset(`pass-${n}-lvl`);
      }
      // Evo Access (расми нав дар icons-source НЕСТ → файлҳои кӯҳна)
      if (/Evo Access/i.test(name)) {
        if (/\b3D\b/i.test(name)) return img("ff", "evo-3d");
        if (/\b7D\b/i.test(name)) return img("ff", "evo-7d");
        if (/\b30D\b/i.test(name)) return img("ff", "evo-30d");
        return null;
      }
      // Booyah Pass (расми нав дар icons-source НЕСТ → файлҳои кӯҳна)
      if (/Booyah/i.test(name)) {
        return /premium/i.test(name) ? img("ff", "booyah-premium") : img("ff", "booyah");
      }
      // Алмосҳо: аз рӯи amount (110, 341, 572, 1166, 2398, 6160)
      const tier = FF_DIA_TIERS[amount];
      if (tier) return asset(tier);
      // Алмосҳо: аз рӯи ном агар amount=0 бошад
      const diaMatch = low.match(/(\d+)\s*(?:алмос|алмаз|diamond)/);
      if (diaMatch) {
        const dn = Number(diaMatch[1]);
        const dt = FF_DIA_TIERS[dn];
        if (dt) return asset(dt);
      }
      return null;
    }
    case "pubg-mobile": {
      /* 📁 15.12.2026: иконкаҳои равшани `public/assets/pubg/` (манбаъ:
         eagleshop.kg/catalog/pubg → api.eagleshop.kg/media/products/*).
         Номҳои воқеӣ «60 UC», «1,800 Web UC», «300 + 25 UC» ҳастанд —
         БЕ пешвонди «PUBG » (regex-и кӯҳна `^PUBG \d+ UC$` кор НАМЕКАРД →
         ҳамаи бастаҳои UC/WOW фолбэк мегирифтанд).
         Бастаи бонусӣ «X + Y UC» → X+Y = ҳамон бастаи UC (325 … 40500). */
      const assetPubg = (key: string) => `/assets/pubg/${key}.webp?v=20261215c`;
      const toNum = (s: string) => Number(s.replace(/[,\s]/g, ""));
      // WOW Coins пеш аз UC (тартиби санҷиш муҳим аст)
      const wowM = name.match(/^([\d,]+)\s*WOW Coins$/i);
      if (wowM) {
        const k = PUBG_WOW_TIERS[toNum(wowM[1])];
        return k ? assetPubg(k) : null;
      }
      // «60 UC» / «1,800 Web UC» / «300 + 25 UC» → ҷамъ = маблағи баста
      const ucM = name.match(/^([\d,]+)\s*(?:\+\s*([\d,]+)\s*)?(?:Web\s+)?UC$/i);
      if (ucM) {
        const total = toNum(ucM[1]) + (ucM[2] ? toNum(ucM[2]) : 0);
        const k = PUBG_UC_TIERS[total];
        return k ? assetPubg(k) : null;
      }
      const pm = name.match(/Prime Plus \((\d+) Month/i);
      if (pm) return ["1", "3", "6", "12"].includes(pm[1]) ? assetPubg(`prime-plus-${pm[1]}m`) : null;
      const pr = name.match(/\bPrime \((\d+) Month/i);
      if (pr) return ["1", "3", "6", "12"].includes(pr[1]) ? assetPubg(`prime-${pr[1]}m`) : null;
      /* «Prime (1 Week)»: дар eagleshop.kg / donatov.net / FireLoot / aluu.in
         чунин иконка вуҷуд НАДОРАД (ҳама манбаъҳо санҷида шудند).
         `prime-1w.webp` аз корти расмии `prime-1m.webp` (ҳамон тарҳи корт,
         танҳо навишти MONTH → WEEK) сохта шудааст — porówna дар
         `icons-source/derived/`. */
      if (/\bPrime \(1 Week\)/i.test(name)) return assetPubg("prime-1w");
      const pubgNamed: [RegExp, string][] = [
        [/weekly mythic emblem value pack/i, "weekly-mythic"],
        [/mythic emblem pack/i, "mythic-emblem"],
        [/upgradable firearm materials/i, "firearm-materials"],
        [/first purchase/i, "first-purchase"],
        [/weekly deal pack 1/i, "weekly-deal-1"],
        [/weekly deal pack 2/i, "weekly-deal-2"],
        [/elite pass plus/i, "elite-plus"],
        [/elite pass lv1-100/i, "elite-100"],
        [/elite pass lv1-50/i, "elite-50"],
      ];
      for (const [re, key] of pubgNamed) if (re.test(name)) return assetPubg(key);
      return null;
    }
    case "blood-strike": {
      /* 📁 15.12.2026: иконкаҳои равшани `public/assets/bs/` (21 файл,
         256px WebP ≤30KB, ҳама аз манбаъи bonoxs CDN). Қаблан 49 корт
         аз 67-тои намоён ФОЛБЭК (куби кабуд) мегирифтанд.
         Мутобиқат АЗ НОМИ воқеӣ — `amount` барои баъзе манбаъҳо танҳо
         БОНУС аст (fireloot «100 + 5 Gold» → amount=5), барои дигарон
         маблағи асосӣ (aluu «600 + 45 Gold» → amount=600) → ҷамъи
         X+Y = ҳамон маблағи bonoxs («645 Gold»).
         Тартиби санҷиш МУХТАСР: аввал номдор (пасс/сундуқ/ваучер),
         баъд тилло/кристалл/«deal». */
      const assetBs = (key: string) => `/assets/bs/${key}.webp?v=20261215`;
      const toNum = (s: string) => Number(s.replace(/[,\s]/g, ""));
      const bsNamed: [RegExp, string][] = [
        [/ultra skin lucky chest/i, "chest-ultra"],
        [/lucky bag week/i, "lucky-bag-week"],
        [/value season pass/i, "pass-season"],
        [/strike pass elite/i, "pass-elite"],
        [/strike pass premium/i, "pass-premium"],
        [/level up pass/i, "pass-levelup"],
        [/flutter eternal safe/i, "flutter-safe"],
        [/snake movement stash voucher/i, "snake-voucher"],
        [/snake movement upgrade point/i, "snake-chest"],
        [/tokyo ghoul upgrade point/i, "tg-upgrade-chest"],
        /* «II» ПЕШ аз «I» — тартиби сатрҳо муҳим */
        [/tokyo ghoul valor ii stash voucher/i, "tg-voucher-ii"],
        [/tokyo ghoul valor i stash voucher/i, "tg-voucher-i"],
        // bonoxs ин расм-ро «Flutter Eternal Safe» меномад; «0.99 Deal»
        // дар ҳамаи манбаъҳои санҷидашуда фурӯхта намешавад → ҳамон
        // иконка ҷои фолбэк (қаблан 09.12.2026 гузошта шуда буд).
        [/0\.99\s*deal/i, "deal-099"],
      ];
      for (const [re, key] of bsNamed) if (re.test(name)) return assetBs(key);

      // Тилло/кристалл/«deal»: маблағи УМУМИИ баста аз НОМ.
      let total = 0;
      const bonus = name.match(/^([\d\s,]+)\s*\+\s*([\d\s,]+)\s*(?:Gold|кристалл)/i);
      if (bonus) total = toNum(bonus[1]) + toNum(bonus[2]);
      else {
        const plain = name.match(/^([\d\s,]+)\s*(?:Gold|кристалл)/i);
        if (plain) total = toNum(plain[1]);
        else {
          // «049deal» → 49, «099deal» → 99, «999deal» → 999
          const deal = name.match(/^(\d+)\s*deal/i);
          if (deal) total = toNum(deal[1]);
        }
      }
      if (total === 0 && amount > 0) total = amount; // фолбэк
      if (total > 0) {
        const k = bsGoldKey(total);
        if (k) return assetBs(k);
      }
      return null;
    }
    case "mobile-legends": {
      if (/Diamonds/i.test(name)) {
        const cis = /^MLBB CIS\b/.test(name);
        const tier = (cis ? MLBB_CIS_TIERS : MLBB_RU_TIERS)[amount];
        return tier ? img("mlbb", tier) : null;
      }
      return named("mlbb", [
        [/super value pass/i, "super-value"],
        [/weekly elite pack/i, "weekly-elite"],
        [/monthly elite pack/i, "monthly-elite"],
        [/twilight/i, "cis-twilight"],
        [/^MLBB CIS Weekly$/i, "cis-weekly"],
        [/^MLBB RU Weekly$/i, "ru-weekly"],
      ]);
    }
    case "honor-of-kings": {
      if (/Tokens/i.test(name) && amount > 0) {
        const tier = HOK_TOKEN_TIERS[amount];
        return tier ? img("hok", tier) : null;
      }
      return named("hok", [
        [/weekly card plus/i, "weekly-card-plus"],
        [/weekly card/i, "weekly-card"],
        [/double token lucky bag/i, "double-token"],
        // «Honor Point Value Pack» → расм рост нест → фолбэк
      ]);
    }
    case "arena-breakout": {
      if (amount > 0) {
        const tier = AB_BOND_TIERS[amount];
        return tier ? img("ab", tier) : null;
      }
      return named("ab", [
        [/beginner select/i, "beginner"],
        [/advanced battle pass/i, "advanced-bp"],
        [/premium battle pass/i, "premium-bp"],
      ]);
    }
    case "arena-breakout-infinite": {
      if (amount > 0) {
        const tier = ABI_BOND_TIERS[amount];
        return tier ? img("abi", tier) : null;
      }
      return named("abi", [
        [/craftsmanship skin bundle ii/i, "craft-2"],
        [/craftsmanship skin bundle i\b/i, "craft-1"],
        [/copper works skin bundle ii/i, "copper-2"],
        [/copper works skin bundle i\b/i, "copper-1"],
        [/advanced battle pass/i, "advanced-bp"],
        [/premium battle pass/i, "premium-bp"],
      ]);
    }
    case "marvel-rivals": {
      const tier = MR_LATTICE_TIERS[amount];
      return tier ? img("mr", tier) : null;
    }
    default:
      return null;
  }
}

/** 💎 Арзиши алмази узвият — аз скриншоти соҳиб11.11.2026 (воқеии FF):
 *   Weekly Lite =90 · Weekly =450 · Monthly =2600 (танҳо нишондод,
 *   ба `amount` НАМЕНАВИСЕМ — гурӯҳбандӣ «vouchers» ҳифз мешавад). */
function ffVoucherDia(p: Product): number | null {
  const sku = (p.sku || "").toLowerCase();
  const name = p.name.toLowerCase();
  if (sku.includes("week_lite") || name.includes("lite")) return 90;
  if (sku.includes("month") || name.includes("month")) return 2600;
  if (sku.includes("week") || name.includes("week")) return 450;
  return null;
}

/** 💎 Чанд алмос медиҳад — Level Up Package/Pass (Garena), ҷадвали
 *   воқеии фурӯшандаи ин маҳсулот (unibazar.net, «Level Up Package» —
 *   ҳамон Level Up Pass-и Garena бо номи нав):
 *     6→120 · 10→200 · 15→200 · 20→200 · 25→200 · 30→350
 *   Ҷамъ = 1270 = «All Packages»-и ҳамон ҷадвал (санҷиши дохилӣ ✓).
 *   Таҳрири соҳиб 16.11.2026 «level 6 minsol 120 almos» — рақами 6=120
 *   аз ҷониби соҳиб худаш тасдиқ шуд ва бо ҷадвал мувофиқ афтод
 *   (лангар/anchor ✓); рақамҳои боқимонда аз ҳамон ҷадвол.
 *   FireLoot (таъминкунанда) механикоро тасдиқ мекунад
 *   («бонусные алмазы за достижение уровней»), вале рақам надорад;
 *   роҳнамоҳои кӯҳна (2020/2024) версияҳои кӯҳнаанд (50/40).
 *   Сатр ёфт нашуд (tw/vn «Level Up Pass» бе рақам, ё сатри номаълум)
 *   → null → бейҷ намемонад (рақам сохта НАМЕШАВАД). */
const FF_PASS_DIA: Record<number, number> = { 6: 120, 10: 200, 15: 200, 20: 200, 25: 200, 30: 350 };
function ffPassDia(p: Product): number | null {
  const m = p.name.match(/pass[\s_-]+(\d{1,3})/i);
  if (!m) return null;
  return FF_PASS_DIA[Number(m[1])] ?? null;
}

/** Тартиб + иконкаи бахшҳо — танҳо онҳое нишон мешаванд, ки маҳсулот доранд */
const SECTION_META: { key: GroupKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "likes", titleKey: "secLikes", icon: Heart },
  { key: "diamonds", titleKey: "secDiamonds", icon: Gem },
  { key: "currency", titleKey: "secCurrency", icon: Coins },
  { key: "vouchers", titleKey: "secVouchers", icon: Ticket },
  { key: "passes", titleKey: "secPasses", icon: Layers },
  { key: "packs", titleKey: "secPacks", icon: Package },
];

/**
 * Формаи фармоиш — тарҳи мисли persshop:
 *   1) Данные аккаунта — Player ID + «Санҷидан» (логини ник)
 *   2) Выберите номинал — сеткаи маҳсулотҳо
 *   3) Усули пардохт + тугмаи пардохт
 */
export default function OrderForm({ game, selected: extSelected, onSelected, onCreated }: Props) {
  const { t, lang, user, balance, refreshUser } = useApp();
  // 💾 ID-и бозингар дар браузер нигоҳ дошта мешавад (соҳиб 20.11.2026:
  //    «idiro sazranit kunad») — ҳангоми бозгашт худкор пур мешавад
  const pidKey = `danatel_pid_${game.slug}`;
  const [playerId, setPlayerId] = useState(() => {
    try { return window.localStorage.getItem(pidKey) || ""; } catch { return ""; }
  });
  const [nickname, setNickname] = useState("");
  const [innerSelected, setInnerSelected] = useState<Product | null>(null);
  const selected = extSelected !== undefined ? extSelected : innerSelected;
  const setSelected = (p: Product | null) => {
    setInnerSelected(p);
    onSelected?.(p);
  };
  /* Талаби соҳиб (скриншотҳо [1][2] + «Ҳарду кортро пурра нест кун»):
     кортҳои интихоби усули пардохт (DC Wallet / Баланс) АЗ ФОРМА ҲАЗФ
     ШУДАНД → пардохт ҳамеша «аз баланс» аст; тугмаи пардохт ҳамон мемонад.
     Агар соҳиб бихоҳад, кардҳо барқарор карда мешаванд (JSX-и кӯҳна дар
     git таърихи алоҳида дорад). */
  const [method] = useState<"dc" | "balance">("balance");
  const [loading, setLoading] = useState(false);
  // ✅ 09.12.2026 (талаби соҳиб): тугма пас аз муваффақият → «Фармоиш қабул шуд ✓»
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState("");
  // 🔍 Логини ник
  const [nickLookup, setNickLookup] = useState<PlayerLookupResponse | null>(null);
  const [nickLoading, setNickLoading] = useState(false);
  // 🌍 Минтақа — пешфарз = аввали рӯйхати backend (CIS / MLBB RUSSIA)
  const [region, setRegion] = useState<string>(() => game.regions?.[0] ?? "");
  // 🎮 Зона/Server ID — талаби воқеии MLBB (FireLoot ҳам мепурсад)
  const [zone, setZone] = useState("");
  // 🛡️ Идемпотентность — token-и ягона барои ҳар як форма
  // crypto.randomUUID танҳо дар HTTPS/localhost дастрас аст (dar HTTP+IP undefined!)
  const [clientToken] = useState(() => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    // Фолбэк барои HTTP (IP): timestamp + random
    return `tk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
  });
  // 🏦 Кушодани интихоби банк (марҳилаи 2-юм пардохти DC)
  const [showBank, setShowBank] = useState(false);
  // 📱10.11.2026 (talabi соҳиб — скриншотҳо [1][2]: «tanho bardoxtro nishon
  //    dihad tamom narxro nishon nadihad» + «inro nishon nadihad to vaqteki
  //    pardoxtro zer nakunad»): дар мобилӣ корти «Фармоиши шумо» то зер
  //    кардани навори пардохт НИШОН НАМЕШАВАД; навор танҳо «Пардохт кардан»
  //    (бе нарх) дорад ва танҳо кортро мекушояд — пардохт аз тугмаи форма.
  const [payStep, setPayStep] = useState<"browse" | "form">("browse");
  const payCardRef = useRef<HTMLElement | null>(null);

  // ✅ 08.12.2026 (талаби соҳиб «in jamkardani id … neshon did»): вақте ID
  //    навишта/часпонда мешавад (вай дар localStorage захира мешавад) →
  //    нишондиҳандаи «Сабт шуд» 3 сония нишон дода мешавад.
  const [pidSaved, setPidSaved] = useState(false);
  const pidSavedTimer = useRef<number | null>(null);
  const flashPidSaved = (v: string) => {
    if (!v.trim()) return;
    setPidSaved(true);
    if (pidSavedTimer.current) window.clearTimeout(pidSavedTimer.current);
    pidSavedTimer.current = window.setTimeout(() => setPidSaved(false), 3000);
  };
  useEffect(
    () => () => {
      if (pidSavedTimer.current) window.clearTimeout(pidSavedTimer.current);
    },
    [],
  );

  // 🔢 МИҚДОР дар рӯйхати маҳсулот (талаби соҳиб 20.12.2026):
  //    «сумма = нарх × миқдор». Ҳар як маҳсулот миқдори худи дорад
  //    (пешфарз 1), маҳдуд 1..100 — ҳамон маҳдуди backend/leakstudio.
  const [qtyMap, setQtyMap] = useState<Record<number, number>>({});
  const qtyOf = (id: number): number => qtyMap[id] ?? 1;
  const setQtyFor = (id: number, v: number): void => {
    const n = Math.round(v);
    // ✅ 09.12.2026 (талаби соҳиб): ҳадди аз 1 то 10 (қаблан 100)
    const next = Number.isFinite(n) ? Math.max(1, Math.min(10, n)) : 1;
    setQtyMap((m) => (m[id] === next ? m : { ...m, [id]: next }));
  };

  // 🙈 10.11.2026 (талаби соҳиб, давр1 — FAB аз болои навор мебаромад:
  //    «vaqteki pardoxt paydo shavad in nest shavad»; давр2 — «vaqte ki
  //    yagon chiro intixob nakardaast inro nishon nadihad … tanho in paydo
  //    shavad, in [nav] nest shavad»): класс = ФАРМОИШ КУШОДА АСТ
  //    (`!!selected`) — ҳам дар browse (навори пардохт) ва ҳам дар form
  //    (корт) → навигатсияи поёнӣ (бо FAB-и «Пур кардан») ПУРРА пинҳон;
  //    бе интихоб → класс нест → nav барқарор. Нав: `order-open`
  //    (собиқ `paybar-open` — пешин танҳо навор буд, ҳоло корт ҳам).
  const orderOpen = !!selected;
  useEffect(() => {
    document.body.classList.toggle("order-open", orderOpen);
    return () => document.body.classList.remove("order-open");
  }, [orderOpen]);

  // 📉 08.12.2026 (талаби соҳиб «scroli poyonro nest kun ziyotixay»): вақте
  //    корти «Фармоиши шумо» кушода аст → навори поёнӣ пинҳон аст
  //    (`body.order-open`) → 84px ҷои холӣ дар поён (ҷои nav) ЛОЗИМ НЕСТ.
  //    Дар browse (навори пардохт) padding мемонад, то навори
  //    `fixed bottom-3` охирин кортро напӯшад.
  const orderFormOpen = !!selected && payStep === "form";
  useEffect(() => {
    document.body.classList.toggle("order-form", orderFormOpen);
    return () => document.body.classList.remove("order-form");
  }, [orderFormOpen]);

  // 🗂 Табҳои категорияҳо (талаби соҳиб10.11.2026 «va dar injo ... categoriya
  //    boshad:1 almosho2 vaycherho3 propustho»): дар мобилӣ гурӯҳҳо ҳамчун
  //    таб иваз мешаванд (як вақт танҳо як бахш); дар десктоп ҳамон стеки
  //    пас-пас мемонад (layout танҳо дар мобилӣ иваз мешавад).
  // 20.11.2026: `?group=likes` — гузариш аз корти «ЛАЙКҲО»-и саҳифаи асосӣ
  //    (`dar alohidagi soz`) → ҳамон бахш фавран кушода мешавад.
  const groupParam = new URLSearchParams(window.location.search).get("group");
  /** 20.11.2026 (талаби соҳиб) — ДУ ПАПКАИ АЛОҲИДА:
   *  /game/free-fire    → ТАНҲО алмос/вучер/пропуск (лайк НЕСТ);
   *  ?group=likes (корти «ЛАЙКҲО») → ТАНҲО лайк + Level Up Pass (Leak Studio). */
  const likesOnly = groupParam === "likes";
  const [activeGroup, setActiveGroup] = useState<GroupKey | null>(
    likesOnly
      ? "likes"
      : groupParam && groupParam !== "likes" &&
          ["diamonds", "currency", "vouchers", "passes", "packs"].includes(groupParam)
        ? (groupParam as GroupKey)
        : null,
  );
  useEffect(() => {
    setActiveGroup(likesOnly ? "likes" : null);
  }, [game.id]);

  // 🌍 Худкор-интихоби минтақа: вақте backend аз рӯи ID минтақаи ҳақиқиро
  //    бармегарронад → dropdown худор иваз мешавад. Ин ref ба effectҳо мегӯяд,
  //    ки ин ТАҒЙИРИ АВТОматист (натиҷаи санҷиш тоза аст, набӯяд).
  const autoRegionRef = useRef(false);

  // 🌍 Филтри минтақа: бастаҳои минтақаи интихобшуда (+ бе минтақа = барои ҳама)
  // 🌍 Филтри минтақа + ДУ ПАПКА (20.11.2026, талаби соҳиб):
  //    папкаи «ЛАЙКҲО» → ТАНҲО маҳсулоти Leak Studio: 2 бахш —
  //       Лайкҳо + Level Up Pass (мисли панели идораи ӯ);
  //    папкаи Free Fire → ТАНҲо FireLoot (алмос/вучер/пропуск).
  const { products, removedDupes } = useMemo(() => {
    const raw = (game.products ?? []).filter(
      (p) =>
        (!p.region || p.region === region) &&
        (likesOnly ? groupOf(p) === "likes" : groupOf(p) !== "likes"),
    );
    /* 🗑️ ДУБЛИКАТҲО (талаби соҳиб 04.12.2026): ҳамон БОЗӢ + БАХШ +
       МИНТАҚА + миқдор + НОМ + нарх → якто мемонад (арзонтар, вагарна
       аввалин). Номҳои ГУНУН ҳаргиз дубликат ҳисоб НАМЕШАВАНД — «First
       Purchase Pack» ≠ «Weekly Deal Pack 1» (ҳарду 10.16 TJS, аммо баста
       гуногун). МИНТАҚА ҲАТМӢ: «FF 100 Diamonds»-и LATAM (id 278) ва
       PAKISTAN (id 341) — ду маҳсулоти гуногун, на дубликат.
       Санҷиш дар 4,730 маҳсулот (166 бозии фаъол): дубликати ҳақиқӣ = 0.
       «Дубликат»-и пинҳор аз `amount=8`-и 8_ball_pool буд — ҳамаи 13
       маҳсулот «8 …» нишон медоданд. */
    const seen = new Map<string, Product>();
    const out: Product[] = [];
    const removed: Product[] = [];
    for (const p of raw) {
      const pr = parseProduct(p);
      const k = `${game.slug}|${p.region ?? ""}|${pr.type}|${pr.realAmount}|${p.price_tjs}|${normName(p.name)}`;
      const prev = seen.get(k);
      if (!prev) {
        seen.set(k, p);
        out.push(p);
        continue;
      }
      removed.push(p);
      // Арзонтар мемонад; баробар → аввалин (кӯҳна) мемонад
      if (Number(p.price_tjs) < Number(prev.price_tjs)) {
        out[out.indexOf(prev)] = p;
        seen.set(k, p);
      }
    }
    return { products: out, removedDupes: removed };
  }, [game, region, likesOnly]);

  // 📝 Логи дубликатҳо — соҳиб метавонад санҷад (талаби соҳиб: «Log what
  //    was removed, so I can check it»). Ҳоло 0 → лог намешавад.
  useEffect(() => {
    if (removedDupes.length) {
      console.warn(
        `[products] ${game.slug}: дубликат бартарӣ карда шуд → ${removedDupes.length}`,
        removedDupes.map((p) => `${p.id} «${p.name}» ${p.price_tjs}`),
      );
    }
  }, [removedDupes, game.slug]);

  const price = selected ? Number(selected.price_tjs) : 0;
  // 🔢 Миқдор + ҲАМАГӢ (20.12.2026): ҳамагӣ = НАРХ × МИҚДОР.
  //    Ҳама санҷишҳи баланс, «Ҳамагӣ», банк ва фармоиш БА ҲАМАГӢ мераванд.
  const qty = selected ? qtyOf(selected.id) : 1;
  const total = price * qty;
  const canUseBalance = !!user && balance >= total && total > 0;
  // ✅ Танҳо UI: тугмаи пардохт то Player ID дуруст (ҳамон санҷиши `submit`)
  //    ва усул интихобшуда кушода мешавад. Ҳеҷ тағйири validation нест.
  const pidValid = game.requires_player_id === false || playerId.trim().length >= 2;

  /** 🗂 Гурӯҳбандии воқеӣ аз номи маҳсулот (на логикаи сахткӯҳ) */
  const groups: Record<GroupKey, Product[]> = {
    likes: [],
    diamonds: [],
    currency: [],
    vouchers: [],
    passes: [],
    packs: [],
  };
  for (const p of products) groups[groupOf(p)].push(p);
  // 🔢 ТАРТИБ (талаби соҳиб 04.12.2026): миқдор аз ХУРД → калон, баъд
  //    НАРХ (арзонтар), баъд id. `sortNum` барои бастаҳои номдор рақамро
  //    аз ном мегирад → Level Up Pass 6 → 10 → 15 … ҳамон тартиби дилхоҳ.
  const sortNum = (p: Product) => {
    const pr = parseProduct(p);
    if (pr.realAmount > 0) return pr.realAmount;
    const n = firstNum(pr.rest);
    return n === null ? Number.POSITIVE_INFINITY : n;
  };
  for (const key of Object.keys(groups) as GroupKey[]) {
    const items = groups[key];
    // 🏷️ Гурӯҳи БАХШ барои ҲАМАИ бахшҳо (05.12.2026 — бо чипҳо мувофиқ):
    //    вақте ки >1 бахш ҳаст, маҳсулотҳои ҳамон бахш пай-пай мемонанд.
    let tmin: Record<string, number> | null = null;
    {
      const ts = new Set(items.map((p) => parseProduct(p).type));
      if (ts.size > 1) {
        tmin = {};
        for (const p of items) {
          const ty = parseProduct(p).type;
          tmin[ty] = Math.min(tmin[ty] ?? Number.POSITIVE_INFINITY, sortNum(p));
        }
      }
    }
    items.sort((a, b) => {
      if (tmin) {
        const ta = tmin[parseProduct(a).type] ?? Number.POSITIVE_INFINITY;
        const tb = tmin[parseProduct(b).type] ?? Number.POSITIVE_INFINITY;
        if (ta !== tb) return ta - tb;
      }
      return (
        sortNum(a) - sortNum(b) ||
        Number(a.price_tjs) - Number(b.price_tjs) ||
        a.id - b.id
      );
    });
  }

  /** 🏷️ Чипҳои БАХШ (талаби соҳиб): Cash · Coins · Scratchers …
   *    Танҳо ҳангоми >1 бахш дар як секция. `likes` → ҷои худро дорад. */
  const [activeType, setActiveType] = useState("");
  useEffect(() => {
    setActiveType("");
  }, [game.id]);

  /** Гурӯҳҳои маҳсулотдошта (тартиб аз SECTION_META) + таби фаъол */
  const visibleSections = SECTION_META.filter((m) => groups[m.key].length > 0);
  const activeKey: GroupKey | undefined =
    activeGroup && groups[activeGroup].length ? activeGroup : visibleSections[0]?.key;
  /** Табҳо танҳо ҳангоми ≥2 бахш (дар мобилӣ; десктоп = стеки пешин) */
  // 20.11.2026 (соҳиб «dar injo propusk daror nest»): дар папкаи ЛАЙКҲО
  //    ҳарду бахш — Лайкҳо + Level Up Pass — якҷоя намоён, таби ивазкунӣ нест
  const tabsOn = !likesOnly && visibleSections.length >= 2;

  // 🙈 Навори пардохт ТАНҲО ҳангоми интихоби бахши фаъол (талаби соҳиб
  //    10.11.2026 «va inro nishon nadihad to inhoro intixob nakunad»):
  //    агар бастаи интихобшуда дар таби дигар пинҳон бошад → ПАРТОФТА
  //    мешавад, то корбар дар рӯйхати ҷорӣ баста интихоб накунад.
  //    Дар десктоп ҳамаи бахшҳо пас-пас намоён → интихоб аз ҳар бахш
  //    эътибор дорад → тағйир намеёбад (танҳо мобилӣ).
  useEffect(() => {
    if (!selected || !activeKey) return;
    if (!window.matchMedia("(max-width: 767px)").matches) return; // десктоп
    if (!groups[activeKey].some((p) => p.id === selected.id)) {
      setSelected(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, activeKey]);
  /** Номи кӯтоҳи маҳсулоти интихобшуда — барои «Фармоиши шумо» */
  const selView = selected ? packView(selected, game, t) : null;

  /** ID-и пурра: «12345678» ё «12345678 (1234)» барои бозиҳои бо Zone (MLBB) */
  const uidValue = (() => {
    const id = playerId.trim();
    if (!id) return "";
    const z = zone.trim();
    return z ? `${id} (${z})` : id;
  })();

  // ✅ 09.12.2026 (талаби соҳиб): тугмаи пардохт ТАНҲО пас аз ЁФТ ШУДАНИ
  //    бозигар кушода мешавад (ва «Аввал Player ID-ро санҷед» нишон дода мешавад).
  //    `uid`-ро ҳам месанҷем, то натиҷаи Кӯҳна барои ID-и нав истифода нашавад.
  //    Бозии бе ID (`requires_player_id=false`) → ҳамеша «ёфт шуд».
  //    🚫 16.12.2026: бозии бе санҷиши ном (`NAME_CHECK_OFF`) → ҳамеша
  //    «ёфт шуд», вагарна Blood Strike ҲЕША ГОҲ фармоиш дода намешуд
  //    (санҷиши воқеӣ: ном ҳеҷ гоҳ намеёбад → тугма барои ҳамеша хомӯш).
  const pidFound =
    game.requires_player_id === false ||
    NAME_CHECK_OFF.has(game.slug) ||
    (!!nickLookup?.found &&
      (!nickLookup.uid || nickLookup.uid === uidValue));

  /** 📞 Пурсидани ник (барои тугмаи «Санҷидан» + дебаунс). */
  const runLookup = async (uid: string) => {
    if (uid.length < 3) {
      setNickLookup(null);
      return;
    }
    setNickLoading(true);
    try {
      const res = await api.lookupPlayer(game.slug, uid, region);
      setNickLookup(res);
      if (res.found && res.nickname && !nickname) {
        setNickname(res.nickname);
      }
      // 🌍 Худкор-интихоби минтақа аз ID: агар backend минтақаи ҳақиқии
      //    бозигарро баргардонад ва он аз интихоби ҷорӣ фарқ кунад →
      //    dropdown худор ба он мегузарад → бастаҳо аз он минтақа меафтанд.
      const detected = (res.region || "").trim();
      if (
        res.found &&
        detected &&
        detected !== region &&
        (game.regions ?? []).some((r) => r === detected)
      ) {
        autoRegionRef.current = true;
        setRegion(detected);
      }
    } catch {
      setNickLookup({ found: false, uid, game: game.slug, nickname: "", region: "", message: "" });
    } finally {
      setNickLoading(false);
    }
  };

  // 🔍 Дебаунсинг логини ник (700мс пас аз гузашт навишт)
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    const uid = uidValue;
    if (debounceRef.current) clearTimeout(debounceRef.current);

    // 🌍 Минтақа аз ID худор иваз шуд → натиҷаи санҷиш аллакай тоза аст,
    //    дубора дархост накӯшем (дархости такрорӣ). Ref-ро clear-effect мегирад.
    if (autoRegionRef.current) return;

    // 🚫 16.12.2026: бозии бе санҷиши ном (Blood Strike) → дархости
    //    беҳудаи 14–20 сония НАКОШЕМ: ҷавоб ҳамеша «ёфт нашуд» аст.
    if (NAME_CHECK_OFF.has(game.slug)) {
      setNickLookup(null);
      return;
    }

    // Zone-бозиҳо (MLBB): мин 7 рақам; боқия: мин 8 (ҳамон backend).
    // ✅ 04.12.2026: бозиҳои бо МАТНӢ (GrowID / Username / @username) —
    //    рақам лозим нест, танҳо 3 ҳарф кофист.
    const minDigits = game.needs_zone ? 7 : 8;
    const okId = game.needs_text_id
      ? uid.length >= 3
      : uid.replace(/\D/g, "").length >= minDigits;
    if (uid.length >= 3 && okId) {
      debounceRef.current = setTimeout(() => runLookup(uid), 700);
    } else {
      setNickLookup(null);
    }
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uidValue, game.slug, game.needs_zone, game.needs_text_id, region]);

  // 🌍 Минтақа иваз шуд → бастаи кӯҳна аз рӯйхат нопадид мешавад,
  //    пас интихоб ва натиҷаи санҷиш низ бояд пок шавад (нархи кӯҳна нодуруст мешуд!)
  useEffect(() => {
    setInnerSelected(null);
    onSelected?.(null);
    if (autoRegionRef.current) {
      // Минтақа аз ID худор иваз шуд → натиҷаи санҷиш (нику минтақа)
      //    тоза аст — нигаҳ дор; танҳо интихоби баста пок мешавад.
      autoRegionRef.current = false;
    } else {
      setNickLookup(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region]);

  // Ивази баста (ё нопадид шудани интихоб) → қадам ба «browse»: корт дар
  // мобилӣ дубора пинҳон, навор боз пайдо мешавад.
  useEffect(() => {
    setPayStep("browse");
  }, [selected?.id]);

  /** Сохтани фармоиш дар сервер (муштарак барои баланс ва DC). */
  const createOrder = async (): Promise<boolean> => {
    setLoading(true);
    try {
      const res = await api.createOrder({
        game_slug: game.slug,
        product_id: selected!.id,
        // Зона дар дохили player_id: «12345678 (1234)» — ҳамон формати кӯҳна
        player_id: uidValue,
        player_nickname: nickname.trim() || undefined,
        region: region.trim(),
        language: lang,
        // 🔢 Миқдор: ҳамагӣ = НАРХ × МИҚДОР (дар backend ҳамон тавр ҳисоб)
        quantity: qty,
        payment_method: method === "balance" ? "balance" : "dc_wallet",
        client_token: clientToken,
      });
      // 💰 Баланс кам шуд → навсозӣ кунед
      if (method === "balance") await refreshUser();
      // ✅ «Фармоиш қабул шуд ✓» → каме нишон дода, баъд ҷои кор (талаби соҳиб)
      setPaid(true);
      window.setTimeout(() => onCreated(res.order_id, res.payment_url), 900);
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("error"));
      return false;
    } finally {
      setLoading(false);
    }
  };

  const submit = async () => {
    if (paid) return; // такрори клик пас аз «Фармоиш қабул шуд ✓»
    setError("");
    // ✅ 04.12.2026: бозии бе ID (`requires_player_id=false`) → майдон пинҳон, санҷиш нест.
    //    `!== false` → агар API-и кӯҳна undefined фиристад, майдон ҲАМЕША пайдо мешавад.
    if (game.requires_player_id !== false && (!playerId.trim() || playerId.trim().length < 2)) {
      setError(t("invalidId"));
      return;
    }
    // 🎮 Зона барои MLBB ҳатми воқеӣ — бе он иҷро имкон нест (FireLoot ҳам мепурсад)
    if (game.needs_zone && !zone.trim()) {
      setError(t("zoneRequired"));
      return;
    }
    if (!selected) {
      setError(t("requiredField"));
      return;
    }
    // 💰 Санҷиши пешакии баланс дар фронт (backend ҳатмо дубра месанҷад)
    if (method === "balance") {
      if (!user) {
        setError(t("loginForBalance"));
        return;
      }
      if (balance < total) {
        setError(t("insufficientBalance"));
        return;
      }
      await createOrder();
      return;
    }

    // 💳 DC Wallet → аввал интихоби банк (ҳамон усули rent_frow)
    setShowBank(true);
  };

  return (
    <>
      {/* ============ 2 СУТУН: ЧАП — МАЗМУН · РОСТ — ФАРМОИШИ ШУМО ============ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* ---------- ЧАП: ҲИСОБ + БАХШҲОИ МАҲСУЛОТ ---------- */}
        <div className="min-w-0 space-y-4">
          {game.regions && game.regions.length > 0 && (
            <div className="glass rounded-3xl p-4 sm:p-6">
              {/* ============ 1. ДАННЫЕ АККАУНТА ============ */}

              {/* 🌍 Минтақа — танҳо вақте ки бозӣ region дорад */}
              <div>
                <label className="label" htmlFor="region-select">
                  <span className="inline-flex items-center gap-1.5">
                    <Ic icon={Globe} size="xs" />
                    {t("region")}
                  </span>
                  <span className="text-rose-500">*</span>
                </label>
                <select
                  id="region-select"
                  className="input"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                >
                  {game.regions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* 🗂 Табҳои категорияҳо — ТАНҲО мобилӣ (талаби соҳиб10.11.2026:
              «1 Алмосҳо,2 Ваучерҳо,3 Пропускҳо») — як вақт танҳо як бахш;
              дар десктоп ҳамаи бахшҳо пас-пас мемонанд. Танҳо ≥2 бахш. */}
          {tabsOn && (
            <div
              role="tablist"
              aria-label={t("categories")}
              className="md:hidden flex gap-2 overflow-x-auto pb-1 mb-3"
            >
              {visibleSections.map((m) => {
                const on = m.key === activeKey;
                return (
                  <button
                    key={m.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setActiveGroup(m.key)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border-2 px-3.5 py-2
                      text-xs font-extrabold transition-all active:scale-95
                      focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                        on
                          ? "border-brand-600 bg-brand-600 text-white shadow-[0_8px_18px_-8px_rgba(37,99,235,0.5)]"
                          : "border-slate-200 bg-white text-slate-600 hover:border-brand-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                  >
                    <Ic icon={m.icon} size="xs" />
                    {t(m.titleKey)}
                    <span className={`text-[10px] font-bold ${on ? "text-white/85" : "text-slate-400"}`}>
                      {groups[m.key].length}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {SECTION_META.map(({ key, titleKey, icon }) => {
            const items = groups[key];
            if (!items.length) return null;
            /* 🏷️ Бахшҳои маҳсулот — чипҳо барои ҲАМАИ бахшҳо
               (талаби соҳиб 05.12.2026: «misli inho bo guruho … hamai bozihoro»),
               танҳо вақте ки >1 бахш ҳаст. Пеш танҳо currency/diamonds буд. */
            const types = [...new Set(items.map((p) => parseProduct(p).type))];
            const showChips = types.length > 1;
            /* ✅ 05.12.2026 (соҳиб: «Чипи аввал = фаъол (default)») — ҳамеша
               як чип фаъол: аввалин чип = default → ҳеҷ чип «холӣ» намемонад.
               `activeType` = "" ё аз бахши дигар омада → types[0]. */
            const effType = showChips
              ? types.includes(activeType)
                ? activeType
                : types[0]
              : "";
            const shown = effType
              ? items.filter((p) => parseProduct(p).type === effType)
              : items;
            return (
              <section
                key={key}
                className={`glass rounded-3xl p-4 sm:p-6 ${
                  key === "likes" ? "likes-card" : ""
                } ${tabsOn && key !== activeKey ? "max-[767px]:hidden" : ""}`}
              >
                {/* Сарлавҳаи бахш дар мобилӣ аз табҳо пинҳон (дар десктоп мемонад) */}
                <div className={`flex items-center gap-3 mb-4 ${tabsOn ? "max-[767px]:hidden" : ""}`}>
                  <span
                    className={
                      key === "likes"
                        ? "lk-head-icon"
                        : `w-9 h-9 shrink-0 rounded-xl bg-gradient-to-br from-brand-500 to-brand-700
                           text-white flex items-center justify-center
                           shadow-[0_8px_18px_-8px_rgba(37,99,235,0.95)]`
                    }
                  >
                    <Ic icon={icon} size="sm" />
                  </span>
                  <div className="min-w-0">
                    <h3
                      className={`font-extrabold text-base sm:text-lg leading-tight ${
                        key === "likes" ? "lk-title" : "text-slate-800"
                      }`}
                    >
                      {t(titleKey)}
                    </h3>
                    <p
                      className={`text-xs mt-0.5 ${
                        key === "likes" ? "lk-sub" : "text-slate-500"
                      }`}
                    >
                      {shown.length} {t("statProducts")}
                    </p>
                  </div>
                </div>

                        {/* ⏰ Қоидаи воқеии Leak Studio (соҳиб 20.11.2026):
                            «dar davomi 1 ruz 1bor meshavad» — танҳо дар бахши лайк.
                            24.11.2026: огоҳиномаи нарм (rose) бо сояи хокистарӣ */}
                        {key === "likes" && (
                          <p className="lk-notice flex items-start gap-2.5">
                            <Ic icon={CalendarClock} size="xs" className="mt-[3px] shrink-0" />
                            <span>{t("likesDailyNote")}</span>
                          </p>
                        )}
                {/* 🏷️ Чипҳои бахш (талаби соҳиб 05.12.2026): «Ҳама» НЕСТ —
                    «ҳама даркор нест … танҳо категорияҳо монанд». Бозгашт ба
                    ҳама = клик бар чипи фаъол (toggle → "" → ҳама маҳсулот). */}
                {showChips && (
                  <div
                    role="tablist"
                    aria-label={t("categories")}
                    className="mb-3 flex gap-2 overflow-x-auto pb-1"
                  >
                    {types.map((ty) => {
                      const on = effType === ty;
                      const cnt = items.filter(
                        (p) => parseProduct(p).type === ty,
                      ).length;
                      return (
                        <button
                          key={ty}
                          type="button"
                          role="tab"
                          aria-selected={on}
                          onClick={() => setActiveType(ty)}
                          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1.5
                            text-xs font-extrabold transition-all active:scale-95
                            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                              on
                                ? "border-brand-600 bg-brand-600 text-white shadow-[0_8px_18px_-8px_rgba(37,99,235,0.5)]"
                                : "border-slate-200 bg-white text-slate-600 hover:border-brand-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                        >
                          <Ic icon={typeIcon(ty)} size="xs" />
                          <span className="capitalize">{typeLabel(ty, lang)}</span>
                          <span
                            className={`text-[10px] font-bold ${on ? "text-white/85" : "text-slate-400"}`}
                          >
                            {cnt}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {/* 20.11.2026 (соҳиб «dar 1 row nishon dihad»): ду лайк
                    ёнбаш дар як сатр, дигар бахшҳо — мисли пешин.
                    24.11.2026: сеткаи 8px (gap 16px) барои кортҳои ЛАЙКҲО */}
                {/* 📦 Танҳо ЛАЙКҲО → тархи алоҳидаи тасдиқшуда (24.11.2026).
                    Бақияи бахшҳо → <PackList> дар поён (ҲАМАИ бозиҳо). */}
                {key === "likes" && (
                <div className="grid grid-cols-2 gap-4 mb-6">
                  {shown.map((p) => {
                    const active = selected?.id === p.id;
                    const view = packView(p, game, t);
                    const art = productArt(game, p);
                    // 💎 Ҷамъи алмази узвият — ТАНҲО FF (бақияи бозиҳо номи
                    // «Weekly…» доранд → баҷои 450 ғалат намешавад)
                    const dia = art && game.slug === "free-fire" ? ffVoucherDia(p) : null;
                    // 💎 Пропуск: чанд алмос медиҳад (соҳиб16.11.2026
                    // «chand almos medihad haminro nishon dihad» — 6=120)
                    const passDia =
                      dia === null && art && game.slug === "free-fire" ? ffPassDia(p) : null;
                    const pill = dia ?? passDia;
                    return (
                      // Қуттиҳо БЕ stepper (таҳрири соҳиб08.12.2026:
                      // «- n + tanha … dar haminjo … az onjoi ho nest kun»):
                      // `− N +` аз рӯйхати маҳсулот БАРДОШТА шуд ва танҳо ДАР
                      // корти «Фармоиши шумо» пеш аз пардохт мемонад.
                      <button
                        key={p.id}
                        onClick={() => setSelected(p)}
                        aria-pressed={active}
                        aria-label={p.name}
                        title={p.name}
                        className={
                          key === "likes"
                            ? // 🎯 ЛАЙКҲО — тарҳи нав (24.11.2026): ҳамаи стилҳо дар CSS
                              `relative lk-card`
                            : `relative flex min-w-0 flex-row items-center gap-3 px-3 rounded-2xl border-2 py-3 text-left transition-all ${
                                active
                                  ? "border-brand-600 bg-brand-50 shadow-[0_8px_20px_-10px_rgba(37,99,235,0.7)] scale-[1.02]"
                                  : "border-slate-200 bg-white hover:border-brand-300 hover:shadow-md hover:-translate-y-0.5"
                              }`
                        }
                      >
                        {p.is_popular && (
                          <span className="absolute -top-2.5 right-2 badge bg-rose-500 text-white shadow">
                            <Ic icon={Flame} size="xs" className="fill-current" />
                            {t("popular")}
                          </span>
                        )}

                        {/* 💎 Бейҷ дар болои рост (манобеъ: скриншоти
                            соҳиб 11.11.2026): вouchер = алмос (Weekly Lite=90
                            · Weekly=450 · Monthly=2600); ПРОПУСК = ҳамон 💎 +
                            ЧАНД АЛМОС МЕДИҲАД — таҳрири соҳиб16.11.2026
                            «chand almos medihad haminro nishon dihad»
                            («level 6 minsol 120 almos»): 6→120 · 10/15/20/25→
                            200 · 30→350 (ҷадвали воқеӣ, ҷамъ=1270 — тафсилот
                            дар `FF_PASS_DIA`); сатри номаълум → бейҷ нест,
                            ягон рақам сохта НАШУД; бастаҳои алмос дар матн
                            «110 алмос» доранд → бейҷ намегиранд */}
                        {pill !== null && (
                          <span
                            aria-hidden
                            className={`absolute -top-2.5 ${
                              p.is_popular ? "left-2" : "right-2"
                            } inline-flex items-center gap-1 rounded-full border border-brand-100
                               bg-white px-1.5 py-0.5 shadow-sm`}
                          >
                            <DiamondArt className="h-3 w-3" />
                            <span className="text-[10px] font-extrabold tabular-nums text-brand-600">
                              {pill.toLocaleString("tj-TJ")}
                            </span>
                          </span>
                        )}

                        {/* 🖼️ Расми воқеии маҳсулот — барои ЛАЙКҲО истифода
                            намешавад (тарҳи нав 24.11.2026: 👍 дар ҳалқаи сабз) */}
                        {key !== "likes" &&
                          (art ? (
                            <img
                              src={art}
                              alt=""
                              aria-hidden
                              className="inline-flex h-12 w-14 shrink-0 rounded-xl object-contain"
                            />
                          ) : view.emoji ? (
                            /* 🎯 Иконкаи ВОҚЕИИ таъминкунанда — эмодзи аз худи
                                номи маҳсулот (💵 Cash · 🪙 Coins · 🎟 Scratchers ·
                                🎁 Bundle). Аз маълумоти мо, БЕ CDN-и хориҷӣ ва
                                БЕ hotlink (талаби соҳиб 04.12.2026). */
                            <span
                              aria-hidden
                              className="inline-flex h-12 w-14 shrink-0 items-center justify-center rounded-xl text-[26px] leading-none"
                            >
                              {view.emoji}
                            </span>
                          ) : (
                            <span
                              aria-hidden
                              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border
                              ${
                                active
                                  ? "border-brand-200 bg-white"
                                  : "border-brand-100 bg-gradient-to-br from-brand-50 to-blue-50"
                              }`}
                            >
                              {view.diamond ? (
                                /* 💎 Алмос → тасвири воқеии алмос (танҳо барои алмосҳо) */
                                <DiamondArt className="h-5 w-5" />
                              ) : (
                                <Ic
                                  icon={view.icon}
                                  size="sm"
                                  className={active ? "text-brand-700" : "text-brand-600"}
                                />
                              )}
                            </span>
                          ))}

                        {/* 🎯 ЛАЙКҲО — тарҳи нав (24.11.2026): 👍 дар ҳалқаи
                            сабз + рақами калон бо «лайк» (ҲЕЧ гоҳ бурида
                            намешавад) + нарх дар дохили pill-и сабз */}
                        {key === "likes" ? (
                          <span className="lk-body">
                            <span className="lk-badge" aria-hidden>
                              <Ic icon={ThumbsUp} size="sm" />
                            </span>
                            <span className="lk-text">
                              <span className="lk-amount">
                                <span className="lk-num">
                                  {Number(p.amount || 0).toLocaleString("tj-TJ")}
                                </span>
                                <span className="lk-unit">{t("unitLikes")}</span>
                              </span>
                              <span className="lk-price">
                                {Number(p.price_tjs).toLocaleString("tj-TJ")} {t("currency")}
                              </span>
                            </span>
                          </span>
                        ) : (
                          <>
                            {/* Миқдори ВОҚЕӢ — калон ва равшан (талаби соҳиб
                                04.12.2026: «show it big and clear: '80 Coins'
                                and under it the bonus, if any») */}
                            <span className="min-w-0 flex-1">
                              <span
                                className={`line-clamp-1 block text-[15px] font-extrabold leading-tight tabular-nums sm:text-base ${
                                  active ? "text-brand-700" : "text-slate-800"
                                }`}
                              >
                                {view.text}
                              </span>
                              {view.bonus ? (
                                <span className="mt-0.5 block text-[11px] font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
                                  +{view.bonus.toLocaleString("tj-TJ")} {t("bonus")}
                                </span>
                              ) : null}
                              {view.sub && (
                                <span className="mt-0.5 block text-[11px] font-medium text-slate-400">
                                  {view.sub}
                                </span>
                              )}
                            </span>
                            {/* Нарх — доимо бо асъор, набурда */}
                            <span
                              className={`flex min-w-0 shrink-0 items-baseline gap-1 ${
                                active ? "text-brand-700" : "text-brand-600"
                              }`}
                            >
                              <span className="truncate font-extrabold tabular-nums text-sm sm:text-base">
                                {Number(p.price_tjs).toLocaleString("tj-TJ")}
                              </span>
                              <span className="shrink-0 text-[10px] font-semibold text-slate-400">
                                {t("currency")}
                              </span>
                            </span>
                          </>
                        )}

                        {active && (
                          <span
                            className={`absolute -top-2.5 -left-2.5 w-6 h-6 rounded-full text-white
                                       flex items-center justify-center border-2 border-white shadow-md ${
                                         key === "likes" ? "bg-[#0A7C50]" : "bg-brand-600"
                                       }`}
                          >
                            <Ic icon={Check} size="xs" strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                )}

                {/* 📦 Рӯйхати бастаҳо — як компоненти УМУМИ барои ҳар бозӣ
                    (талаби соҳиб 09.12.2026): Free Fire ва ҳар саҳифаи дигар
                    ҲАМОН <PackList> мегиранд — танҳо маълумот ва расмҳо
                    фарқ мекунанд. Нарх/маълумот ДАСТНАХӮРД (тағйир нест). */}
                {key !== "likes" && (
                  <PackList
                    className="mb-6"
                    inset
                    label={t(titleKey)}
                    outOfStockLabel={t("outOfStock")}
                    selectedId={selected?.id ?? null}
                    onSelect={(it) => {
                      const p = shown.find((x) => x.id === it.id);
                      if (p) setSelected(p);
                    }}
                    items={shown.map((p) => {
                      const view = packView(p, game, t);
                      const art = productArt(game, p);
                      // 💎 Ҷамъи алмази узвият — ТАНҲО FF (бақияи бозиҳо
                      //    номи «Weekly…» доранд → баҷои 450 ғалат намешавад)
                      const dia =
                        art && game.slug === "free-fire" ? ffVoucherDia(p) : null;
                      // 💎 Пропуск: чанд алмос медиҳад (6→120 … 30→350)
                      const passDia =
                        dia === null && art && game.slug === "free-fire"
                          ? ffPassDia(p)
                          : null;
                      const pill = dia ?? passDia;
                      return {
                        id: p.id,
                        name: view.text,
                        price: p.price_tjs ?? 0,
                        currency: t("currency"),
                        icon: art,
                        iconAlt: view.text,
                        iconFallback: view.emoji ? (
                          <span aria-hidden="true">{view.emoji}</span>
                        ) : view.diamond ? (
                          <DiamondArt />
                        ) : (
                          <Ic icon={view.icon} size="sm" />
                        ),
                        badge: p.is_popular ? t("popular") : null,
                        pill:
                          pill !== null ? (
                            <span className="pk-pill-in">
                              <DiamondArt />
                              <span className="pk-pill-num">
                                {pill.toLocaleString("tj-TJ")}
                              </span>
                            </span>
                          ) : null,
                        bonus: view.bonus
                          ? `+${view.bonus.toLocaleString("tj-TJ")} ${t("bonus")}`
                          : null,
                        sub: view.sub ?? null,
                      };
                    })}
                  />
                )}
              </section>
            );
          })}
        </div>

        {/* ---------- ФАРМОИШИ ШУМО ----------
            📱 Мобилӣ (талаби соҳиб10.11.2026 «vaqte ki yagon chiro intixob
            nakardaast inro nishon nadihad … tanho in paydo shavad»): корт
            ТАНҲО ҳангоми кушодани форма (`selected && payStep="form"`)
            нишон дода мешавад → корти холии «Фармоиши шумо» (Ҳамагӣ 0)
            пайдо НАМЕШАВАД; бе интихоб ё дар browse → пинҳон (ҷои кортро
            навори пардохт мегирад). Дар десктоп ҳамеша нишон (класс
            танҳо max-[767px] = мобилӣ). */}
        <aside
          ref={payCardRef}
          className={`ck-col lg:sticky lg:top-[72px] min-w-0${
            selected && payStep === "form" ? "" : " max-[767px]:hidden"
          }`}
        >
          <div className="glass rounded-3xl p-4 sm:p-5">
            {/* Сарлавҳаи фармоиш */}
            <div className="flex items-center gap-2.5 mb-3.5">
              <span
                className="w-8 h-8 shrink-0 rounded-full bg-gradient-to-br from-brand-500 to-brand-700
                           text-white flex items-center justify-center
                           shadow-[0_8px_18px_-8px_rgba(37,99,235,0.95)]"
              >
                <Ic icon={ClipboardList} size="sm" />
              </span>
              <h3 className="font-extrabold text-slate-800 text-base sm:text-lg leading-tight">
                {t("yourOrder")}
              </h3>
            </div>

            {/* Маҳсулоти интихобшуда — product header: 64px + ном + «Free Fire»,
                БЕ tinted-box (талаби соҳиб). Бе emoji — fallback = иконка. */}
            {selected && selView ? (
              <div className="ck-ph" title={selected.name}>
                {productArt(game, selected) ? (
                  <img
                    src={productArt(game, selected) as string}
                    alt=""
                    aria-hidden
                    className="ck-ph-img"
                  />
                ) : (
                  <span className="ck-ph-fallback" aria-hidden>
                    <Ic icon={selView.icon} />
                  </span>
                )}
                <div className="ck-ph-text">
                  <p className="ck-ph-name">{selView.text}</p>
                  <p className="ck-ph-game">{game.name}</p>
                  {selView.sub && <p className="ck-ph-sub">{selView.sub}</p>}
                  {selView.bonus ? (
                    <p className="ck-ph-bonus">
                      +{selView.bonus.toLocaleString("tj-TJ")} {t("bonus")}
                    </p>
                  ) : null}
                  {/* 🔢 МИҚДОР ЗИЁДА (талаби соҳиб 09.12.2026: «2 бор = 220
                      алмос, 4 = 440 …»): «110 алмос» × 3 → «330 алмос».
                      Танҳо визуалӣ — ҳисоб/таҳвил дар backend
                      (`total = price × quantity`, `quantity` ба provider). */}
                  {qty > 1 && (() => {
                    const nm = (selView?.text || selected.name || "").trim();
                    const m = /^(\d[\d\s.,\u00A0]*)\s*(.*)$/.exec(nm);
                    const unit = m ? Number(m[1].replace(/[^\d]/g, "")) : 0;
                    const shown =
                      unit && m
                        ? `${(unit * qty).toLocaleString("tj-TJ")} ${m[2]}`.trim()
                        : `${qty} × ${nm}`;
                    return (
                      <p className="ck-ph-mult">
                        <span className="ck-ph-mult-x">× {qty}</span>
                        <span className="ck-ph-mult-total">{shown}</span>
                      </p>
                    );
                  })()}
                  {/* Номи пурра танҳо барои скринридер/тултип */}
                  <span className="sr-only">{selected.name}</span>
                </div>
              </div>
            ) : (
              <div className="ck-ph-empty">{t("chooseAmountHint")}</div>
            )}

            {/* 🆔 Player ID — соҳиб 21.11.2026: ID дар корти «Фармоиши шумо»
                ✅ 04.12.2026: бозии бе ID (`requires_player_id=false`) → майдон пинҳон */}
            {game.requires_player_id !== false && (
            <div className="mb-4">
              <PlayerIdInput
                value={playerId}
                saved={pidSaved}
                savedLabel={t("pidSaved")}
                onChange={(v) => {
                  setPlayerId(v);
                  try { window.localStorage.setItem(pidKey, v); } catch { /* бехатар */ }
                  flashPidSaved(v);
                }}
                inputMode={game.needs_text_id ? "text" : "numeric"}
                onPaste={async () => {
                  try {
                    const raw = (await navigator.clipboard.readText()).trim();
                    // Рақамӣ → танҳо рақамҳои clipboard; матнӣ (`needs_text_id`)
                    // → матни пурра
                    const text = game.needs_text_id ? raw : onlyDigits(raw);
                    if (text) {
                      setPlayerId(text);
                      try { window.localStorage.setItem(pidKey, text); } catch { /* бехатар */ }
                      flashPidSaved(text);
                    }
                  } catch {
                    // clipboard дастрас нест / иҷозат дода нашуд → хатогӣ
                    // НАМЕДИҲЕМ, танҳо input-ро интихоб мекунем (талаби соҳиб)
                    document.querySelector<HTMLInputElement>(".ck-pid-input")?.focus();
                  }
                }}
                onSearch={() => runLookup(uidValue)}
                searchDisabled={uidValue.length < 3}
                loading={nickLoading}
                label={t("playerId")}
                // 09.12.2026: бозии МАТНӢ (GrowID/Username/@username) →
                // ёрӣ набояд «Танҳо рақамҳо» гӯяд — хато сар мезад.
                helperText={t(
                  game.needs_text_id ? "pidHelperText" : "pidHelper",
                )}
                placeholder={
                  game.needs_text_id ? t("pidPlaceholderText") : t("pidPlaceholder")
                }
                result={
                  <>
                    {/* ✅ Ёфт шуд — корти сабз: ✓ + номи тозашуда + ID
                        + badge-и регион. Агар ном пас аз тозакунӣ беҳуда
                        шавад → иконкаи ҳушдор + матн, вале ID ва регион
                        ҲАМЧУНОН нишон дода мешаванд. */}
                    {/* ℹ️ 16.12.2026: бозии бе санҷиши ном — ҳеҷ API номро
                        бармегардонад → ба ҷои корти сурхи «ёфт нашуд»
                        (ва бастани тугма) паёми равшан + ID-и корбар. */}
                    {NAME_CHECK_OFF.has(game.slug) &&
                      playerId.trim().length >= 3 && (
                        <div className="ck-res ck-res-ok">
                          <Ic icon={CircleCheck} className="ck-res-ic" />
                          <span className="ck-res-main">
                            <span
                              className="ck-res-nick"
                              title={t("pidNameCheckOff")}
                            >
                              {t("pidNameCheckOff")}
                            </span>
                            <span className="ck-res-id">{playerId.trim()}</span>
                          </span>
                        </div>
                      )}
                    {nickLookup?.found && (() => {
                      const nm = sanitizePlayerName(nickLookup.nickname);
                      const rid = playerId.trim();
                      return (
                        <div className="ck-res ck-res-found">
                          <Ic
                            icon={nm ? CircleCheck : TriangleAlert}
                            className={`ck-res-ic${nm ? "" : " ck-res-ic--warn"}`}
                          />
                          <span className="ck-res-main">
                            <span className="ck-res-nick" title={nm || t("playerNameHidden")}>
                              {nm || t("playerNameHidden")}
                            </span>
                            {rid && <span className="ck-res-id">{rid}</span>}
                          </span>
                          {nickLookup.region && (
                            <span className="ck-res-badge">{nickLookup.region}</span>
                          )}
                        </div>
                      );
                    })()}
                    {/* ❌ Ёфт нашуд — корти сурх бо ✕ + матни ягона.
                        «Zone лозим» / «регион мувофиқ нест» / «лимит» →
                        ҳамчун зерсатр (муҳим аст, такрорӣ нест). */}
                    {nickLookup?.found === false && !nickLoading && playerId.trim().length >= 3 && (() => {
                      const msg = (nickLookup.message || "").trim();
                      const ok = /дуруст|✓/.test(msg);
                      const generic = !msg || /ёфт нашуд|не найден|topilmadi/i.test(msg);
                      if (ok) {
                        return (
                          <div className="ck-res ck-res-ok">
                            <Ic icon={CircleCheck} className="ck-res-ic" />
                            <span className="ck-res-main">
                              <span className="ck-res-nick" title={msg}>{msg}</span>
                            </span>
                          </div>
                        );
                      }
                      return (
                        <div className="ck-res ck-res-bad">
                          <Ic icon={X} className="ck-res-ic" />
                          <span className="ck-res-main">
                            <span className="ck-res-nick">{t("playerNotFound")}</span>
                            {!generic && <span className="ck-res-id" title={msg}>{msg}</span>}
                          </span>
                        </div>
                      );
                    })()}
                  </>
                }
              >
                {/* 🎮 Зона/Server ID — талаби воқеии MLBB (FireLoot ҳам мепурсад) */}
                {game.needs_zone && (
                  <div className="mt-3">
                    <label className="label" htmlFor="zone-input">
                      {t("zoneId")} <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="zone-input"
                      className="input font-mono"
                      inputMode="numeric"
                      placeholder={t("zonePh")}
                      value={zone}
                      onChange={(e) => setZone(e.target.value)}
                    />
                  </div>
                )}
              </PlayerIdInput>
            </div>
            )}

            {/* 🔢 МИҚДОР — ЯГОНА ҷо дар саросари барнома
                (талаби соҳиб08.12.2026: «- n + tanha dar vaqte … dar haminjo
                … dar 1k joi az onjoi ho nest kun»): дар корти «Фармоиши
                шумо», бевосита пеш аз пардохт — ҳам «DC Wallet» ҳам «Аз
                баланс». 1..10 (талаби соҳиб 09.12.2026) · Ҳамагӣ = НАРХ × N. */}
            {selected && (
              <div className="ck-qty-row">
                <span className="ck-qty-row-label">{t("qtyLabel")}</span>
                <div
                  className="ck-qty"
                  role="group"
                  aria-label={`${t("qtyLabel")} — ${selected.name}`}
                >
                  <button
                    type="button"
                    className="ck-qty-btn"
                    aria-label={`${t("qtyLabel")} −`}
                    title={`${t("qtyLabel")} −`}
                    disabled={qty <= 1}
                    onClick={() => setQtyFor(selected.id, qty - 1)}
                  >
                    −
                  </button>
                  <span className="ck-qty-n" aria-live="polite">{qty}</span>
                  <button
                    type="button"
                    className="ck-qty-btn"
                    aria-label={`${t("qtyLabel")} +`}
                    title={`${t("qtyLabel")} +`}
                    disabled={qty >= 10}
                    onClick={() => setQtyFor(selected.id, qty + 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            {/* Хулосаи нарх — «Нарх» + «Ҳамагӣ» (24px primary). Сатри «Баланс»
                аз ин ҷо БАРДОШТА шуд → ҳоло дар корти пардохти «Аз баланс». */}
            <PriceSummary
              price={price}
              total={total}
              qty={qty}
              currency={t("currency")}
              priceLabel={t("price")}
              totalLabel={t("total")}
            />

            {/* Талаби соҳиб (09.12.2026): «дар ҳамин ҷо баннер-и кортҳоро
                нест кун — инҳоро: DC ва баланс» → ҲАРДУ корти пардохт пурра
                ҲАЗФ шуд. Пардохт ҳамеша аз баланс аст (`method="balance"`);
                тугмаи «Пардохт аз баланс» + огоҳиномаи камбудии баланс
                ҳамчунон кор мекунанд.
                НОҲАМВОРӢ: бе логин тугма КОШТА мемонад → клик → хатогии
                кӯҳнаи `loginForBalance` (на тугмаи хомӯш бе сабаб). */}

            {/* Огоҳиномаи баланс */}
            {method === "balance" && user && total > 0 && !canUseBalance && (
              <div className="mb-4 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800 flex items-start gap-2">
                <Ic icon={TriangleAlert} className="text-amber-500 mt-0.5" />
                <span>
                  {t("insufficientBalance")} — {t("currentBalance")}: {balance.toLocaleString("tj-TJ")} /{" "}
                  {t("total")}: {total.toLocaleString("tj-TJ")} {t("currency")}
                </span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-start gap-2"
              >
                <Ic icon={TriangleAlert} className="text-rose-500 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <ConfirmButton
              onClick={submit}
              disabled={
                !selected ||
                !pidValid ||
                // ✅ 09.12.2026 (талаби соҳиб): то бозигар ЁФТ шудааст →
                //    хомӯш + ёрӣ «Аввал Player ID-ро санҷед»
                !pidFound ||
                // Баланс: танҳо ҳангоми логин будан ва набудани маблағ →
                // хомӯш; бе логин → кушода (хатогии `loginForBalance`)
                (method === "balance" && !!user && !canUseBalance)
              }
              loading={loading}
              success={paid}
              label={method === "balance" ? t("payFromBalance") : t("pay")}
              loadingLabel={t("loading")}
              successLabel={`${t("orderAccepted")} ✓`}
              hint={t("pidCheckFirst")}
              hintShow={!pidFound && !!selected}
            />

            {/* 16.11.2026 (талаби соҳиб — скриншотҳо [1][2]: «chand pardoxt
                meshavad ku haminro nishon nadihad») — рақами «N сомонӣ» АЗ
                ТУГМАИ пардохт БАРДОШТА шуд: маблағ дар «Хамагӣ» менависад;
                тугма танҳо матн (мисли навори browse-и 10.11.2026, ки нарх
                он ҷо ҳам набуд). */}

            {/*10.11.2026 (talabi соҳиб — скриншот): падпаи secureNote дар ин
                ҷо НАШАВАД — дар ҷараёни пардохти алмос нодаркор аст; тугмаи
                пардохт охирин элемент мемонад (сабти Home.tsx даст назадааст). */}
          </div>
        </aside>
      </div>

      {/* 📱10.11.2026 (talabi соҳиб — скриншотҳо [1][2] — ивази мантиқи давр):
          (1) навор ТАНҲО «Пардохт кардан» — НАРХ дар навор НЕСТ;
          (2) корти «Фармоиши шумо» дар мобилӣ то зер кардани навор нишон
          НАМЕШАВАД → навор зер → корт пайдо мешавад ва ба он мебарад.
          Навор ҳоло submit НАМЕКУНАД — танҳо `payStep="form"` + скролл;
          пардохт ва ҳама санҷишҳо (Player ID/зона/баланс) аз тугмаи форма.
          Баъди сохтани фармоиш GameDetail ба `/order/:id` мегузарад → ин
          блок нопаид → BottomNav барқарор («баъд пардохт пок шавад»).
          Танҳо мобилӣ (md:hidden); дар десктоп корт ҳамеша нишон. */}
      {selected && payStep === "browse" && (
        <div className="md:hidden fixed bottom-3 inset-x-3 z-[55] max-w-md mx-auto">
          <button
            onClick={() => {
              setPayStep("form");
              // Корт пас аз render пайдо мешавад → ба он мебарем
              window.setTimeout(() => {
                payCardRef.current?.scrollIntoView({
                  behavior: "smooth",
                  block: "start",
                });
              }, 100);
            }}
            disabled={loading}
            className="btn-primary w-full rounded-2xl py-4 shadow-[0_16px_34px_-14px_rgba(37,99,235,0.95)] transition-transform active:scale-[0.99]"
          >
            {loading ? (
              <span className="inline-flex items-center justify-center gap-2">
                <Ic icon={Loader2} className="animate-spin" /> {t("loading")}
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 text-base font-semibold">
                <Ic icon={Lock} />
                {t("pay")}
              </span>
            )}
          </button>
        </div>
      )}

      {/* 🏦 Интихоби банк — танҳо барои пардохти DC */}
      {showBank && (
        <BankPicker
          price={total}
          loading={loading}
          onConfirm={async () => {
            const ok = await createOrder();
            // Агар хато шуд → модалка мепӯшад, хато дар корт нишон дода мешавад
            if (!ok) setShowBank(false);
          }}
          onClose={() => setShowBank(false)}
        />
      )}
    </>
  );
}
