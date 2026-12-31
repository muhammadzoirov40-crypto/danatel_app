import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { Frown, Gem } from "lucide-react";
import { api, gamePath, peekCached } from "../api/client";
import type { Game, Product } from "../types";
import OrderForm from "../components/OrderForm";
import GameLogo from "../components/GameLogo";
import BackButton from "../components/BackButton";
import StickyHeader from "../components/StickyHeader";
import { useApp } from "../context/AppContext";
import { Ic } from "../components/Icons";
import { PTR_REFRESH_EVENT, type PtrRefreshDetail } from "../components/pull/ptr";

/** Рангҳои баннер барои ҳар бозӣ (мисли PromoCarousel) */
const THEMES: Record<string, { bg: string; art?: string }> = {
  "free-fire": {
    // 🔥 Сурх → норинҷӣ → зарди табангар (тарҳи нав; матни сафед бо скрим хонда мешавад)
    bg: "linear-gradient(115deg,#b91c1c 0%,#ea580c 38%,#f59e0b 72%,#fbbf24 100%)",
    art: "/images/free-fire.webp",
  },
  "pubg-mobile": {
    bg: "linear-gradient(115deg,#2a1a05 0%,#78350f 42%,#b45309 74%,#d97706 100%)",
    art: "/images/pubg-mobile.webp",
  },
  "mobile-legends": {
    bg: "linear-gradient(115deg,#2e1065 0%,#6d28d9 42%,#a21caf 74%,#db2777 100%)",
    art: "/images/mobile-legends.webp",
  },
  "blood-strike": {
    bg: "linear-gradient(115deg,#083344 0%,#0e7490 48%,#06b6d4 100%)",
    art: "/images/blood-strike.webp",
  },
  "arena-breakout": {
    bg: "linear-gradient(115deg,#0f172a 0%,#334155 52%,#475569 100%)",
    art: "/images/arena-breakout.webp",
  },
  "arena-breakout-infinite": {
    bg: "linear-gradient(115deg,#1c1917 0%,#3f3f46 52%,#57534e 100%)",
  },
  "honor-of-kings": {
    bg: "linear-gradient(115deg,#1e1b4b 0%,#4338ca 48%,#7c3aed 100%)",
  },
  "marvel-rivals": {
    bg: "linear-gradient(115deg,#450a0a 0%,#991b1b 48%,#dc2626 100%)",
  },
};
const FALLBACK_BG = "linear-gradient(115deg,#1d4ed8 0%,#2563eb 42%,#4f46e5 100%)";

