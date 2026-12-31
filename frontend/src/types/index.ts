/** Типҳои муштарак барои API ва UI */
export type Lang = "tj" | "ru" | "en" | "uz";

export interface Product {
  id: number;
  name: string;
  price_tjs: number;
  amount: number;
  is_popular?: boolean;
  is_active?: boolean;
  /** 🌍 Минтақа (FireLoot): "CIS", "BANGLADESH" …; "" = барои ҳама */
  region?: string;
  /** 🔥 sku дар каталоги FireLoot (барои намоиши $) */
  sku?: string | null;
  /** 💲 Нархи харид (TJS) — 0 = ворид нашудааст */
  cost_tjs?: number | null;
  /** 🎯 Провайдери иҷро: "" = FireLoot, "leakstudio" = Leak Studio BD */
  provider?: string;
  /** 🎯 Навъи маҳсулоти Leak Studio: likes | auto_likes | diamonds | levelup | indonesia */
  ls_kind?: string;
  /** 👥 Шумораи харидорон (танҳо дар ҷавоби admin/games/{slug}/full) */
  buyers_count?: number;
}

/** Ҳолати пайвасти таъминкунанда барои панели админ. Калиди API ҳеҷ гоҳ баргардонда намешавад. */
export interface ProviderHealth {
  id: string;
  name: string;
  configured: boolean;
  enabled: boolean;
  probe?: "not_run" | "ok" | "error";
  reason?: string | null;
  updated_at?: string | null;
}

export interface SupplierGameSummary {
  id: number;
  slug: string;
  name: string;
  emoji?: string;
  image_url?: string | null;
  is_active: boolean;
  products_count: number;
  provider_counts: Record<string, number>;
  active_provider_counts: Record<string, number>;
  providers: string[];
  primary_provider?: string | null;
}

export interface SupplierOverview {
  checked_at: string;
  suppliers: Array<{
    id: string;
    name: string;
    enabled?: boolean;
    game_count: number;
    product_count: number;
    games: SupplierGameSummary[];
  }>;
  games_without_supplier: SupplierGameSummary[];
}

export interface SupplierSource {
  provider: string;
  name: string;
  priority: number;
  enabled: boolean;
  product_count: number;
  configured: boolean;
}

export interface SupplierSources {
  game_id: number;
  slug: string;
  primary_provider: string | null;
  sources: SupplierSource[];
}

/** 💰 Нархи корбар: НАРХИ КӯҲНА (умумӣ) + НАРХИ ШАХСӢ (админ таъин кардааст) */
export interface UserPriceItem {
  product_id: number;
  game_id: number;
  game_slug: string;
  game_name: string;
  game_image_url?: string | null;
  name: string;
  amount: number;
  base_price_tjs: number;
  /** null = ҳамон нархи кӯҳна */
  custom_price_tjs: number | null;
}

/** 🔥 Баланси ҳисоби FireLoot (воқеӣ аз API партнёрӣ) */
export interface FirelootBalance {
  balance: string | null;
  currency: string;
  telegram_active: boolean;
  stars_balance: string | null;
}

/** 💠 Баланси ҳисоби ALU (aluu.in) — воқеӣ аз API партнёрӣ */
export interface AluBalance {
  balance: string | number | null;
  currency: string;
}

/** 💠 Як бозӣ дар ҷадвали фоида/зарари ALU */
export interface AluSummaryGame {
  slug: string;
  name: string;
  products: number;
  sell_tjs: number;
  cost_tjs: number;
  profit_tjs: number;
  margin: number;
}

/** 💠 Ҳисоби умумии фоида/зарари бозиҳои ALU (аз DB, пас аз fill-alu-costs) */
export interface AluSummary {
  games: AluSummaryGame[];
  totals: {
    games: number;
    products: number;
    sell_tjs: number;
    cost_tjs: number;
    profit_tjs: number;
    margin: number;
  };
  synced_games: number;
}

