import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Gamepad2,
  RefreshCw,
  Search,
  SearchX,
  ShieldAlert,
  Star,
  TriangleAlert,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { Game, Review } from "../types";
import GameCard from "../components/GameCard";
import PenaltyPromo from "../components/PenaltyPromo";
import BonusCard from "../components/BonusCard";
import PromoCarousel from "../components/PromoCarousel";
import TrustTicker from "../components/TrustTicker";
import { KEEP_BANNER_ON_HOME } from "../components/InfoSections";
import { useApp } from "../context/AppContext";
import { Ic, TajikFlag } from "../components/Icons";
import { PTR_REFRESH_EVENT, type PtrRefreshDetail } from "../components/pull/ptr";

/**
 * Саҳифаи асосӣ — тарҳи мисли persshop.com:
 *   1) Сарлавҳаи кабуд: ҷустуҷӯ + тикери тақризҳо (бо Navbar мепайвандад)
 *   2) Баннери промо (карусел)
 *   3) Рӯйхати бозиҳо (бо ҷустуҷӯи зинда)
 *   4) Плиткаҳои рақамҳо
 *   5) «Чӣ тавр кор мекунад» + огоҳиномаи бехатарӣ
 */
/**
 * 📦 Кэши барои БОЗГАШТ (талаби соҳиб 16.11.2026: «баъд ин обновис
 * мешавад» → «зебо ва сода»): ҳангоми бозгашт ба саҳифаи асосӣ маълумот
 * АЗ КЭШ ҳамонзамон нишон дода мешавад (без skeleton-и холӣ), дар
 * пасмиз ҳамеша аз нав гирифта мешавад (stale-while-revalidate) →
 * мундариҷа ҳамеша тоза мемонад. Кэш барои ҳар забон алоҳида (номҳои
 * бозиҳо фарқ мекунанд).
 */
type HomeCache = {
  games: Game[];
  revList: Review[];
  reviewSum: { rating_avg: number; reviews_total: number } | null;
};
const homeCache = new Map<string, HomeCache>();
const HOME_GAMES_CACHE_KEY = "donatshop:home-games:v1";