/** Саҳифаи тафсилоти бозӣ — тарҳи мисли persshop.com */
export default function GameDetail() {
  const { slug = "" } = useParams();
  const { t, lang } = useApp();
  const nav = useNavigate();

  // 🚀 Аз кэш: агар бозӣ қаблан бор шуда бошад → ҲАМОН ЛАҲЗА нишон
  //    дода мешавад (бе скелетон, бе таъхир). Баъд дар замина навсозӣ
  //    мешавад (SWR). Роҳ = `gamePath()` → кэш ва дархост як калид доранд.
  const path = gamePath(slug, lang);
  const cached0 = peekCached<Game>(path);
  const [game, setGame] = useState<Game | null>(() => cached0 ?? null);
  const [loading, setLoading] = useState(() => cached0 == null);
  const [error, setError] = useState("");
  // 💰 Интихоби маҳсулот барои sticky-сумма дар сарчашма
  const [selected, setSelected] = useState<Product | null>(null);

  useEffect(() => {
    let alive = true;
    const cached = peekCached<Game>(path);
    if (cached) {
      // Кэш ҳаст → фавран нишон мекунем ва скелетонро хомӯш мекунем
      setGame(cached);
      setLoading(false);
      setError("");
    } else {
      setGame(null);
      setLoading(true);
      setError("");
    }
    setSelected(null);
    api
      .game(slug, lang)
      .then((d) => alive && setGame(d))
      .catch((e) => {
        // Нокомӣ: агар кэш доштем → маълумоти кӯҳна мемонад (хатогӣ нишон
        // дода намешавад); агар холӣ буд → мисли пешин хатогӣ нишон медиҳем.
        if (alive && !cached) setError(e?.message ?? t("error"));
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [slug, lang, t, path]);

  useEffect(() => {
    const onRefresh = (event: Event) => {
      const detail = (event as CustomEvent<PtrRefreshDetail>).detail;
      if (!detail) return;
      detail.handled = true;
      const refresh = api.game(slug, lang).then((next) => {
        setGame(next);
        setError("");
      });
      detail.waiters.push(refresh);
    };
    window.addEventListener(PTR_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(PTR_REFRESH_EVENT, onRefresh);
  }, [slug, lang]);

  const theme = useMemo(
    () => THEMES[slug] ?? (slug === "free-fire-b2b" ? THEMES["free-fire"] : {}),
    [slug],
  );
  const bg = theme.bg ?? FALLBACK_BG;
  const isFreeFireB2B = slug === "free-fire-b2b";
  const displayName = isFreeFireB2B ? "Toplane B2B" : game?.name ?? "";

  // SEO-и ҳар бозӣ бояд аз metadata-и root ҷудо бошад. Ин title/canonical-ро
  // ҳангоми иваз шудани slug нав мекунад, бе тағйири маълумоти бозӣ ё API.
  useEffect(() => {
    if (!game) return;
    const title = `${game.name} — донат ва маҳсулоти бозӣ | Donatshop`;
    const description = `Маҳсулоти ${game.name}-ро дар Donatshop интихоб кунед. Таҳвили зуд ва пардохти маҳаллӣ.`;
    const canonical = `${window.location.origin}/game/${encodeURIComponent(slug)}`;
    document.title = title;
    const setMeta = (attr: "name" | "property", key: string, value: string) => {
      const selector = `meta[${attr}="${key}"]`;
      let node = document.head.querySelector<HTMLMetaElement>(selector);
      if (!node) {
        node = document.createElement("meta");
        node.setAttribute(attr, key);
        document.head.appendChild(node);
      }
      node.content = value;
    };
    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "canonical";
      document.head.appendChild(link);
    }
    link.href = canonical;
    setMeta("name", "description", description);
    setMeta("property", "og:url", canonical);
    setMeta("property", "og:title", title);
    setMeta("property", "og:description", description);
    setMeta("name", "twitter:title", title);
    setMeta("name", "twitter:description", description);
    return () => {
      const defaultTitle = "Donatshop — Донати бозиҳо: Free Fire, PUBG Mobile, Mobile Legends";
      const defaultDescription = "Донати бозиҳо дар Тоҷикистон: Free Fire, PUBG Mobile, Mobile Legends, Blood Strike. Пардохти маҳаллӣ, таҳвили фаврӣ.";
      document.title = defaultTitle;
      link.href = `${window.location.origin}/`;
      setMeta("name", "description", defaultDescription);
      setMeta("property", "og:url", `${window.location.origin}/`);
      setMeta("property", "og:title", defaultTitle);
      setMeta("property", "og:description", defaultDescription);
      setMeta("name", "twitter:title", "Donatshop — Донати бозиҳо");
      setMeta("name", "twitter:description", "Донати бозиҳо дар Тоҷикистон: Free Fire, PUBG Mobile, Mobile Legends.");
    };
  }, [game, slug, lang]);
  // 🖼️ Баннер — танҳо расм + номи бозӣ (навиштаҳои иловагӣ бардошта шуд, соҳиб 21.11.2026)

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
        {/* ← Ҳамеша дастрас: корбар дар вақти боргирӣ низ баргардад */}
        <BackButton iconOnly className="mb-4" />
        <div className="rounded-3xl h-56 sm:h-72 animate-pulse" style={{ background: FALLBACK_BG }} />
        <div className="grid grid-cols-1 gap-5 mt-5">
          <div className="rounded-3xl h-96 animate-pulse bg-white" />
        </div>
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="mb-4 flex justify-start">
          <BackButton iconOnly />
        </div>
        <div className="card p-6">
          <div className="flex justify-center mb-3 text-slate-300">
            <Ic icon={Frown} size="2xl" strokeWidth={1.75} />
          </div>
          <p className="text-slate-600 mb-6">{error || t("notFound")}</p>
          <Link to="/home" className="btn-primary">
            {t("goHome")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* 📌 Сари саҳифаи ҲАМЕШАГӢ (талаби соҳиб 23.11.2026 «hama vaqt»).
          09.12.2026: `always` → ДАР ҲАМАИ андозаҳо (десктоп/планшет ҳам ←)
          + `sticky` (дар симуляторҳое, ки `fixed`-ро мешикананд, ҳамеша дида
          мешавад). Аз дохили контейнер БАРДОШТА ШУД → паҳнии пурра. */}
      <StickyHeader title={displayName} always />
      <div className="mx-auto max-w-6xl px-3 sm:px-4 pt-[calc(1rem_+_env(safe-area-inset-top,0px))] pb-5 sm:pb-8">
      {/* ============ САРПӯШИ БОЗӢ (COVER) ============ */}
      <div
        className="relative rounded-3xl overflow-hidden shadow-[0_22px_50px_-25px_rgba(37,99,235,0.7)] mb-4"
        style={{ background: bg }}
      >
        {/* Тасвири бозӣ дар тарафи рост бо маска */}
        {theme.art && (
          <img
            src={theme.art}
            alt=""
            aria-hidden
            className="pointer-events-none absolute right-0 top-0 h-full w-[55%] sm:w-[45%] object-cover opacity-40 sm:opacity-55"
            style={{
              maskImage:
                "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.5) 35%, #000 85%)",
              WebkitMaskImage:
                "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.5) 35%, #000 85%)",
            }}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = "none";
            }}
          />
        )}

        {/* Ҳалқаҳои диагоналӣ */}
        <div
          className="absolute inset-0 opacity-25 pointer-events-none"
          style={{
            backgroundImage:
              "repeating-linear-gradient(115deg, rgba(255,255,255,0.22) 0 2px, transparent 2px 26px)",
          }}
        />

        {/* 🌑 Скрими тира аз чап — матни сафед бояд WCAG AA хонда шавад */}
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/25 to-transparent pointer-events-none"
        />

        {/* Мазмуни сарпӯш */}
        <div className="relative p-5 sm:p-8 text-white">
          {/* ← САРЛАВҲА: [← иконка] [номи бозӣ] ДАР ЯК САТР.
               Мобилӣ: ← + ном ДАР САР ҲАМЕША (сари сафед) → ин сатр
               (дар сарпӯш) танҳо дар десктоп мемонад. */}
          <div className="mt-3 mb-3 hidden items-center gap-2.5 flex-wrap md:flex">
            <BackButton iconOnly />
            {/* «Free ...» дар320 бурида мешуд (талаби соҳиб 11.11.2026
                «inhoro realni kun» = номи воқеии пурра): мобилӣ text-xl */}
            <h1 className="min-w-0 flex-1 truncate text-xl sm:text-4xl font-extrabold leading-tight drop-shadow-sm">
              {displayName}
            </h1>
          </div>
          <div className="flex items-start gap-4 sm:gap-6">
            <div className="shrink-0">
              {/* 🚀 priority → eager + fetchPriority=high: иконкаи бозӣ
                  дар саҳифаи фармоиш ҲЕШАМАН бор мешавад (на lazy/IO). */}
              <GameLogo game={game} size="hero" priority />
            </div>
          </div>
        </div>
      </div>

      {/* ============ МАЗМУН — 2 СУТУН ============ */}
      <div className="grid grid-cols-1 gap-5">
        {/* Формаи фармоиш — паҳлӯйӣ */}
        <div>
          <OrderForm
            game={game}
            selected={selected}
            onSelected={setSelected}
            onCreated={(id, paymentUrl) => {
              // 📌 Аввал саҳифаи фармоиш (Image 1: «Фармоиш сохта шуд») кушода мешавад
              nav(`/order/${id}`);
              // 💳 Баъди «Идома» (BankPicker) → бевосита ба линки пардохти DC
              //    дар таби нав (ҳамон усули TopUpModal). Агар блокер popup-ро
              //    бигирад → тугмаи «Пардохт» + «Линки пардохт» дар ҳамон саҳифа
              //    боқӣ мемонад (пардохт ҳеҷ гоҳ бе роҳ намемонад).
              if (paymentUrl) {
                window.open(paymentUrl, "_blank", "noopener,noreferrer");
              }
            }}
          />
        </div>
      </div>
      </div>
    </>
  );
}