/** 💠 Як маҳсулот: нархи ALU ($) vs мо (TJS) = фоида/зарар */
export interface AluPriceRow {
  sku: string;
  name: string;
  in_shop: boolean;
  price_tjs: number;
  alu_usd: number | null;
  cost_tjs: number | null;
  profit_tjs: number | null;
  margin: number | null;
  stock: string;
}

/** 💠 Нархи зиндаи ALU ($) барои як бозӣ + фоида/зарар */
export interface AluPrices {
  game: string;
  rate: number;
  currency: string;
  rows: AluPriceRow[];
  totals: {
    sell_tjs: number;
    cost_tjs: number;
    profit_tjs: number;
    margin: number;
  };
}

/** 💠 Омори каталоги ALU барои панели админ */
export interface AluSyncStats {
  products_total: number;
  products_alu: number;
  games_alu: number;
  without_cost: number;
  never_synced: number;
}

/** 💠 Танзимоти синхрони худкори ALU (курсҳо, реҷаи нарх, ҷадвал) */
export interface AluSyncSettings {
  cost_rate: number;
  retail_rate: number;
  markup_percent: number;
  markup_fixed: number;
  pricing_mode: "preserve" | "rate" | "markup";
  auto_sync_hours: number;
  add_new_packs: boolean;
  updated_at: string | null;
  stats: AluSyncStats;
}

/** 💠 Охирин натиҷаи синхрон (аз GET /status → last_sync) */
export interface AluSyncResult {
  running: boolean;
  ok?: boolean;
  actor?: string;
  error?: string;
  products?: number;
  prices_updated?: number;
  costs_updated?: number;
  packs_added?: number;
  missing?: number;
  failed_games?: number;
  seconds?: number;
  started_at?: string;
  finished_at?: string;
  [key: string]: unknown;
}

/** 💠 Вазъи пурраи интеграсияи ALU */
export interface AluStatus {
  api_configured: boolean;
  webhook_configured: boolean;
  webhook_url: string;
  blockers: string[];
  warnings: string[];
  sync_running: boolean;
  last_sync: AluSyncResult;
  stats: AluSyncStats;
}

/** 💠 Ҷавоби тугмаи «Синхрони фаврӣ» */
export interface AluSyncStart {
  started: boolean;
  message?: string;
  error?: string;
  last_sync?: AluSyncResult;
}

/** Як элементи каталоги воқеӣ + нархи мо (пайваст аз рӯи sku) */
export interface FirelootItem {
  sku: string;
  name: string;
  category: string;
  region: string;
  game: string;
  usd: number;
  tjs: number | null;
  rate: number | null;
}

export interface FirelootCatalog {
  items: FirelootItem[];
  total: number;
  matched: number;
  manual: number;
}

/** Каталоги Toplane B2B барои панели админ (маълумоти хонданӣ). */
export interface ToplaneCatalogItem {
  id: string;
  kind: string;
  title: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  iconUrl?: string | null;
  regionCount?: number;
  fromPriceTjs?: number | null;
}

export interface ToplaneOffer {
  offerId: string;
  title: string;
  priceUsd?: number | null;
  priceTjs?: number | null;
  imageUrl?: string | null;
}

export interface ToplaneCategory {
  id: string;
  kind: string;
  title: string;
  fields: Array<{ key: string; label?: string; type?: string; options?: unknown }>;
  idCheckField?: string | null;
  imageUrl?: string | null;
  iconUrl?: string | null;
  offers: ToplaneOffer[];
  starsCustom?: { min: number; max: number; quote?: unknown } | null;
}

/** 🎯 Бастаи воқеии Leak Studio BD (нархи BDT — воқеӣ аз API, 20.11.2026) */
export interface LeakstudioPackage {
  id?: number | string;
  name?: string;
  display_name?: string;
  code?: string;
  likes?: number;
  days?: number;
  likes_per_day?: number;
  price?: number | string;
  price_per_like?: number | string;
  currency?: string;
  server?: string;
}

export interface LeakstudioPackages {
  configured: boolean;
  /** kind (likes | auto_likes | diamonds | levelup | indonesia) → бастаҳо */
  packages: Record<string, LeakstudioPackage[]>;
  /** як хатои навъ (масалан 522) → код; боқимонда кор мекунанд */
  errors?: Record<string, string>;
}

