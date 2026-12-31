/**
 * Клиенти API — пайваст бо FastAPI backend.
 * Ҳамаи дархостҳо ба /api мераванд (Vite proxy).
 */
import type {
  AdminReview,
  AdminReviewList,
  AdminStats,
  AdminTopup,
  AdminUser,
  BalanceInfo,
  AluBalance,
  AluPrices,
  AluStatus,
  AluSummary,
  AluSyncSettings,
  AluSyncStart,
  BalanceTx,
  BonusHistoryItem,
  BonusTier,
  BonusProgress,
  BonusToday,
  BonusOverview,
  CoinsExchange,
  CoinsInfo,
  FirelootBalance,
  FirelootCatalog,
  Game,
  LeakstudioPackages,
  Order,
  OrderDetail,
  PaymentInit,
  PlayerLookupResponse,
  ProfitStats,
  Review,
  ReviewSummary,
  StatsOverview,
  Topup,
  TopupPrepare,
  TopupBonusTier,
  TopupBonusTiers,
  TopupBonusPreview,
  TopupBonusGrant,
  TopupBonusHistory,
  TopupBonusSettings,
  ToplaneCatalogItem,
  ToplaneCategory,
  TopupBonusStats,
  TopupBonusSummary,
  User,
  UserPriceItem,
  UserSecret,
  PenaltyConfig,
  PenaltyPlayResult,
  PenaltyRoundRow,
  DuelState,
  DuelResult,
  LoginBlock,
  ProductBuyers,
  UserDetails,
  WinterTheme,
  WinterThemeAdmin,
  WinterThemeInput,
  ProviderHealth,
  SupplierOverview,
  SupplierSources,
} from "../types";

const BASE = "/api";

/**
 * localStorage-и бехатар (ислоҳи «экран мемонад» — талаби соҳиб09.11.2026):
 * агар браузер дастрасиро маҳдуд карда бошад (iframe, сиёсати cookie,
 * профили махсус) → `localStorage.getItem` дар сатҳи МОДУЛ хато медод →
 * тамоми бастаи JS намебаромад → React ҳеҷ гоҳ намерасид → индиcатор
 * барои ҳамеша мемонд. Акнун ҳама хониш/навишт бехатар аст.
 */
function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* маҳдуд */
  }
}

// Сессияи асосӣ пурра дар cookie-и HttpOnly нигоҳ дошта мешавад.
// JWT дигар дар JavaScript нигоҳдорӣ ё ба URL фиристода намешавад.
if (safeGet("danatel_token")) safeRemove("danatel_token");
let sessionGeneration = 0;

export function setToken(_v: string | null) {
  // Барои мутобиқати компонентҳои кӯҳна нигоҳ дошта шудааст; cookie аз backend меояд.
  safeRemove("danatel_token");
  sessionGeneration += 1;
  readCache.clear();
}

// ========================== 🎫 ТОКЕНИ ФАРМОИШ (мизоҷи бе вуруд) ==========================
// Мизоҷи бе ҳисоб ҳангоми сохтани фармоиш токени дастрасӣ мегирад.
// Ӯ танҳо тавассути ҳамин токен ба /orders/{id} дастрасӣ дорад (муҳофизат аз IDOR).
const orderTokenKey = (id: number | string) => `danatel_ot_${id}`;

function saveOrderToken(orderId: number, tok?: string | null) {
  try {
    if (tok) localStorage.setItem(orderTokenKey(orderId), tok);
  } catch {
    /* localStorage дастрс нест — бе токен мемонад */
  }
}

function orderTokenFor(path: string): string | null {
  const m = /^\/orders\/(\d+)/.exec(path);
  if (!m) return null;
  try {
    return localStorage.getItem(orderTokenKey(m[1]));
  } catch {
    return null;
  }
}

class ApiError extends Error {
  status: number;
  /** ⏳ Retry-After аз сервер (429) — бароиcountdown дар экрани вуруд */
  retryAfter: number | null;
  /** 🔢 Кӯшишҳои боқимонда (401/429) */
  remainingAttempts: number | null;
  constructor(
    status: number,
    message: string,
    retryAfter: number | null = null,
    remainingAttempts: number | null = null,
  ) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
    this.remainingAttempts = remainingAttempts;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  // 🎫 Токени фармоиш барои дархостҳои /orders/{id}
  const orderToken = orderTokenFor(path);
  if (orderToken) headers["X-Order-Token"] = orderToken;

  const res = await fetch(`${BASE}${path}`, { ...options, headers, credentials: options.credentials ?? "include" });

  // ⚠️ Do NOT clear the session on every 401. A single endpoint (e.g. bonus)
  // failing auth must not log the user out. Clearing happens only on auth/session
  // check or after a failed token refresh. No refresh endpoint here → leave token intact.