function readCachedGames(lang: string): Game[] | null {
  try {
    const raw = sessionStorage.getItem(`${HOME_GAMES_CACHE_KEY}:${lang}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as Game[]) : null;
  } catch {
    return null;
  }
}

function writeCachedGames(lang: string, games: Game[]): void {
  try {
    sessionStorage.setItem(`${HOME_GAMES_CACHE_KEY}:${lang}`, JSON.stringify(games));
  } catch {
    /* Кэш ихтиёрӣ аст; набояд намоиши саҳифаро вайрон кунад. */
  }
}

/** 🖼️ Суратҳои гармшуда — истинод нигоҳ дошта мешавад, то GC боркунии
 *  нимавҷудро қатъ накунад */
/**
 * Чанд айкони САҲИФАИ АВВАЛ (4 сутун × 3 сатр дар мобилӣ).
 *
 * ⚠️ Пеш ин функсия ҲАМАИ 167 расмро (38.48 MB!) ҳамонзамон бор мекард →
 *    трафик пур мешуд → айконҳои намоянда то чанд сония «муробои кабури
 *    холӣ» мемонданд. Ҳоло танҳо аввалинҳо; боқимонда бо IntersectionObserver
 *    (1 экран пеш) бор мешаванд.
 */
const WARM_FIRST = 4;

/**
 * 🖼️ Пешакӣ бор кардани логотипҳои бозиҳо (талаби соҳиб 16.11.2026:
 * «ва баъд ин обновис мешавад» → «зебо ва сода»).
 *
 * `<img loading="lazy">` ҳангоми баромадан аз саҳифа (баргашт) аз DOM
 * ҷудо шуда, боркуниаш қатъ мешавад → бозгашт = суратҳо чанд сония
 * дертар меоянд (саҳифа аввал холӣ, баъд «обновис» мешавад).
 * `new Image()` аз DOM ҷудо нест: боркунӣ то охираш идома мекунад ва
 * натиҷа дар кэши браузер мемонад → бозгашт = логотипҳо ҳамонзамон.
 *
 * Ҳоло thumbnail-и ҳамон-маҳаллӣ (`/thumbs/…`) истифода мешавад →
 * `Cache-Control: immutable` + Service Worker = бозгашт бе умуман боркунӣ.
 */
export default function Home() {
  const { t, lang, search: query, setSearch: setQuery, isAdmin } = useApp();
  const initialGames = homeCache.get(lang)?.games ?? readCachedGames(lang) ?? [];
  const [games, setGames] = useState<Game[]>(initialGames);
  const [loading, setLoading] = useState(() => initialGames.length === 0);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState(0);
  /** РђР»РѕТіРёРґР° РЅР°РІРєСѓРЅУЈ, Р±Рµ он dependency-Рё state-и боргирӣ effect-ро такрор кунад. */
  const [loadVersion, setLoadVersion] = useState(0);
  /** РљСЌС€Рё input фавран нав мешавад, филтр баъди 150ms ба context мегузарад. */
  const [searchInput, setSearchInput] = useState(query);
  /** 🔧 Техникӣ детали (админ / ?debug=1) — бе `homeCache` ширкат нест */
  const debugMode = useMemo(
    () => new URLSearchParams(window.location.search).get("debug") === "1",
    [],
  );
  /** 🔓 Техникӣ детали: фаъол барои админ ё `?debug=1` */
  const showTech = debugMode || isAdmin;
  /** 🔁 Auto-retry: 2 кәшиш (backoff 1с → 2с) → баъд аз 2-ум auto-борзиш */
  const retryAttemptsRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  /** ⏱️ Хатогӣ → борзиши автоматик (2× backoff) */
  const scheduleAutoRetry = (path: string, status: number, message: string) => {
    const attempt = retryAttemptsRef.current + 1;
    if (attempt > 2) return;
    retryAttemptsRef.current = attempt;
    const delay = 1000 * Math.pow(2, attempt - 1);
    if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    retryTimerRef.current = window.setTimeout(() => {
      retryTimerRef.current = null;
      setError("");
      setLoading(true);
      setLoadVersion((value) => value + 1);
    }, delay);
  };
  /** ⭐ Тақризҳои тасдиқшуда — НОМИ харидорони отзивдор барои тикер */
  const [revList, setRevList] = useState<Review[]>(() => homeCache.get(lang)?.revList ?? []);
  /** ⭐ Рейтинги воқеӣ аз ҷадвали отзывҳо (админ тасдиқкардаҳо) */
  const [reviewSum, setReviewSum] = useState<{
    rating_avg: number;
    reviews_total: number;
  } | null>(() => homeCache.get(lang)?.reviewSum ?? null);

  useEffect(() => {
    let alive = true;
    const save = (patch: Partial<HomeCache>) => {
      const cur = homeCache.get(lang) ?? { games: [], revList: [], reviewSum: null };
      homeCache.set(lang, { ...cur, ...patch });
    };
    const c = homeCache.get(lang);
    if (c) {
      // Аз кэш → ҳамонзамон (бе skeleton) → бозгашт «обновис» намешавад
      setGames(c.games);
      setRevList(c.revList);
      setReviewSum(c.reviewSum);
      setLoading(false);
      setError("");
      setErrorStatus(0);
    } else {
      const storedGames = readCachedGames(lang);
      if (storedGames?.length) {
        setGames(storedGames);
        setLoading(false);
      } else {
        setLoading(true);
      }
      setError("");
      setErrorStatus(0);
    }
    // SWR: ҳамеша дар пасмиз аз нав мегирем → маълумот ҳамеша тоза
    api
      .games(lang)
      .then((d) => {
        if (!alive) return;
        setGames(d);
        save({ games: d });
        writeCachedGames(lang, d);
        retryAttemptsRef.current = 0;
        setLoading(false);
      })
      .catch((e) => {
        if (!alive) return;
        const status = (e as { status?: number } | null)?.status ?? 0;
        const msg = e?.message ?? t("error");
        if (!homeCache.get(lang)) {
          setError(msg);
          setErrorStatus(status);
          setLoading(false);
          // 📡 Хатогӣ лог ба backend-и боргирӣ (бо status + message)
          api
            .logError({
              path: "/api/games",
              method: "GET",
              status,
              message: String(msg ?? "unknown"),
            })
            .catch(() => {});
          // 🔁 Auto-retry 2× — backoff 1с → 2с
          scheduleAutoRetry("/api/games", status, String(msg ?? ""));
        }
      });
    api
      .reviews(12)
      .then((d) => {
        if (!alive) return;
        setRevList(d);
        save({ revList: d });
      })
      .catch(() => {});
    api
      .reviewSummary()
      .then((d) => {
        if (!alive) return;
        setReviewSum(d);
        save({ reviewSum: d });
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    };
  }, [lang, loadVersion, t]);

  useEffect(() => {
    setSearchInput(query);
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchInput !== query) setQuery(searchInput);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [searchInput, query, setQuery]);

  // Pull-to-refresh-и умумӣ ҳамин маълумоти экрани Home-ро аз нав мегирад.
  useEffect(() => {
    const onRefresh = (event: Event) => {
      const detail = (event as CustomEvent<PtrRefreshDetail>).detail;
      if (!detail) return;
      detail.handled = true;
      const refresh = (async () => {
        const nextGames = await api.games(lang);
        setGames(nextGames);
        homeCache.set(lang, {
          ...(homeCache.get(lang) ?? { games: [], revList: [], reviewSum: null }),
          games: nextGames,
        });
        writeCachedGames(lang, nextGames);
        const [reviews, summary] = await Promise.allSettled([
          api.reviews(12),
          api.reviewSummary(),
        ]);
        if (reviews.status === "fulfilled") setRevList(reviews.value);
        if (summary.status === "fulfilled") setReviewSum(summary.value);
      })();
      detail.waiters.push(refresh);
    };
    window.addEventListener(PTR_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(PTR_REFRESH_EVENT, onRefresh);
  }, [lang]);

  /** 🖼️ Логотипҳоро ҳамонзамон гарм мекунем (аз ҷумла аз кэш) → бозгашт
   *  бо суратҳои тайёр, бе пайдо шудани таъхирдор = «обновис» нест. */
  /** 🚀 ПЕШАКИ боркунӣ-и КОДИ саҳифаи бозӣ (chunk) ҳангоми истироҳати
   *    браузер. Пахш ба корти бозӣ → код аллакай дар браузер аст →
   *    саҳифаи БЕ ТАЪХИР кушода мешавад.
   *
   *    ⚠️ АҲМИЯТ барои 3G/4G: боркунӣ ТАНҲО пас аз `load` + 2 сония ва
   *    танҳо агар шабака имкон диҳад. Вагарна chunk-и 18 KB бо расмҳои
   *    LCP рақобат карда, аввалин кушодани саҳифа СУСТ мешавад.
   *    `saveData` (пули кам) ва 2G → ҲЕҶ ГОҲ пешакӣ бор намешавад. */
  useEffect(() => {
    let cancelled = false;
    let idleHandle: number | undefined;
    let timer: number | undefined;

    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (h: number) => void;
    };

    /** Оё шабака барои боркунӣ имкон дорад? (2G / saveData → не) */
    const networkOk = (): boolean => {
      const c = (navigator as unknown as {
        connection?: { saveData?: boolean; effectiveType?: string };
      }).connection;
      if (!c) return true; // браузари бе Network Information API
      if (c.saveData) return false;
      return c.effectiveType !== "2g" && c.effectiveType !== "slow-2g";
    };

    const start = () => {
      if (cancelled || !networkOk()) return;
      const run = () => {
        if (cancelled) return;
        void import("./GameDetail").catch(() => {});
      };
      idleHandle = w.requestIdleCallback
        ? w.requestIdleCallback(run, { timeout: 4000 })
        : (window.setTimeout(run, 1500) as unknown as number);
    };

    // 1) аввал саҳифа пурра пур шавад (load) → 2) 2 сония → 3) истироҳат
    const onLoad = () => {
      window.removeEventListener("load", onLoad);
      if (!cancelled) timer = window.setTimeout(start, 2000);
    };
    if (document.readyState === "complete") {
      timer = window.setTimeout(start, 2000);
    } else {
      window.addEventListener("load", onLoad, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener("load", onLoad);
      if (timer !== undefined) window.clearTimeout(timer);
      if (idleHandle !== undefined) {
        if (w.requestIdleCallback && w.cancelIdleCallback) w.cancelIdleCallback(idleHandle);
        else window.clearTimeout(idleHandle);
      }
    };
  }, []);

  /** Ҷустуҷӯи зинда — ҳамаи бозиҳо бо филтри матнӣ */
  const handleRetry = () => {
    // Clear error state and set loading to trigger refetch
    retryAttemptsRef.current = 0;
    setError("");
    setLoading(true);
    setLoadVersion((value) => value + 1);
};

const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return games;
    return games.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.slug.toLowerCase().includes(q) ||
        (g.currency ?? "").toLowerCase().includes(q),
    );
  }, [games, query]);

  // Лайкҳо дар ҳамон grid-и бозӣ нишон дода мешаванд ва ба гурӯҳи маҳсулоти
  // мавҷудаи Free Fire мебаранд; ин маълумоти нарх ва фармоишро тағйир намедиҳад.
  const likesTile = useMemo<Game>(
    () => ({
      id: -1,
      slug: "free-fire",
      name: t("secLikes"),
      emoji: "❤️",
      currency: "",
      requires_player_id: true,
      player_id_label: "Player ID",
      image_url: "/images/likes/heart-fire.webp?v=20261120",
      is_active: true,
    }),
    [t],
  );

  const tiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    const likesMatches =
      !q ||
      [likesTile.name, "likes", "лайк", "лайки", "лайкҳо"].some((value) =>
        value.toLowerCase().includes(q),
      );
    return likesMatches ? [...filtered, likesTile] : filtered;
  }, [filtered, likesTile, query]);

  /** Промо-карусел: аввал бо таškili (поDelivery), боъда — 6 та */
  const promo = useMemo(() => {
    // САНҶИШ: Sort games by delivered orders (descending) for automatic popularity
    const gamesSorted = [...games].sort(
      (a, b) => (b.delivered_count ?? 0) - (a.delivered_count ?? 0)
    );
    return gamesSorted.slice(0, 6);
  }, [games]);

  /** Бейҷаи чап — мисли тикери persshop: «⭐ 4,9 1360 тақриз»
   *  Ҳама аз ҷадвали отзывҳои тасдиқшуда — рақами воқеӣ.
   *  Иконкаи касбӣ (Lucide Star), на emoji; ҳатто рейтинг 0 бошад ҳам нишон дода мешавад. */
  const ratingBadge = useMemo(() => {
    const avg = reviewSum?.rating_avg ?? 0;
    const n = reviewSum?.reviews_total ?? 0;
    return (
      <>
        <Ic icon={Star} size="xs" className="text-amber-300 fill-current" />
        <span className="tabular-nums">
          {avg.toFixed(1).replace(".", ",")} {n} {t("reviewsCount")}
        </span>
      </>
    );
  }, [reviewSum, t]);

  /** 🎚️ Тикери тақризҳо: НОМИ ҳар харидоре, ки отзив гузоштааст
   *  (мисли «★★★★★ AZAM» дар persshop). Танҳо тақризҳои тасдиқшудаи
   *  админ аз `GET /reviews` — ҷаълӣ нест; 0 тақриз → тарафи рост холӣ. */
  const tickerItems = useMemo(
    () =>
      revList.map((r) => ({
        icon: "\u2605".repeat(r.rating) + "\u2606".repeat(Math.max(0, 5 - r.rating)),
        text: r.author_name,
        iconClass: "text-amber-300",
      })),
    [revList],
  );

  /** 🎚️ Тикери тақризҳо — НОМИ харидорони отзивдор (мисли persshop) */
  return (
    <div>
      {/* ===== 1) САРЛАВҲАИ КАБУД — бо Navbar мепайвандад ===== */}
      <section className="text-white">
        <div className="mx-auto max-w-6xl flex flex-col gap-2 px-4 pt-3 pb-0 sm:pt-3">
          <h1 className="sr-only">{t("heroTitle")}</h1>

          {/* 🔍 Ҷустуҷӯ — КАЛОН, мисли persshop (аз ҳар дастгоҳ кор мекунад) */}
          <div className="relative">
            {/* Иконка: `z-10` зарур аст → `backdrop-blur` дар input stacking context
                месозад ва бе z-index иконка аз паси фони input пинҳон мемонад. */}
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 z-10
                             text-white/70">
              <Ic icon={Search} />
            </span>
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t("searchPlaceholderShort")}
              aria-label={t("search")}
              className="w-full h-[46px] rounded-2xl bg-white/[0.16] backdrop-blur-sm
                         border border-white/25 pl-10 pr-9
                         text-sm font-medium text-white
                         placeholder:text-white/70
                         shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]
                         outline-none focus:ring-2 focus:ring-white/50
                         focus:bg-white/25 transition"
            />
            {query && (
              <button
                onClick={() => {
                  setSearchInput("");
                  setQuery("");
                }}
                aria-label={t("clear")}
                className="absolute right-2 top-1/2 -translate-y-1/2 grid place-items-center
                           w-7 h-7 rounded-full bg-white/20 text-white hover:bg-white/30
                           transition active:scale-95 focus-visible:outline-none
                           focus-visible:ring-2 focus-visible:ring-white/70"
              >
                <Ic icon={X} />
              </button>
            )}
          </div>

          {/* ⭐️ Тикери тақризҳо — бейҷа │ НОМИ харидорони отзивдор (мисли persshop) */}
          <div className="mb-3 sm:mb-6"><TrustTicker items={tickerItems} badge={ratingBadge} /></div>
        </div>
      </section>

      {/* 📉 20.12.2026 (талаби соҳиб «scroli ziyoti»): pb-88-и беҳуда
          (ҷои навигатсия — ҳоло сугроб медиҳад) бардошта шуд → байни
          бозиҳо ва футер танҳо `mt-14`-и футер мемонад. */}
      <div className="mx-auto max-w-6xl flex flex-col gap-6 px-4">
        {/* Се блоки болои саҳифа: баннери пеналти, бонус ва карусели промо. */}
        <div className="-mt-1 sm:mt-0 space-y-6">
          {/* ⚽ Промо-баннери Пеналти → /penalty */}
          <PenaltyPromo />

          {/* 🎁 Бонуси пур кардан */}
          <BonusCard />

          {/* ===== 🎠 БАННЕР ===== */}
          {!loading && !error && promo.length > 0 && (
            <PromoCarousel games={promo} />
          )}
        </div>

        {/* ===== РӮЙХАТИ БОЗИҲО ===== */}
        <section id="games" className="mt-2 sm:mt-6 scroll-mt-20">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2.5">
            {/* 🎮 Сарлавҳа — икона дар badge-и gradient + матни зебо */}
            <h2 className="text-base sm:text-xl font-extrabold tracking-tight inline-flex items-center gap-2.5">
              <span className="grid h-8 w-8 sm:h-9 sm:w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-md shadow-brand-500/35">
                <Ic icon={Gamepad2} size="sm" />
              </span>
              <span className="bg-gradient-to-r from-slate-900 to-slate-600 bg-clip-text text-transparent dark:from-white dark:to-slate-400">
                {query ? t("resultsFor") : t("chooseGame")}
              </span>
            </h2>

          </div>

          {loading && (
            <div className="games-grid">
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="h-28 sm:h-32 animate-pulse bg-slate-100 rounded-[22%]" />
              ))}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="card p-6 text-center text-rose-600 max-w-[420px] mx-auto"
            >
              <div className="flex justify-center mb-2">
                <Ic icon={TriangleAlert} size="xl" />
              </div>
              <div className="text-sm font-semibold leading-snug">{t("bonusLoadError")}</div>
              {showTech && (
                <details className="mt-3 rounded-2xl bg-rose-50/70 dark:bg-rose-900/20 p-3 text-left">
                  <summary className="cursor-pointer text-xs font-extrabold text-rose-600 dark:text-rose-400">
                    {t("debugDetails")}
                  </summary>
                  <pre className="mt-2 max-h-40 overflow-auto rounded-xl bg-white dark:bg-slate-900 p-3 font-mono text-[10px] leading-relaxed text-rose-700 dark:text-rose-300 whitespace-pre-wrap break-all">
                    {`GET /api/games → ${errorStatus || "?"} · ${error}`}
                  </pre>
                </details>
              )}
              <div className="mt-4">
                <button
                  type="button"
                  className="btn-ghost w-full min-h-[44px] rounded-2xl"
                  onClick={handleRetry}
                  disabled={loading}
                >
                  {loading ? (
                    <Ic icon={RefreshCw} size="sm" className="animate-spin" />
                  ) : (
                    <Ic icon={RefreshCw} size="sm" />
                  )}
                  {t("retry")}
                </button>
              </div>
            </div>
          )}

          {/* Ҳангами ҷустуҷӯ — натиҷа ёфт нашуд */}
          {!loading && !error && tiles.length === 0 && (
            <div className="card p-8 text-center">
              <div className="flex justify-center mb-2 text-slate-300">
                <Ic icon={SearchX} size="2xl" />
              </div>
              <div className="font-semibold">{t("noResults")}</div>
              {query && (
                <button
                  onClick={() => setQuery("")}
                  className="btn-ghost mt-4 text-sm"
                >
                  {t("cancel")}
                </button>
              )}
            </div>
          )}

          {!loading && !error && tiles.length > 0 && (
            <div className="games-grid">
              {tiles.map((g, i) => (
                <GameCard
                  key={g.id}
                  game={g}
                  priority={i < WARM_FIRST}
                  destination={g.id === -1 ? "/game/free-fire?group=likes" : undefined}
                  /* 🎞️ scroll-reveal аз рӯи САТР: 4 айкон дар сатр → ҳамзамон */
                  revealIndex={i}
                />
              ))}
            </div>
          )}
        </section>

        {/* ===== 4) ПЛИТКАҲОИ РАҚАМ ===== */}
        {/* 🎯 ЛАЙКҲО — БАХШИ АЛОҲИДА: ҳаҷм мисли кортҳои бозӣ, РАСМИ ВОҚЕӢ */}
        {/* Ислоҳи соҳиб 03.12.2026: пеш `sm:hidden` → ДАР КОМПЮТЕР ПИНҲОН БУД.
            Ҳоло дар ҳамаи экранҳо намоянда + ҳамҷӯш бо сеткаи бозиҳо
            (4 / 6 / 9 сутун), то тилла дар ҳамон ростӣ бо кортҳо баромада ояд. */}
        {/* Legacy markup kept only for a safe rollback; the visible tile is now in games-grid. */}
        <section className="hidden" aria-label={t("secLikes")}>
          <div className="grid grid-cols-4 gap-x-3 gap-y-5 sm:grid-cols-6 sm:gap-x-5 lg:grid-cols-9 lg:gap-x-5">
            <Link
              to="/game/free-fire?group=likes"
              aria-label={t("secLikes")}
              className="w-tile group relative flex flex-col items-center gap-1.5
                         w-full max-w-[100px] sm:max-w-[110px] mx-auto
                         transition active:scale-[0.96] focus-visible:outline-none
                         focus-visible:ring-2 focus-visible:ring-brand-400 rounded-xl"
            >
              <span className="w-full aspect-square rounded-[22%] relative shrink-0
                             overflow-hidden ring-1 ring-white/70
                             shadow-[0_10px_22px_-10px_rgba(37,99,235,0.45)]
                             group-hover:scale-[1.04] group-hover:shadow-[0_14px_28px_-10px_rgba(37,99,235,0.55)]
                             transition duration-200">
                <img
                  src="/images/likes/heart-fire.webp?v=20261120"
                  alt=""
                  aria-hidden
                  className="w-full h-full object-cover"
                />
              </span>
              {/* ❄️ ШОХАИ БАРФИ ҲАР ПЛИТКА (дефект 1) — узви худи плитка,
                  aria-hidden, pointer-events:none, CLS = 0.
                  `overflow-hidden` дар иконка НЕСТ → шоха бурида намешавад. */}
              <span aria-hidden="true" data-variant={2} className="w-tile-cap" />
                {/* 🆕 NEW — 10 рӯз (20—30.11.2026); берун аз расм, то бурида нашавад */}
                {Date.now() < Date.parse("2026-11-30T23:59:59+05:00") && (
                  <span className="absolute -top-2 -right-3 z-10 inline-flex items-center justify-center
                                   rounded-full border-2 border-white bg-white px-2 py-0.5
                                   text-[10px] font-extrabold leading-none text-rose-600 shadow-md">
                    NEW
                  </span>
                )}
              <span className="w-full text-[11px] sm:text-xs font-bold leading-tight line-clamp-2
                               text-center text-slate-800 dark:text-white">
                {t("secLikes")}
              </span>
            </Link>
          </div>
        </section>

        {/* Огоҳиномаи бехатарӣ — танҳо агар KEEP_BANNER_ON_HOME = true бошад */}
        {KEEP_BANNER_ON_HOME && (
          <div className="mt-8 mb-4 rounded-2xl bg-amber-50/80 border border-amber-200 p-4 sm:p-5 text-sm text-amber-900 flex items-center gap-3">
            <Ic icon={ShieldAlert} size="md" className="text-amber-500" />
            <span className="font-medium">{t("secureNote")}</span>
          </div>
        )}

        {/* 👥 Муштариёни воқеӣ ва ⭐ тақризҳо → акнун дар саҳифаи алоҳидаи /reviews */}
      </div>
    </div>
  );
}

/** Плиткаи рақам/матн */
function Tile({
  icon,
  value,
  label,
  color = "text-brand-700",
}: {
  icon: React.ReactNode;
  value?: string;
  label: string;
  color?: string;
}) {
  return (
    <div className="card p-4 text-center flex flex-col items-center justify-center min-h-[96px]">
      <div className="grid place-items-center mb-1">{icon}</div>
      {value != null && (
        <div className={`text-xl font-black tabular-nums ${color}`}>
          {value}
        </div>
      )}
      <div className="text-[11px] font-semibold text-slate-500 leading-tight mt-0.5">
        {label}
      </div>
    </div>
  );
}