export interface Game {
  id: number;
  slug: string;
  name: string;
  /** Нишонаи манбаи ҷудогонаи каталог, бе тағйири номи аслии бозӣ. */
  catalog_label?: string | null;
  /** Манбаъҳои маҳсулот барои панели админ; дар мизоҷ нишон дода намешавад. */
  catalog_sources?: string[];
  emoji: string;
  currency: string;
  requires_player_id: boolean;
  player_id_label: string;
  image_url?: string | null;
  /** Фазои дохилӣ барои лого (px) */
  image_pad?: number;
  products?: Product[];
  /** 📊 Барои промо-картоҳои саҳифаи асосӣ */
  min_price_tjs?: number | null;
  products_count?: number;
  is_popular?: boolean;
  /** Шумораи фармоишҳои бо муваффақият расонидашуда. */
  delivered_count?: number;
  regions_count?: number;
  /** 🌍 Минтақаҳои каталоги FireLoot (зиёда аз 1 → интихоб дар саҳифа) */
  regions?: string[];
  /** 🎮 Бозӣ Zone/Server ID талаб мекунад (MLBB) */
  needs_zone?: boolean;
  /** ✅ Бозии бо МАТНӢ (GrowID / Minecraft Username / Roblox / @username) — на рақам */
  needs_text_id?: boolean;
  /** 🔴 Соҳиб 03.12.2026 — фаъол/хомӯш. `false` → бозӣ аз сайт пинҳон. */
  is_active?: boolean;
  /**
   * 🖼️ Thumbnail-и ҳамон-маҳаллӣ (144/288 WebP) аз API.
   * Пеш 159 расм аз `aluu.in` бо PNG-ҳои пурра (то 530 KB барои айкони
   * 72px, 38.48 MB дар ҷамъ) меомаданд → ҳоло 93% хурдтар.
   */
  thumb?: string | null;
  /** `srcSet` тайёр барои `<img>`: `/thumbs/x-144.webp 144w, /thumbs/x-288.webp 288w` */
  thumb_srcset?: string | null;
}

export type OrderStatus =
  | "pending"
  | "checking"
  | "paid"
  | "delivered"
  | "failed"
  | "refunded"
  | "cancelled";

export interface Order {
  id: number;
  status: OrderStatus;
  amount_tjs: number;
  player_id: string;
  /** 🏷️ Ник-и снепшот (ҳангоми фармоиш) */
  player_nickname?: string | null;
  /** 🌍 Минтақаи интихобшуда (CIS / BRAZIL / MLBB RUSSIA …) */
  region?: string;
  payment_method: string;
  dc_payment_url?: string | null;
  created_at: string;
  game_name?: string;
  /** 🎮 Слаг + логотипи бозӣ — барои иконка дар корти фармоиш */
  game_slug?: string;
  image_url?: string | null;
  product_name?: string;
  /** 🧾 Чеки пардохт (расм/матн) аз корбар */
  receipt_file?: string | null;
  receipt_text?: string | null;
  /** 💳 Маълумоти пардохти берунӣ */
  payment_link?: string | null;
  payment_card?: string | null;
  payment_phone?: string | null;
}

export interface PaymentInit {
  order_id: number;
  status: OrderStatus;
  payment_url?: string | null;
  invoice_id?: string | null;
  amount_tjs: number;
  message: string;
  /** 🎫 Токени дастрасӣ барои мизоҷи бе вуруд */
  access_token?: string | null;
}

export interface User {
  id: number;
  phone?: string | null;
  email?: string | null;
  email_verified?: boolean;
  username?: string | null;
  full_name?: string | null;
  language: Lang;
  is_admin: boolean;
  /** 💰 Баланси ҷорӣ бо сомонӣ */
  balance: number;
  created_at: string;
}

export interface BalanceInfo {
  user_id: number;
  balance: number;
}

export type TxKind = "credit" | "debit" | "refund" | "bonus";