  if (!res.ok) {
    let detail: unknown = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
    } catch {
      /* ignore */
    }
    // ⚠️ 429 метавонад object бо retry_after бошад
    const obj =
      detail && typeof detail === "object" ? (detail as Record<string, unknown>) : null;
    const message =
      obj && typeof obj.message === "string"
        ? obj.message
        : typeof detail === "string"
          ? detail
          : res.statusText;
    const headerRetry = Number(res.headers.get("retry-after") ?? "");
    const headerRemaining = Number(res.headers.get("x-remaining-attempts") ?? "");
    const retryAfter =
      Number.isFinite(headerRetry) && headerRetry > 0
        ? headerRetry
        : obj && Number.isFinite(Number(obj.retry_after))
          ? Number(obj.retry_after)
          : null;
    const remainingAttempts =
      Number.isFinite(headerRemaining) && headerRemaining >= 0
        ? headerRemaining
        : obj && Number.isFinite(Number(obj.remaining_attempts))
          ? Number(obj.remaining_attempts)
          : null;
    throw new ApiError(res.status, message, retryAfter, remainingAttempts);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/* ═══════════════════════════════════════════════════════════════
   🚀 КЭШИ МАОЛУМОТИ КАТАЛОГ (SWR — stale-while-revalidate)
   ───────────────────────────────────────────────────────────────
   Ҳадаф (талаби соҳиб): «Маълумоти қаблан боршударо аз Cache фавран
   нишон деҳ ва дар замина навсозӣ кун» → саҳифаи бозӣ дар бозгашт
   БЕ ТАЪХИР кушода мешавад.

   · тоза (<30 сония)  → аз кэш, БЕ ягон дархости нав
   · кӯҳна (<5 дақиқа) → ҳамон лаҳза аз кэш + навсозӣ дар замина
   · холӣ              → дархост + сабт
   · дархости ҳамзамон → ЯК дархост барои ҳама (Navbar+Home = 1)

   ⚠️ АМИНИИТ: ТАНҲО роҳҳои оммавии хондашаванда (каталог) кэш мешаванд.
      /lookup, /admin, /orders, /me ҲЕҶ ГОҲ кэш намешаванд.
      Калид токенро ДОРОД → нархи шахсии корбар бо корбари дигар
      дар ҳамон браузер ҲАРГИЗ омехта намешавад.
   ═══════════════════════════════════════════════════════════════ */

type ReadEntry = { data: unknown; at: number; inflight?: Promise<unknown> };
const readCache = new Map<string, ReadEntry>();

/** Тоза = 30s (мисли Cache-Controlи сервер), кӯҳна = 5 дақиқа. */
const READ_FRESH_MS = 30_000;
const READ_STALE_MS = 300_000;
/** Ҳадди шумораи наворҳо → аз фаромӯшкунӣ (leak) ҳифз мекунад. */
const READ_CACHE_MAX = 160;

/** Роҳҳои оммавии хондашаванда — ТАНҲО инҳо кэш мешаванд. */
function isCacheablePath(path: string): boolean {
  const p = path.split("?")[0];
  if (p.includes("/lookup")) return false;        // 🚫 ҷустуҷӯи ник — шахсӣ
  if (p.startsWith("/admin")) return false;       // 🚫 админ
  if (p === "/games") return true;                // рӯйхати бозиҳо
  if (/^\/games\/[^/]+$/.test(p)) return true;    // як бозӣ бо маҳсулот
  if (p === "/reviews") return true;             // public reviews
  if (p === "/reviews/summary") return true;      // рейтинги умумӣ
  if (p === "/stats") return true;                // омори оммавӣ
  return false;
}

/** Калид = токен + роҳ → нархи шахсӣ ҳеҷ гоҳ омехта намешавад. */
function cacheKey(path: string): string {
  return `${sessionGeneration}|${path}`;
}

function cachePut(key: string, data: unknown): void {
  if (readCache.size >= READ_CACHE_MAX && !readCache.has(key)) {
    // аввалин калиди кӯҳнаторинро партофтан
    const first = readCache.keys().next().value;
    if (first !== undefined) readCache.delete(first);
  }
  readCache.set(key, { data, at: Date.now() });
}

/**
 * Дархости каталог бо SWR. Барои ҳамаи даъваткунандагон ЯК дархост.
 */
function cachedRequest<T>(path: string): Promise<T> {
  // 🛡️ Дифъи дуюм: агар роҳ дар рӯйхат набошад → бе кэш, мисли пешин
  if (!isCacheablePath(path)) return request<T>(path);

  const key = cacheKey(path);
  const now = Date.now();
  const hit = readCache.get(key);

  // 1️⃣ Дархости ҷорӣ дорад → ҳамон ваъда (dedupe)
  if (hit?.inflight) {
    // агар маълумоти кӯҳна ҳаст → ҳамон лаҳза бармегардонем
    if (hit.data !== undefined) return Promise.resolve(hit.data as T);
    return hit.inflight as Promise<T>;
  }

  // 2️⃣ Маълумоти ТОЗА ҳаст → БЕ ягон дархости нав
  if (hit && hit.data !== undefined && now - hit.at < READ_FRESH_MS) {
    return Promise.resolve(hit.data as T);
  }

  const start = (): Promise<T> => {
    const entry = readCache.get(key) ?? { data: undefined as unknown, at: 0 };
    const p = request<T>(path)
      .then((d) => {
        entry.data = d;
        entry.at = Date.now();
        cachePut(key, d);
        return d;
      })
      .catch((e: unknown) => {
        // навсозӣ ноком → маълумоти кӯҳнаро нигоҳ медорем;
        // агар холӣ буд → наворро нест мекунем, то дафъаи баъдӣ боз кӯшад
        if (entry.data === undefined) readCache.delete(key);
        throw e;
      })
      .finally(() => {
        entry.inflight = undefined;
      });
    entry.inflight = p;
    readCache.set(key, entry);
    return p;
  };

  // 3️⃣ Маълумоти КӮҲНА ҳаст → ҳамон лаҳза бармегаронем + дар замина навсозӣ
  if (hit && hit.data !== undefined) {
    void start().catch(() => {});
    return Promise.resolve(hit.data as T);
  }

  // 4️⃣ Холӣ → дархост ва интизор шав
  return start();
}

/**
 * Гирифти synchronous аз кэш (барои аввалин render БЕ ягон таъхир).
 * `undefined` = кэш нест / хеле кӯҳна.
 */
export function peekCached<T>(path: string): T | undefined {
  if (!isCacheablePath(path)) return undefined;
  const hit = readCache.get(cacheKey(path));
  if (!hit || hit.data === undefined) return undefined;
  if (Date.now() - hit.at >= READ_STALE_MS) return undefined;
  return hit.data as T;
}

/** Партофти кэш. Бе пешванд → ҳама; бо пешванд → танҳо он роҳҳо
 *  (масалан `/reviews` → `/reviews/summary` ҳам пок мешавад). */
export function invalidateReadCache(prefix?: string): void {
  if (!prefix) {
    readCache.clear();
    return;
  }
  for (const k of [...readCache.keys()]) {
    const i = k.indexOf("|"); // калид = `${token}|${path}`
    const path = i >= 0 ? k.slice(i + 1) : k;
    if (path === prefix || path.startsWith(prefix)) readCache.delete(k);
  }
}

/**
 * Роҳи ягонаи саҳифаи бозӣ → `api.game()` ва `peekCached()` ҲАМЕША
 * як калиди кэш месозанд (агар форматҳо фарқ кунанд → кэш бекор мешавад).
 */
export function gamePath(slug: string, lang: string): string {
  return `/games/${encodeURIComponent(slug)}?lang=${lang}`;
}

// ========================== БОЗИҲО ==========================
export const api = {
  /**
   * Санҷиши сабуки омодагии backend барои оғозёбии барнома.
   *
   * Ин endpoint оммавӣ аст ва ба сессия вобаста нест. Барои он timeout-и
   * ҷудогона дорем, то splash ҳангоми қатъ шудани сервер беохир интизор
   * нашавад. Дархостҳои дигар қоидаҳои пешинаи худро нигоҳ медоранд.
   */
  health: async (timeoutMs = 8000): Promise<{ ok: boolean; service?: string }> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${BASE}/health`, {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`health_${response.status}`);
      }
      const body = (await response.json()) as { ok?: unknown; service?: unknown };
      if (body.ok !== true) throw new Error("health_not_ready");
      return {
        ok: true,
        service: typeof body.service === "string" ? body.service : undefined,
      };
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error("timeout");
      }
      if (error instanceof TypeError) {
        throw new Error("network");
      }
      throw error;
    } finally {
      window.clearTimeout(timer);
    }
  },

  games: (lang: string) => cachedRequest<Game[]>(`/games?lang=${lang}`),
  /** 📊 Омори воқеӣ: фармоишҳои иҷрочуда + муштариён */
  publicStats: () =>
    request<{ orders_delivered: number; users_total: number }>("/stats"),

  // ========================== ❄️ ЗИМИСТОН ==========================
  /** ☃️ Танзими мавзӯи зимистон БАРОИ ҲАМА (бе иҷозат).
   *  Аз ДАТАБЕС меояд → тағйироти админ БЕ reload дар ҳамон лаҳза
   *  дар саҳифа пайдо мешавад (код аз нав бор намешавад). */
  theme: () => request<WinterTheme>("/public/theme"),

  /** 🔧 Танзими зимистон барои админ (401/403 аз сервер) */
  winterSettings: () => request<WinterThemeAdmin>("/admin/winter-settings"),

  /** 💾 Нигаҳдории танзими зимистон (санҷиши иҷозат ДАР СЕРВЕР).
   *  `configured` намефристем — сервер худаш ҳисоб мекунад (422 вагарна) */
  putWinterSettings: (data: WinterThemeInput) =>
    request<WinterThemeAdmin>("/admin/winter-settings", {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  /** 📡 Логи хатогҳои клиент (боргирӣ/танзим) — барои админ */
  logError: (data: {
    path: string;
    method?: string;
    status?: number;
    message: string;
  }) => request<{ ok: boolean }>("/errors", { method: "POST", body: JSON.stringify(data) }),

  // ========================== ⭐ ОТЗЫВҲО ==========================
  reviews: (limit = 12) => cachedRequest<Review[]>(`/reviews?limit=${limit}`),
  reviewSummary: () => cachedRequest<ReviewSummary>("/reviews/summary"),
  createReview: (data: {
    rating: number;
    text: string;
    order_id?: number | null;
    author_name?: string;
  }) => request<Review>("/reviews", { method: "POST", body: JSON.stringify(data) }),
  /** 👥 Рӯйхати муштариёни воқеӣ (бо фармоиши иҷрочуда) */
  customers: (limit = 24) =>
    request<{ customers_total: number; items: { name: string; delivered: number }[] }>(
      `/customers?limit=${limit}`,
    ),
  adminReviews: () => request<AdminReviewList>("/admin/reviews"),
  moderateReview: (id: number, is_approved: boolean) =>
    request<Review>(`/admin/reviews/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ is_approved }),
    }),
  deleteReview: (id: number) =>
    request<void>(`/admin/reviews/${id}`, { method: "DELETE" }),
  game: (slug: string, lang: string) => cachedRequest<Game>(gamePath(slug, lang)),

  // ========================== 🔍 ЛОГИНИ НИК ==========================
  lookupPlayer: (slug: string, uid: string, region = "") =>
    request<PlayerLookupResponse>(
      `/games/${encodeURIComponent(slug)}/lookup?uid=${encodeURIComponent(uid)}${
        region ? `&region=${encodeURIComponent(region)}` : ""
      }`,
    ),

  // ========================== ФАРМОИШ ==========================
  createOrder: async (data: {
    game_slug: string;
    product_id: number;
    player_id: string;
    player_nickname?: string;
    /** 🌍 Минтақаи интихобшуда (CIS / BRAZIL / MLBB RUSSIA …) */
    region?: string;
    language: string;
    /** 🔢 Миқдор (1..100): ҳамагӣ = НАРХ × МИҚДОР (пешфарз 1) */
    quantity?: number;
    /** 💳 Усули пардохт: dc_wallet | balance */
    payment_method?: "dc_wallet" | "balance";
    /** 🛡️ Идемпотентность — аз донати такрорӣ */
    client_token?: string;
  }) => {
    const res = await request<PaymentInit>("/orders", {
      method: "POST",
      body: JSON.stringify(data),
    });
    // 🎫 Нигоҳдошани токени дастрасӣ (барои саҳифаи /order/{id} бе вуруд)
    saveOrderToken(res.order_id, res.access_token);
    return res;
  },

  order: (id: number, lang = "tj") => request<Order>(`/orders/${id}?lang=${lang}`),
  orderStatus: (id: number) =>
    request<{ order_id: number; status: string }>(`/orders/${id}/status`),

  /**
   * 🧾 Фиристодани чеки пардохт (расм ё матн) — multipart/form-data.
   * Content-Type-ро дастӣ намегузорем, то браузер boundary-и худашро гузорад.
   */
  submitReceipt: async (
    id: number,
    data: { text?: string; file?: File | null; lang?: string },
  ): Promise<Order> => {
    const fd = new FormData();
    if (data.text && data.text.trim()) fd.append("text", data.text.trim());
    if (data.file) fd.append("file", data.file);
    fd.append("lang", data.lang ?? "tj");

    const headers: Record<string, string> = {};
    const orderToken = orderTokenFor(`/orders/${id}/receipt`);
    if (orderToken) headers["X-Order-Token"] = orderToken;

    const res = await fetch(`${BASE}/orders/${id}/receipt`, {
      method: "POST",
      headers,
      body: fd,
      credentials: "include",
    });

    if (!res.ok) {
      let detail = res.statusText;
      try {
        const body = await res.json();
        detail = body.detail ?? detail;
      } catch {
        /* ignore */
      }
      throw new ApiError(res.status, detail);
    }
    return (await res.json()) as Order;
  },

  // ========================== АВТОРИЗАТСИЯ ==========================
  requestEmailCode: (email: string, language?: string) =>
    request<{ ok: boolean; message: string }>(
      "/auth/email/request",
      { method: "POST", body: JSON.stringify({ email, ...(language ? { language } : {}) }) },
    ),
  verifyEmailCode: (email: string, code: string) =>
    request<{ access_token: string; is_admin: boolean }>(
      "/auth/email/verify",
      { method: "POST", body: JSON.stringify({ email, code }) },
    ),
  telegramLogin: (init_data: string) =>
    request<{ access_token: string; is_admin: boolean }>(
      "/auth/telegram",
      { method: "POST", body: JSON.stringify({ init_data }) },
    ),
  telegramWidgetLogin: (payload: Record<string, string>) =>
    request<{ access_token: string; is_admin: boolean }>(
      "/auth/telegram",
      { method: "POST", body: JSON.stringify(payload) },
    ),
  me: async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    try {
      return await request<User>("/auth/me", { signal: controller.signal });
    } finally {
      window.clearTimeout(timeout);
    }
  },

  /** 🚪 Хуруҷ — токен дар сервер БЕКОР мешавад (на танҳо дар браузер) */
  logout: async () => {
    try {
      return await request<{ ok: boolean }>("/auth/logout", { method: "POST" });
    } catch {
      return { ok: false };
    }
  },

  /**
   * 🧾 Гирифтани расми чек барои админ.
   * Расмҳои чек (маълумоти корти шахсӣ) бе токени админ кушода намешавад.
   */
  fetchReceipt: async (path: string): Promise<string> => {
    const res = await fetch(path, { credentials: "include" });
    if (!res.ok) throw new ApiError(res.status, res.statusText);
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  // ========================== 💳 ДАРХОСТҲОИ ПУР КАРДАН ==========================
  /** 1️⃣ Омодасозии пардохт: миқдор → линки pay.dc.tj + мӯҳлати чек (1 дақиқа) */
  prepareTopup: (amount: number) =>
    request<TopupPrepare>("/balance-requests", {
      method: "POST",
      body: JSON.stringify({ amount: String(amount) }),
    }),

  /** 2️⃣ Расми чек дар вақти муқарраршуда → Telegram-и админ */
  submitTopupReceipt: async (id: number, file: File): Promise<Topup> => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${BASE}/balance-requests/${id}/receipt`, {
      method: "POST",
      credentials: "include",
      body: fd,
    });
    if (!res.ok) {
      let detail = res.statusText;
      try {
        const body = await res.json();
        detail = body.detail ?? detail;
      } catch {
        /* ignore */
      }
      throw new ApiError(res.status, detail);
    }
    return (await res.json()) as Topup;
  },

  /** 📜 Дархостҳои худи корбар */
  myTopups: () => request<Topup[]>("/balance-requests/mine"),

  /** 📋 Рӯйхати админ (бо филтри ҳолат) */
  adminTopups: (status?: string) =>
    request<AdminTopup[]>(
      `/admin/balance-requests${status ? `?status=${status}` : ""}`,
    ),

  /** ✅ Қабули дархост → баланс + маблағ */
  adminTopupApprove: (id: number) =>
    request<{ id: number; status: string }>(
      `/admin/balance-requests/${id}/approve`,
      { method: "POST" },
    ),

  /** ❌ Радкунии дархост */
  adminTopupReject: (id: number) =>
    request<{ id: number; status: string }>(
      `/admin/balance-requests/${id}/reject`,
      { method: "POST" },
    ),

  /** 🔄 Возвратка: боз гирифти маблағи қабулшуда → баланс − маблағ */
  adminTopupRevert: (id: number) =>
    request<{ id: number; status: string }>(
      `/admin/balance-requests/${id}/revert`,
      { method: "POST" },
    ),

  // ========================== 💰 БАЛАНС ==========================
  myBalance: () => request<BalanceInfo>("/auth/me/balance"),
  myOrders: (lang = "tj") => request<Order[]>(`/orders/my?lang=${lang}`),

  // ========================== 🪙 PERS COINS ==========================
  /** Тангаҳо + қоидаҳои ҳисоб + коди даъват + таърих */
  myCoins: () => request<CoinsInfo>("/coins/me"),

  /** 💱 Ивази танга ба баланс (танҳо адади куллӣ, N танга = 1 сомонӣ — аз .env) */
  exchangeCoins: () =>
    request<CoinsExchange>("/coins/exchange", { method: "POST" }),

  // ========================== ⚽ ПЕНАЛТИ ==========================
  /** Маълумоти оммавии бозӣ (ҳудудҳо, кэффициентҳо) */
  penaltyConfig: () => request<PenaltyConfig>("/penalty/config"),
  /** Як давр — нарх аз баланс, натиҷа аз сервер */
  playPenalty: (data: { mode: "shoot" | "defend"; bet: number; zone: number; x?: number; y?: number; speed?: number; speed_level?: number | "green" | "yellow" | "red"; idempotency_key?: string }) =>
    request<PenaltyPlayResult>("/penalty/play", { method: "POST", body: JSON.stringify(data) }),
  /** Охирин даврҳои ман */
  penaltyHistory: () => request<PenaltyRoundRow[]>("/penalty/history"),

  // ========================== 🤺 ДУЭЛ 1v1 ==========================
  /** Эълони дуэл (стейк) → инвайт-код + ҳолат */
  duelCreate: (stake: number) =>
    request<DuelState>("/duel/create", { method: "POST", body: JSON.stringify({ stake_tjs: stake }) }),
  /** Қабул бо инвайт-код (эскроу дар ЯК транзаксия) */
  duelAccept: (code: string) =>
    request<DuelState>(`/duel/${encodeURIComponent(code)}/accept`, { method: "POST" }),
  /** Ҳолат барои polling (1 с) — интихоби қаблан воридшуда ҲЕҶ ГОҲ намерасад */
  duelState: (duelId: number) => request<DuelState>(`/duel/${duelId}/state`),
  /** Интихоби пинҳони раунд (idempotency_key такрорӣ = бе тағйир) */
  duelChoose: (
    duelId: number,
    data: {
      aim_x?: number;
      aim_y?: number;
      power?: number;
      dive_x?: number;
      dive_y?: number;
      idempotency_key?: string;
    },
  ) => request<DuelState>(`/duel/${duelId}/choose`, { method: "POST", body: JSON.stringify(data) }),
  /** Тарк кардан (forfeit) ё бекор кардани эълони беқабул */
  duelLeave: (duelId: number) =>
    request<DuelResult>(`/duel/${duelId}/leave`, { method: "POST" }),

  // ========================== АДМИН ==========================
  stats: () => request<AdminStats>("/admin/stats"),
  /** 💲 Фоида = даромад − нархи харид (танҳо маҳсулотҳои бо cost_tjs) */
  profitStats: () => request<ProfitStats>("/admin/stats/profit"),
  /** 📊 Омори давра: today | week | month | all (6 картҳо + чарт) */
  statsOverview: (period: string) =>
    request<StatsOverview>(
      `/admin/stats/overview?period=${encodeURIComponent(period)}`,
    ),
  /** 🔑 Кодҳои даъват + вазъияти пароли ҳар корбар (пароли аслӣ намешавад) */
  adminUserSecrets: () => request<UserSecret[]>("/admin/users/secrets"),
  /** ❌ Нест кардани корбар — фармоишҳо мемонанд (FK SET NULL) */
  adminDeleteUser: (id: number) =>
    request<{ ok: boolean; id: number; orders_kept: number }>(
      `/admin/users/${id}`,
      { method: "DELETE" },
    ),
  /** 🔑 Иваз/нсб кардани пароли корбар (админ) — сеансҳои кӯҳна бекор */
  adminSetUserPassword: (id: number, password: string) =>
    request<{ ok: boolean; id: number; has_password: boolean }>(
      `/admin/users/${id}/password`,
      { method: "PUT", body: JSON.stringify({ password }) },
    ),
  adminOrders: (status?: string) =>
    request<Order[]>(`/admin/orders${status ? `?status=${status}` : ""}`),
  /** 🔍 Кодҳои махфияши фармоиш (ник, fl_ref, транзаксия, ҳисоби DC …) */
  orderDetail: (id: number) => request<OrderDetail>(`/admin/orders/${id}/detail`),
  updateOrder: (id: number, status: string) =>
    request<Order>(`/admin/orders/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  /** Ҳузвати харидорон барои кортҳои фармоиш: {id: "Ном · @user · 📞 рақам"} */
  buyerLabels: (ids: number[]) =>
    ids.length
      ? request<Record<string, string>>(
          `/orders/buyer-labels?ids=${ids.join(",")}`,
        )
      : Promise.resolve({}),

  // 👥 Корбарон + баланс
  adminUsers: () => request<AdminUser[]>("/admin/users"),
  addBalance: (userId: number, amount: number, reason?: string) =>
    request<AdminUser>(`/admin/users/${userId}/balance`, {
      method: "POST",
      body: JSON.stringify({ user_id: userId, amount, reason }),
    }),
  /** ➖ Аз баланси корбар маблағ буриш (админ; баланс манфӣ ҳам мешавад) */
  deductBalance: (userId: number, amount: number, reason?: string) =>
    request<AdminUser>(`/admin/users/${userId}/balance/deduct`, {
      method: "POST",
      body: JSON.stringify({ user_id: userId, amount, reason }),
    }),
  userTransactions: (userId: number) =>
    request<BalanceTx[]>(`/admin/users/${userId}/transactions`),
  /** 🧾 Тафсилоти корбар (танҳо ҳангоми кушодани корт) */
  adminUserDetails: (userId: number, limit = 20, offset = 0) =>
    request<UserDetails>(
      `/admin/users/${userId}/details?limit=${limit}&offset=${offset}`,
    ),
  /** 👤 Ки харид кардааст (танҳо ҳангоми кушодани маҳсулот) */
  adminProductBuyers: (productId: number, limit = 20, offset = 0) =>
    request<ProductBuyers>(
      `/admin/products/${productId}/buyers?limit=${limit}&offset=${offset}`,
    ),
  /** 🚫 Кӯшишҳои басташуда (логи амният) */
  adminLoginBlocks: () => request<LoginBlock[]>("/admin/security/login-blocks"),
  /** 🌍 Минтақаҳо: хомӯш/фаъол кардан аз панели админ */
  adminProductsVisibility: (game = "free-fire") =>
    request<{ game: string; products: { id: number; name: string; enabled: boolean }[] }>(
      `/admin/products-visibility?game=${encodeURIComponent(game)}`,
    ),
  setAdminProductVisibility: (data: { game: string; product_id: number; enabled: boolean }) =>
    request<{ ok: boolean }>("/admin/products-visibility", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  adminGroups: (game = "free-fire") =>
    request<{ game: string; groups: { name: string; enabled: boolean }[] }>(
      `/admin/groups?game=${encodeURIComponent(game)}`,
    ),
  setAdminGroup: (data: { game: string; group: string; enabled: boolean }) =>
    request<{ ok: boolean }>("/admin/groups", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  adminRegionGames: () =>
    request<{ slug: string; name: string }[]>("/admin/regions/games"),
  adminRegions: (game = "free-fire") =>
    request<{ game: string; regions: { name: string; enabled: boolean }[] }>(
      `/admin/regions?game=${encodeURIComponent(game)}`,
    ),
  setAdminRegion: (data: { game: string; region: string; enabled: boolean }) =>
    request<{ ok: boolean }>("/admin/regions", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  adminManageRegion: (data: { game: string; action: "add" | "rename"; region: string; new_region?: string }) =>
    request<{ ok: boolean; game: string; region: string }>("/admin/regions/manage", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  adminGames: () => request<Game[]>("/admin/games"),
  /** Робитаи мавҷудаи бозӣ бо 4 API (танҳо хондан). */
  supplierOverview: () => request<SupplierOverview>("/admin/providers/overview"),
  supplierSources: (slug: string) =>
    request<SupplierSources>(`/admin/providers/games/${encodeURIComponent(slug)}/sources`),
  setSupplierPrimary: (slug: string, supplierId: string) =>
    request<SupplierSources>(`/admin/providers/games/${encodeURIComponent(slug)}/sources/primary`, {
      method: "PUT",
      body: JSON.stringify({ supplier_id: supplierId, confirm: true }),
    }),
  providerHealth: () =>
    request<{ checked_at: string; mode: string; providers: ProviderHealth[] }>(
      "/admin/providers/health",
    ),
  setProviderEnabled: (providerId: string, enabled: boolean) =>
    request<{
      ok: boolean;
      provider: ProviderHealth;
      updated_at: string | null;
    }>(`/admin/providers/${encodeURIComponent(providerId)}/enabled`, {
      method: "PUT",
      body: JSON.stringify({ enabled }),
    }),
  adminGame: (slug: string) => request<Game>(`/admin/games/${slug}`),
  /** 📚 Нархҳои КОМИЛ: + sku + cost_tjs (барои $ ва фоида) */
  adminGameFull: (slug: string) => request<Game>(`/admin/games/${slug}/full`),
  createGame: (data: Record<string, unknown>) =>
    request<Game>("/admin/games", { method: "POST", body: JSON.stringify(data) }),
  /**
   * ✏️ Соҳиб 03.12.2026 — ислоҳи бозӣ аз admin (маҳз `is_active`).
   * `false` → бозӣ аз `/api/games` ва саҳифааш пинҳон мешавад (404),
   * маълумот ва маҳсулоташ ҷойгаҳ мемонад → бозгаштан танҳо як тугма.
   */
  updateGame: (slug: string, data: Record<string, unknown>) =>
    request<Game>(`/admin/games/${encodeURIComponent(slug)}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  createProduct: (data: Record<string, unknown>) =>
    request<{ id: number }>("/admin/products", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateProduct: (id: number, data: Record<string, unknown>) =>
    request<{ id: number }>(`/admin/products/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteProduct: (id: number) =>
    request<{ ok: boolean }>(`/admin/products/${id}`, { method: "DELETE" }),
  /** 💰 Нархҳои шахсии корбар: кӯҳна (умумӣ) + нав (таъини админ) */
  userPrices: (userId: number, lang: string = "tj") =>
    request<UserPriceItem[]>(
      `/admin/user-prices?user_id=${userId}&lang=${lang}`,
    ),
  setUserPrice: (userId: number, productId: number, price: number) =>
    request<UserPriceItem>(`/admin/user-prices/${userId}/${productId}`, {
      method: "PUT",
      body: JSON.stringify({ price_tjs: price }),
    }),
  resetUserPrice: (userId: number, productId: number) =>
    request<UserPriceItem>(`/admin/user-prices/${userId}/${productId}`, {
      method: "DELETE",
    }),
  /** 💱 Як рақам (%): mode="current" аз нархи ҷорӣ · "cost" аз нархи харид */
  adjustPrices: (percent: number, mode: "current" | "cost" = "current") =>
    request<{ updated: number; percent: number; mode: string }>(
      "/admin/products/adjust-prices",
      {
        method: "POST",
        body: JSON.stringify({ percent, mode }),
      },
    ),
  /** 💲 Нархи харид = FireLoot $ × курс — барои ҳамаи sku-дорҳо */
  fillCosts: (rate: number) =>
    request<{ updated: number; rate: number }>("/admin/products/fill-costs", {
      method: "POST",
      body: JSON.stringify({ rate }),
    }),
  // 🔥 FireLoot — баланс, каталоги воқеӣ, ҳамоҳангсозӣ (танҳо админ)
  flBalance: () => request<FirelootBalance>("/admin/fireloot/balance"),
  aluBalance: () => request<AluBalance>("/admin/alu/balance"),
  /** 💠 Нархи хариди ALU = ALU $ × курс → cost_tjs (ФОИДАи бозиҳои ALU) */
  fillAluCosts: (rate: number) =>
    request<{ updated: number; rate: number; games: number; matched: number; errors: number }>(
      "/admin/products/fill-alu-costs",
      { method: "POST", body: JSON.stringify({ rate }) },
    ),
  /** 💠 Ҳисоби фоида/зарари ҳамаи бозиҳои ALU (аз DB) */
  aluSummary: () => request<AluSummary>("/admin/alu/summary"),
  /** 💠 Нархи зиндаи ALU ($) барои як бозӣ + фоида/зарар */
  aluPrices: (game: string, rate: number) =>
    request<AluPrices>(
      `/admin/alu/prices?game=${encodeURIComponent(game)}&rate=${encodeURIComponent(String(rate))}`,
    ),
  /** 💠 Танзимоти синхрони худкори ALU + омори каталог */
  aluSettings: () => request<AluSyncSettings>("/admin/alu/settings"),
  /** 💠 Навсозии танзимот (курсҳо, реҷаи нарх, ҷадвал, бастаҳои нав) */
  aluUpdateSettings: (payload: Partial<AluSyncSettings>) =>
    request<{ ok: boolean } & AluSyncSettings>("/admin/alu/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  /** 💠 Синхрони фаврӣ — ДАР ПАСЗАМИНА (натиҷа дар aluStatus → last_sync) */
  aluSyncNow: () => request<AluSyncStart>("/admin/alu/sync", { method: "POST" }),
  /** 💠 Вазъи интеграсия: калидҳо, webhook, охирин синхрон */
  aluStatus: () => request<AluStatus>("/admin/alu/status"),
  /** 📈 Наценка — overview */
  markupOverview: () => request<any>("/admin/markup/overview"),
  markupSetGlobal: (payload: { percent: number; apply?: boolean }) =>
    request<any>("/admin/markup/global", { method: "PUT", body: JSON.stringify(payload) }),
  markupSetGame: (gameId: number, payload: { percent: number | null; apply?: boolean }) =>
    request<any>(`/admin/markup/game/${gameId}`, { method: "PUT", body: JSON.stringify(payload) }),
  markupSetProduct: (productId: number, payload: { percent: number | null; apply?: boolean }) =>
    request<any>(`/admin/markup/product/${productId}`, { method: "PUT", body: JSON.stringify(payload) }),
  pricingSetManualPrice: (productId: number, priceTjs: number | null, confirmLargeChange = false) =>
    request<any>(`/admin/markup/product/${productId}/manual-price`, {
      method: "PUT",
      body: JSON.stringify({ price_tjs: priceTjs, confirm_large_change: confirmLargeChange }),
    }),
  markupPreview: (payload: { scope: "global"|"game"|"product"; scope_id?: number|null; percent: number|null }) =>
    request<any>("/admin/markup/preview", { method: "POST", body: JSON.stringify(payload) }),
  markupRecalc: (gameId?: number) =>
    request<any>(`/admin/markup/recalc${gameId ? `?game_id=${gameId}` : ""}`, { method: "POST" }),
  markupHistory: () => request<any>("/admin/markup/history"),
  markupProducts: (gameId: number) => request<any>(`/admin/markup/products?game_id=${gameId}`),
  pricingRules: () => request<any>("/admin/markup/rules"),
  pricingUpsertRule: (payload: unknown) =>
    request<any>("/admin/markup/rules", { method: "PUT", body: JSON.stringify(payload) }),
  pricingCalculate: (payload: unknown) =>
    request<any>("/admin/markup/calculate", { method: "POST", body: JSON.stringify(payload) }),
  pricingApplySelected: (payload: { product_ids: number[]; confirm: boolean; reason?: string }) =>
    request<any>("/admin/markup/apply-selected", { method: "POST", body: JSON.stringify(payload) }),
  pricingRollbackLast: () =>
    request<any>("/admin/markup/rollback-last", { method: "POST" }),
  pricingPending: () => request<any>("/admin/markup/pending"),
  pricingAutoRun: (payload: { provider: string; dry_run?: boolean }) =>
    request<any>("/admin/markup/auto-run", { method: "POST", body: JSON.stringify(payload) }),
  pricingApplyPending: (payload: { pending_ids: number[]; confirm: boolean }) =>
    request<any>("/admin/markup/pending/apply", { method: "POST", body: JSON.stringify(payload) }),
  flCatalog: () => request<FirelootCatalog>("/admin/fireloot/catalog"),
  flSync: () =>
    request<{ created: number; adopted: number; attached: number }>(
      "/admin/fireloot/sync",
      { method: "POST" },
    ),
  /** Toplane B2B — маълумоти хонданӣ барои админ; калид ба frontend намеравад. */
  toplaneMe: () => request<{ ok: boolean; me: unknown; balance: unknown }>("/admin/toplane/me"),
  toplaneCatalog: (params: { q?: string; kind?: string; limit?: number; offset?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.q) query.set("q", params.q);
    if (params.kind) query.set("kind", params.kind);
    if (params.limit != null) query.set("limit", String(params.limit));
    if (params.offset != null) query.set("offset", String(params.offset));
    const suffix = query.toString() ? `?${query.toString()}` : "";
    return request<{ ok: boolean; total: number; items: ToplaneCatalogItem[] }>(`/admin/toplane/catalog${suffix}`);
  },
  toplaneCategory: (id: string, stars?: number) =>
    request<{ ok: boolean; category: ToplaneCategory }>(
      `/admin/toplane/catalog/${encodeURIComponent(id)}${stars ? `?stars=${stars}` : ""}`,
    ),
  toplanePrices: (ids: string[]) =>
    request<{ ok: boolean; categories: ToplaneCategory[] }>(
      `/admin/toplane/prices?ids=${encodeURIComponent(ids.join(","))}`,
    ),
  toplaneSync: () =>
    request<{
      ok: boolean;
      categories?: number;
      created?: number;
      updated_cost?: number;
      unchanged?: number;
      skipped_missing_game?: number;
      skipped_invalid_offer?: number;
      errors?: Array<{ category?: string; code?: string }>;
    }>("/admin/toplane/sync", { method: "POST" }),
  // 🎯 Leak Studio BD — бастаҳои воқеӣ (нархи BDT; танҳо админ)
  lsPackages: () => request<LeakstudioPackages>("/admin/leakstudio/packages"),
  // ⚽ Танзимоти Пеналти (админ)
  penaltySettings: () => request<any>("/admin/penalty/settings"),
  updatePenaltySettings: (payload: unknown) =>
    request<any>("/admin/penalty/settings", { method: "PUT", body: JSON.stringify(payload) }),
  // 🎁 Бонусҳои рӯзона — корбар
  bonusToday: () => request<BonusToday>("/bonus/today"),
  bonusOverview: () => request<BonusOverview>("/bonus/overview"),
  /** GET /api/bonus/progress — server-computed toppedUp + tiers; 200 for logged-in (0 if no top-ups). */
  bonusProgress: (signal?: AbortSignal) => request<BonusProgress>("/bonus/progress", { signal }),
  bonusHistory: () => request<BonusHistoryItem[]>("/bonus/history"),
  // 🎁 Бонусҳои рӯзона — админ (CRUD-и сатҳҳо)
  adminBonusTiers: () => request<BonusTier[]>("/admin/bonus-tiers"),
  createBonusTier: (data: { threshold_amount: number; bonus_amount: number }) =>
    request<BonusTier>("/admin/bonus-tiers", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateBonusTier: (
    id: number,
    data: {
      threshold_amount?: number;
      bonus_amount?: number;
      is_active?: boolean;
    },
  ) =>
    request<BonusTier>(`/admin/bonus-tiers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteBonusTier: (id: number) =>
    request<{ detail: string }>(`/admin/bonus-tiers/${id}`, {
      method: "DELETE",
    }),
  // ====================== 🎁 БОНУСИ ПУР КАРДАНИ БАЛАНС ======================
  // Корбар
  topupBonusTiers: () => request<TopupBonusTiers>("/topup-bonus/tiers"),
  topupBonusPreview: (amount: number) =>
    request<TopupBonusPreview>(
      `/topup-bonus/preview?amount=${encodeURIComponent(String(amount))}`,
    ),
  topupBonusHistory: (limit = 20, offset = 0) =>
    request<TopupBonusHistory>(
      `/topup-bonus/history?limit=${limit}&offset=${offset}`,
    ),
  /** 📊 Ҷамъбаи 3-рӯзи пур кардан (Имрӯз / Дирӯз / 2 рӯз пеш) */
  topupBonusSummary: (days = 3) =>
    request<TopupBonusSummary>(
      `/topup-bonus/summary?days=${encodeURIComponent(String(days))}`,
    ),
  // 🛠️ Админ (дар backend ҳамеша require_admin)
  adminTopupBonusTiers: () =>
    request<TopupBonusTier[]>("/admin/topup-bonus/tiers"),
  createTopupBonusTier: (data: {
    min_amount: number;
    bonus_amount: number;
    is_active?: boolean;
  }) =>
    request<TopupBonusTier>("/admin/topup-bonus/tiers", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateTopupBonusTier: (
    id: number,
    data: {
      min_amount?: number;
      bonus_amount?: number;
      is_active?: boolean;
      sort_order?: number;
    },
  ) =>
    request<TopupBonusTier>(`/admin/topup-bonus/tiers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteTopupBonusTier: (id: number) =>
    request<{ detail: string }>(`/admin/topup-bonus/tiers/${id}`, {
      method: "DELETE",
    }),
  adminTopupBonusSettings: () =>
    request<TopupBonusSettings>("/admin/topup-bonus/settings"),
  updateTopupBonusSettings: (data: Partial<TopupBonusSettings>) =>
    request<TopupBonusSettings>("/admin/topup-bonus/settings", {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  adminTopupBonusStats: () =>
    request<TopupBonusStats>("/admin/topup-bonus/stats"),
  adminTopupBonusGrants: (limit = 30, offset = 0, userId?: number) =>
    request<TopupBonusHistory>(
      `/admin/topup-bonus/grants?limit=${limit}&offset=${offset}` +
        (userId ? `&user_id=${userId}` : ""),
    ),
  adminReverseTopupBonus: (grantId: number) =>
    request<TopupBonusGrant>(`/admin/topup-bonus/grants/${grantId}/reverse`, {
      method: "POST",
    }),
  freezeTopupBonus: (userId: number, frozen: boolean) =>
    request<{ user_id: number; frozen: boolean }>(
      `/admin/topup-bonus/freeze/${userId}`,
      { method: frozen ? "POST" : "DELETE" },
    ),
  adminTopupBonusUserTotal: (userId: number) =>
    request<{ user_id: number; total_bonus: number }>(
      `/admin/topup-bonus/user-total/${userId}`,
    ),
};

export { ApiError };