export interface BalanceTx {
  id: number;
  user_id: number;
  admin_id?: number | null;
  kind: TxKind;
  amount: number;
  balance_after: number;
  reason?: string | null;
  order_id?: number | null;
  created_at: string;
  admin_name?: string | null;
}

/** 🎁 Сатҳи бонуси рӯзона (админ танзим мекунад) */
export interface BonusTier {
  id: number;
  threshold_amount: number;
  bonus_amount: number;
  is_active: boolean;
  sort_order?: number | null;
  created_at: string;
}

/** 🎁 Як сатҳ дар корти корбар (GET /api/bonus/today) */
export interface BonusTierInfo {
  id: number;
  threshold: number;
  bonus: number;
  reached: boolean;
  claimed: boolean;
  remaining: number;
}

/** 🎁 Бонуси имрӯза: ҷамъи харид + сатҳҳо + вақти барқарорсозӣ */
export interface BonusProgressTier { min: number; bonus: number }
export interface BonusProgress { dayTotal?: number; day_total?: number; dayTotalDiram?: number; bonus?: number; bonusDiram?: number; threshold?: number; threshold_diram?: number; bonus_threshold_diram?: number; percent?: number; bonus_percent?: number; toppedUp: number; topped_up?: number; totalBonus?: number; total_bonus?: number; days?: number; currency?: string; tiers: BonusProgressTier[] }

export interface BonusToday {
  spent_today: number;
  resets_at: string;
  tiers: BonusTierInfo[];
}

/** 🎁 Як сабти таърихи бонус (GET /api/bonus/history) */
export interface BonusHistoryItem {
  date: string;
  threshold: number;
  amount: number;
}

/** 🎁 Сатҳи бонуси ПУР КАРДАН (Top-up Bonus) — 100→10, 300→30, 500→50 */
export interface TopupBonusTier {
  id: number;
  min_amount: number;
  bonus_amount: number;
  is_active: boolean;
  sort_order: number;
}

/** 🎁 Сатҳҳои фаъол барои фронт */
export interface TopupBonusTiers {
  enabled: boolean;
  calc_mode: "highest" | "exact";
  tiers: TopupBonusTier[];
  /** 💰 Маблағҳои зуд (chips) аз танзими админ — default [10,20,50,100,300,500] */
  quick_amounts: number[];
}

/** 🎁 Пешниҳоди бонус барои як маблағ — сервер ҳисоб мекунад */
export interface TopupBonusPreview {
  amount: number;
  enabled: boolean;
  tier_id: number | null;
  bonus: number;
  total: number;
}

/** 🎁 Як сабти дафтарии бонуси пур кардан */
export interface TopupBonusGrant {
  id: number;
  user_id: number;
  balance_request_id: number;
  topup_amount: number;
  bonus_amount: number;
  balance_after: number;
  status: "credited" | "reversed";
  created_at: string | null;
  reversed_at?: string | null;
  user_label?: string;
}

/** 🎁 Таърихи бонусҳо бо саҳифабандӣ */
export interface TopupBonusHistory {
  items: TopupBonusGrant[];
  total: number;
  limit: number;
  offset: number;
}

/** 🎁 Танзимоти бонуси пур кардан (админ) */
export interface TopupBonusSettings {
  enabled: boolean;
  calc_mode: "highest" | "exact";
  first_topup_only: boolean;
  daily_limit: number | null;
  monthly_limit: number | null;
  min_wager: number | null;
  promo_start: string | null;
  promo_end: string | null;
  reverse_on_refund: boolean;
  summary_days: number;
  quick_amounts: number[];
}

/** 📊 3-рӯзи пур кардан (tracker): {days, total_amount, total_bonus, series} */
export interface TopupBonusSummaryDay {
  index: number;
  label: string;
  amount: number;
  bonus: number;
  count: number;
  topped_up: boolean;
}

/** 📊 Ҷамъбаи 3-рӯзи пур кардан (GET /api/topup-bonus/summary?days=3) */
export interface TopupBonusSummary {
  days: number;
  total_amount: number;
  total_bonus: number;
  series: TopupBonusSummaryDay[];
}

/** 📊 Омори бонуси пур кардан */
export interface TopupBonusStats {
  grants_count: number;
  bonus_paid: number;
  topups_amount: number;
  topups_count: number;
  by_day: { day: string; count: number; amount: number }[];
}

/** 🪙 Як сатри таърихи тангаҳо (Pers Coins) */
export interface CoinTx {
  id: number;
  kind: string;
  amount: number;
  coins_after: number;
  reason?: string | null;
  created_at: string;
}

/** 🪙 Тангаҳои корбар + қоидаҳои ҳисоб (аз backend) */
export interface CoinsInfo {
  coins: number;
  coins_per_tjs: number;
  exchange_rate: number;
  min_exchange: number;
  referral_code: string;
  referred_count: number;
  /** 🔗 Ҳар 2 даъватшуда = N танга (аз backend) */
  referral_pair_coins: number;
  history: CoinTx[];
}

/** 🪙 Натиҷаи ивази танга ба баланс */
export interface CoinsExchange {
  coins: number;
  balance: number;
  credited_tjs: number;
  spent_coins: number;
}

/** ⚽ Катори ҷадвали душвории Пеналти */
export interface PenaltyTier {
  min_bet: string;
  max_bet: string;
  win_prob: number;
  /** Холи бошад → кэффициенти modes */
  coefficient: string | null;
}

/** ⚽ Маълумоти оммавии бозии Пеналти */
export interface PenaltyConfig {
  enabled: boolean;
  min_bet: string;
  max_bet: string;
  zones: number;
  modes: string[];
  mode_coefficients: Record<string, string>;
  tiers: PenaltyTier[];
}

/** ⚽ Натиҷаи як даври Пеналти */
export interface PenaltyPlayResult {
  round_id: number;
  mode: "shoot" | "defend";
  result: "win" | "loss";
  goal: boolean;
  zone: number;
  bot_zone: number;
  bet: string;
  coefficient: string;
  payout: string;
  balance: number;
  outcome?: "goal" | "saved" | "miss" | null;
  miss_reason?: "wide" | "over" | "post" | "bar" | null;
  ball?: { x: number; y: number } | null;
  keeper?: { x: number; y: number } | null;
  speed_level?: "green" | "yellow" | "red" | number | null;
}

/** ⚽ Даври таърих */
export interface PenaltyRoundRow {
  id: number;
  mode: string;
  result: string;
  bet: string;
  zone: number;
  bot_zone: number;
  coefficient: string;
  payout: string;
  created_at: string;
}

/** 🤺 Лагги ҳалшудаи дуэл (пас аз интихоби ҳарду) */
export interface DuelKick {
  round_num: number;
  shooter_id: number;
  defender_id: number;
  aim_x: number;
  aim_y: number;
  power: number;
  dive_x: number;
  dive_y: number;
  result: "goal" | "saved" | "wide" | "over" | "post" | "bar";
  goal: boolean;
  decided_at: string | null;
}

/** 🤺 Ҳолати дуэл барои як бозигар (polling 1 с) */
export interface DuelState {
  duel_id: number;
  status: "created" | "active" | "finished" | "expired";
  invite_code: string | null;
  stake_tjs: string;
  player_a_id: number;
  player_b_id: number | null;
  kicks_taken: number;
  round_num: number;
  sudden_death: boolean;
  score: { a: number; b: number };
  shooter_id: number | null;
  defender_id: number | null;
  my_role: "shooter" | "defender" | null;
  my_choice_submitted: boolean;
  opponent_choice_submitted: boolean;
  my_choice: {
    aim_x?: number;
    aim_y?: number;
    power?: number;
    dive_x?: number;
    dive_y?: number;
  } | null;
  deadline: string | null;
  last_kick: DuelKick | null;
  winner_id: number | null;
  finished: boolean;
  payout_paid: boolean;
  forfeit?: {
    forfeit: boolean;
    loser_id: number;
    winner_id: number;
    pot: string;
    commission: string;
    payout: string;
  } | null;
}

/** 🤺 Ҷавоби тарк кардан / бекоркунӣ / пардохт */
export interface DuelResult {
  cancelled: boolean;
  forfeit: boolean;
  loser_id: number | null;
  already_paid: boolean;
  winner_id: number | null;
  pot: string;
  commission: string;
  payout: string;
}

export interface AdminUser {
  id: number;
  phone?: string | null;
  username?: string | null;
  full_name?: string | null;
  language: Lang;
  is_admin: boolean;
  balance: number;
  orders_count: number;
  /** 🎁 Ҷамъи бонусҳои пур кардани гирифта */
  total_bonus: number;
  created_at: string;
}

import {
  Ban,
  CircleCheck,
  CircleX,
  Clock,
  Gamepad2,
  Gift,
  Minus,
  Plus,
  ReceiptText,
  Undo2,
  type LucideIcon,
} from "lucide-react";

/** Усули пардохт */
export type PaymentMethodType = "dc_wallet" | "balance";

/** Нишонаҳои тағйироти баланс — иконкаи касбӣ (Lucide), на emoji */
export const TX_META: Record<
  TxKind,
  { cls: string; icon: LucideIcon; key: string }
> = {
  credit: { cls: "bg-emerald-100 text-emerald-800", icon: Plus, key: "credit" },
  debit: { cls: "bg-rose-100 text-rose-800", icon: Minus, key: "debit" },
  refund: { cls: "bg-sky-100 text-sky-800", icon: Undo2, key: "refund" },
  bonus: { cls: "bg-violet-100 text-violet-800", icon: Gift, key: "bonus" },
};

/** ⭐ Отзиви воқеӣ (танҳо тасдиқшуда нишон дода мешавад) */
export interface Review {
  id: number;
  author_name: string;
  rating: number;
  text: string;
  created_at: string;
}

export interface ReviewSummary {
  rating_avg: number;
  reviews_total: number;
  can_review: boolean;
  my_review_id: number | null;
}

/** Маълумоти админ барои санҷиши отзывҳо */
export interface AdminReview {
  id: number;
  author_name: string;
  rating: number;
  text: string;
  is_approved: boolean;
  order_id: number | null;
  created_at: string | null;
}

export interface AdminReviewList {
  rating_avg: number;
  reviews_total: number;
  pending: number;
  items: AdminReview[];
}

export interface AdminStats {
  orders_total: number;
  orders_today: number;
  orders_pending: number;
  orders_paid: number;
  orders_delivered: number;
  orders_failed: number;
  revenue_total_tjs: number;
  revenue_today_tjs: number;
  users_total: number;
  games_active: number;
}

/** 🔍 Кодҳои махфияши фармоиш (админ — тафсилот) */
export interface OrderDetail {
  id: number;
  player_nickname?: string | null;
  quantity: number;
  /** 🔥 Истиноди FireLoot: '' | 'WIP' | 'ref:<id>' | 'ERR:<code>' */
  fl_ref: string;
  transaction_id?: string | null;
  dc_invoice_id?: string | null;
  language: string;
  payment_method: string;
  created_at?: string | null;
  updated_at?: string | null;
}

/** 💲 Фоида = даромад − нархи харид (админ) */
export interface ProfitStats {
  profit_total_tjs: number;
  profit_today_tjs: number;
  revenue_costed_tjs: number;
  costed_orders: number;
  uncosted_revenue_tjs: number;
  costed_products: number;
}

/** 📊 Нуқтаи чарт: «14:00» (имрӯз) ё «05.12» (рӯз) */
export interface DailyPoint {
  label: string;
  revenue_tjs: number;
  cost_tjs: number;
  profit_tjs: number;
  orders: number;
}

/** 📊 Омори давра — Имрӯз | Ҳафта | Моҳ | Ҳама */
export interface StatsOverview {
  period: string;
  profit_tjs: number;
  revenue_tjs: number;
  cost_tjs: number;
  orders: number;
  paid_orders: number;
  new_users: number;
  avg_profit_per_order_tjs: number;
  uncosted_revenue_tjs: number;
  granularity: "hour" | "day";
  daily: DailyPoint[];
}

/** 🔑 Коди даъват + вазъияти пароли корбар (админ; пароли аслӣ НОМУМКИН) */
export interface UserSecret {
  id: number;
  referral_code: string;
  has_password: boolean;
}

/** Рангҳои статус + иконкаи касбӣ + калиди тарҷума */
export const STATUS_META: Record<
  OrderStatus,
  { icon: LucideIcon; cls: string; key: string }
> = {
  pending: { icon: Clock, cls: "bg-amber-100 text-amber-800", key: "waitingPayment" },
  checking: { icon: ReceiptText, cls: "bg-indigo-100 text-indigo-800", key: "checkingReceipt" },
  paid: { icon: CircleCheck, cls: "bg-emerald-100 text-emerald-800", key: "paid" },
  delivered: { icon: Gamepad2, cls: "bg-sky-100 text-sky-800", key: "delivered" },
  failed: { icon: CircleX, cls: "bg-rose-100 text-rose-800", key: "failed" },
  refunded: { icon: Undo2, cls: "bg-slate-100 text-slate-700", key: "refunded" },
  cancelled: { icon: Ban, cls: "bg-slate-100 text-slate-600", key: "cancelled" },
};

/** 🔍 Натиҷаи логини Player ID */
export interface PlayerLookupResponse {
  found: boolean;
  uid: string;
  game: string;
  nickname: string;
  region: string;
  message: string;
}

// ========================== 💳 ДАРХОСТИ ПУР КАРДАНИ БАЛАНС ==========================
/** Дархости корбар: миқдор + чек → тасдиқи админ */
export interface Topup {
  id: number;
  amount_tjs: number;
  status: "awaiting_receipt" | "pending" | "approved" | "rejected" | "reverted" | "expired";
  receipt_file: string | null;
  receipt_deadline: string | null;
  dc_ref: string | null;
  dc_payment_url: string | null;
  created_at: string;
  decided_at: string | null;
}

/** Ҷавоби омодасозии пардохт: линки DC City + мӯҳлати чек */
export interface TopupPrepare {
  id: number;
  amount_tjs: number;
  payment_url: string;
  receipt_deadline: string;
}

/** Дархост барои админ + маълумоти корбар */
export interface AdminTopup extends Topup {
  user_id: number | null;
  user_phone: string | null;
  user_name: string | null;
}

// ========================== 🕵️ ТАФСИЛОТИ АДМИН ==========================
/** ⚽ Як хариди корбар дар корти кушодашуда */
export interface UserPurchase {
  id: number;
  product_name: string;
  game_name: string;
  price_tjs: number;
  created_at: string;
  status: string;
}

/** 📍 Манбаи омадани корбар (IP пинҳон) */
export interface TrafficInfo {
  referral_code: string | null;
  channel: string;
  country: string | null;
  city: string | null;
  device: string | null;
  browser: string | null;
  ip_masked: string | null;
  created_at: string | null;
}

/** 🧾 Маълумоти кушодашудаи корбар */
export interface UserDetails {
  total_sum_tjs: number;
  purchases_total: number;
  purchases: UserPurchase[];
  traffic: TrafficInfo | null;
}

/** 👤 Харидори маҳсулот */
export interface ProductBuyer {
  user_id: number;
  name: string;
  phone_masked: string;
  /** 🔓 Танҳо барои админ (endpoint ҳифзшуда) */
  phone?: string | null;
  created_at: string;
  price_tjs: number;
  status: string;
}

export interface ProductBuyers {
  buyers_total: number;
  buyers: ProductBuyer[];
}

/** 🚫 Кӯшиши басташудаи вуруд */
export interface LoginBlock {
  id: number;
  phone_masked: string;
  ip_masked: string;
  endpoint: string;
  retry_after: number;
  created_at: string;
}

/** 🎁 Омори бонуси рӯзонаи харид — GET /api/bonus/overview */
export interface BonusOverviewTier {
  id: number;
  /** reach = threshold_amount (app); ҳеҷ reach_amount нест */
  reach: number | string;
  threshold_amount: number | string;
  bonus: number | string;
  bonus_amount: number | string;
  reached: boolean;
  granted: boolean;
  claimed: boolean;
  remaining: number | string;
}
export interface BonusOverview {
  todayTotal: number | string;
  today_total?: number | string;
  spent_today?: number | string;
  tiers: BonusOverviewTier[];
  nextTier: BonusOverviewTier | null;
  next_tier?: BonusOverviewTier | null;
  bonusEarnedToday: number | string;
  bonus_earned_today?: number | string;
  resets_at: string;
  kind: string; // "bonus" (на "daily_bonus")
}

// ========================== ❄️ ЗИМИСТОН ==========================
/** Шиддати барф — танҳо ин се арзиш аз ҷониби сервер иҷозат дода мешавад */
export type SnowIntensity = "low" | "medium" | "high";
/** Андозаи зарраи барф */
export type SnowSize = "small" | "medium" | "large";
/** Суръати афтодани барф */
export type SnowSpeed = "slow" | "medium" | "fast";

/**
 * Танзимоти мавзӯи зимистон — АЗ СЕРВЕР (`GET /api/public/theme`).
 *
 * `enabled`     = ҲАҚИҚИИ ҳозира (админ фаъол кардааст ВА санаҳо иҷозат
 *                медиҳанд) → танҳо ин майдон canvas-ро фурӯзон мекунад.
 * `configured`  = он чизе ки админ гузоштааст.
 * Ҳамаи инҳо ороишӣ ҳастанд — ҳеҷ маълумоти шахсӣ дар он нест.
 */
export interface WinterTheme {
  enabled: boolean;
  configured: boolean;
  snowIntensity: SnowIntensity;
  snowSize: SnowSize;
  snowSpeed: SnowSpeed;
  /** Шохаи барф дар кортҳои маҳсулот */
  snowCaps: boolean;
  /** Шохаи барф дар плиткаҳои бозӣ (ҳар як алоҳида) */
  tileCaps: boolean;
  /** ❄️ Шохаи барф дар ТУГМАҳо ва чип/табҳо (зимистон-2) */
  buttonCaps: boolean;
  /** 🧊 Лёд ва иней дар ПАНЕЛҳо: шохаи панел, инейи карточкаҳо,
   *  сосульки зери сарлавҳаҳо, «замёрзшее стекло» (зимистон-2) */
  frostPanels: boolean;
  /** Ларзишҳои ях (сосульки) дар поёни сарлавҳа */
  icicles: boolean;
  /** Тухмипоҳандаи барф дар поёни саҳифа */
  drifts: boolean;
  icyStyle: boolean;
  mobileSnow: boolean;
  /** Ҷадвали худкор — танҳо вақте ки true, санаҳо кор мекунанд */
  scheduleEnabled: boolean;
  autoStart: string | null;
  autoEnd: string | null;
}

/** Ҳамон + маълумоти идораӣ (танҳо барои панели админ) */
export interface WinterThemeAdmin extends WinterTheme {
  updatedAt: string | null;
  updatedBy: number | null;
}

/**
 * Он чиро ба `PUT /api/admin/winter-settings` мефиристем.
 * ⚠️ `configured` ДАР ИН ҶО НЕСТ — он аз ҷониби сервер ҳисоб мешавад;
 *    фиристодани он → 422 (strict model, `extra="forbid"`).
 */
export interface WinterThemeInput {
  enabled: boolean;
  snowIntensity: SnowIntensity;
  snowSize: SnowSize;
  snowSpeed: SnowSpeed;
  snowCaps: boolean;
  tileCaps: boolean;
  buttonCaps: boolean;
  frostPanels: boolean;
  icicles: boolean;
  drifts: boolean;
  icyStyle: boolean;
  mobileSnow: boolean;
  scheduleEnabled: boolean;
  autoStart: string | null;
  autoEnd: string | null;
}
