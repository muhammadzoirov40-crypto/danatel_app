import { useEffect, useRef, useState } from "react";
import * as m from "framer-motion/m";
import { Link } from "react-router-dom";
import { ArrowRight, Gamepad2 } from "lucide-react";
import type { Game } from "../types";
import { useApp } from "../context/AppContext";
import { Ic } from "./Icons";
import { useReducedMotion } from "./ui/micro";

/**
 * 🎠 Баннери промо — мисли persshop.com:
 *   - Тасвири бозӣ дар тарафи рост мебарояд (bleed)
 *   - Chip + рақами калон + зерматн + тугма дар чап
 *   - Ҳар бозӣ ранги худро дорад (мисли MLBB бунафш, FF норанҷӣ...)
 *   - Нуқтаҳо + ҳаракати худкор (5 сония; ҳангоми ламс таваққуф мекунад)
 *   - 🛞 Ҳаракати ҳамвори слайд ба чап (1 сония) — то дида шавад
 *   - ✨ Скелетони дурахшон то бор шудани тасвир; ҳама ҳаракат ҳангоми
 *     prefers-reduced-motion қатъ мешавад
 */

/** Рангҳои баннер аз рӯи slug (мисли persshop) */
const THEMES: Record<string, string> = {
  "free-fire":
    "linear-gradient(115deg,#7c2d12 0%,#c2410c 42%,#ea580c 72%,#f59e0b 100%)",
  "pubg-mobile":
    "linear-gradient(115deg,#2a1a05 0%,#78350f 42%,#b45309 74%,#d97706 100%)",
  "mobile-legends":
    "linear-gradient(115deg,#2e1065 0%,#6d28d9 42%,#a21caf 74%,#db2777 100%)",
  "blood-strike":
    "linear-gradient(115deg,#083344 0%,#0e7490 48%,#06b6d4 100%)",
  "arena-breakout":
    "linear-gradient(115deg,#0f172a 0%,#334155 52%,#475569 100%)",
  "arena-breakout-infinite":
    "linear-gradient(115deg,#1c1917 0%,#3f3f46 52%,#57534e 100%)",
  "honor-of-kings":
    "linear-gradient(115deg,#1e1b4b 0%,#4338ca 48%,#7c3aed 100%)",
  "marvel-rivals":
    "linear-gradient(115deg,#450a0a 0%,#991b1b 48%,#dc2626 100%)",
};
const FALLBACK =
  "linear-gradient(115deg,#1d4ed8 0%,#2563eb 42%,#4f46e5 100%)";
const ROBLOX_BANNER = "/assets/roblox/roblox-logo-2025-512.png?v=20261221-wikimedia-roblox-v2";
const ROBLOX_TILE = "/assets/roblox/roblox-logo-2025-256.png?v=20261221-wikimedia-roblox-v2";

function isRoblox(game: Game): boolean {
  return game.slug === "roblox" || game.slug === "rubolx" || /roblox/i.test(game.name);
}

function bannerImage(game: Game): string | null {
  return isRoblox(game) ? ROBLOX_BANNER : game.image_url?.startsWith("/") ? game.image_url : null;
}

function tileImage(game: Game): string | null {
  return isRoblox(game) ? ROBLOX_TILE : game.thumb || (game.image_url?.startsWith("/") ? game.image_url : null);
}

function isSlideNear(index: number, active: number, total: number): boolean {
  const distance = Math.abs(index - active);
  return Math.min(distance, total - distance) <= 1;
}

export default function PromoCarousel({ games }: { games: Game[] }) {
  const { t } = useApp();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const [iconFailed, setIconFailed] = useState<Record<string, boolean>>({});
  const reduced = useReducedMotion();
  const pointerStartX = useRef<number | null>(null);
  const n = games.length;

  // Авто-ҳаракат: ҳар 5 сония, аммо ҳангоми ламс/reduced-motion таваққуф.
  useEffect(() => {
    if (n < 2 || paused || reduced) return;
    const id = window.setTimeout(() => setI((v) => (v + 1) % n), 5000);
    return () => window.clearTimeout(id);
  }, [n, i, paused, reduced]);

  if (!n) return null;

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointerStartX.current = event.clientX;
    setPaused(true);
  };
  const handlePointerUp = (event: React.PointerEvent<HTMLElement>) => {
    const start = pointerStartX.current;
    pointerStartX.current = null;
    setPaused(false);
    if (start === null || n < 2) return;
    const delta = event.clientX - start;
    if (Math.abs(delta) < 48) return;
    setI((value) => (value + (delta < 0 ? 1 : -1) + n) % n);
  };

  return (
    <section
      aria-label={t("featured")}
      data-ptr-ignore
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        pointerStartX.current = null;
        setPaused(false);
      }}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      className="w-full h-[154px] sm:h-[178px]"
    >
      <div className="overflow-hidden h-full rounded-3xl shadow-[0_18px_40px_-22px_rgba(37,99,235,0.6)]">
        {/* 🛞 Треки уфуқӣ — слайдҳо дар ҷои худ, translateX ба чап (1s ҳамвор) */}
        <m.div
          className="flex h-full touch-pan-y"
          animate={{ x: `-${i * 100}%` }}
          transition={reduced ? { duration: 0 } : { duration: 0.32, ease: "easeOut" }}
        >
          {games.map((g, idx) => (
            <Link
              key={g.id}
              to={`/game/${g.slug}`}
              className="group relative block w-full h-full shrink-0 overflow-hidden text-white active:scale-[0.995]"
              style={{ background: THEMES[g.slug] ?? FALLBACK }}
            >
              {/* Диагоналии нозук (мисли persshop) */}
              <div
                className="pointer-events-none absolute inset-0 opacity-[0.12]"
                style={{
                  backgroundImage:
                    "repeating-linear-gradient(45deg,#fff 0 2px,transparent 2px 14px)",
                }}
              />

              {/* Тасвири бозӣ — дар рост мебарояд, маски нарм + ken-burns */}
              {isSlideNear(idx, i, n) && bannerImage(g) && (
                <img
                  src={bannerImage(g) as string}
                  alt=""
                  aria-hidden
                  loading={idx === i ? "eager" : "lazy"}
                  // 🚀 `fetchpriority` бо ref мисли GameLogo: React 18 онро
                  //    ҳамчун атрибути маълум намешиносад → ҳушдор дар консол.
                  ref={(el) => {
                    if (el) {
                      (el as HTMLImageElement & { fetchPriority?: string }).fetchPriority =
                        idx === i ? "high" : "low";
                    }
                  }}
                  onLoad={() => setLoaded((v) => ({ ...v, [g.id]: true }))}
                  onError={() => setLoaded((v) => ({ ...v, [g.id]: true }))}
                  className={`banner-img pointer-events-none absolute right-0 top-0 h-full w-[44%] sm:w-[34%] md:w-[30%]
                             ${isRoblox(g) ? "object-contain object-right p-3 sm:p-5" : "object-cover object-right"}`}
                  style={{
                    maskImage:
                      "linear-gradient(to right,transparent 0%,rgba(0,0,0,0.55) 38%,#000 62%,#000 100%)",
                    WebkitMaskImage:
                      "linear-gradient(to right,transparent 0%,rgba(0,0,0,0.55) 38%,#000 62%,#000 100%)",
                  }}
                />
              )}
              {isSlideNear(idx, i, n) && bannerImage(g) && !loaded[g.id] && (
                <span className="promo-shimmer" aria-hidden />
              )}

              {/* ✨ Офтоби нарм барои чуқурӣ — тасвирро зеботар мекунад */}
              <div
                className="pointer-events-none absolute right-0 top-0 h-full w-[50%]"
                style={{
                  background:
                    "radial-gradient(circle at 72% 45%,rgba(255,255,255,0.16),rgba(255,255,255,0.04) 42%,transparent 66%)",
                }}
              />

              {/* Гардиши торикӣ аз чап — барои хондани матн */}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/45 via-black/20 to-transparent" />

              {/* Мундариҷа */}
              <div className="relative z-10 flex h-full min-h-0 flex-col justify-center
                              p-4 sm:p-8 max-w-[74%] sm:max-w-[58%]">
                {/* 🎮 Иконкаи бозӣ — бо заминаи мудаввар (на танҳо геймпад) */}
                <div className="flex w-full min-w-0 items-center gap-2.5">
                  <span
                    className="grid h-12 w-12 sm:h-14 sm:w-14 shrink-0 place-items-center overflow-hidden
                               rounded-2xl border border-white/35 bg-white/15
                               shadow-[0_8px_20px_-8px_rgba(0,0,0,0.65)] backdrop-blur-sm"
                  >
                    {isSlideNear(idx, i, n) && tileImage(g) && !iconFailed[g.id] ? (
                      <img
                        src={tileImage(g) as string}
                        srcSet={isRoblox(g) ? `${ROBLOX_TILE} 256w, ${ROBLOX_BANNER} 512w` : undefined}
                        sizes="56px"
                        alt=""
                        aria-hidden
                        width={56}
                        height={56}
                        loading={idx === i ? "eager" : "lazy"}
                        draggable={false}
                        onError={() =>
                          setIconFailed((v) => ({ ...v, [g.id]: true }))
                        }
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Ic icon={Gamepad2} size="md" className="text-white/80" />
                    )}
                  </span>

                  <span
                    className="inline-flex min-w-0 items-center rounded-full bg-black/40
                               backdrop-blur px-3 py-1 text-[11px] font-extrabold uppercase
                               tracking-wide ring-1 ring-white/20"
                  >
                    <span className="min-w-0 whitespace-nowrap">{g.name}</span>
                  </span>
                </div>

                {/* Рақами калон — нарх + асбоб ДАР ЯК ХАТ */}
                {g.min_price_tjs != null ? (
                  <h3 className="mt-2 text-xl sm:text-4xl font-extrabold leading-none tracking-tight whitespace-nowrap">
                    <span className="text-xs sm:text-base font-bold opacity-85 align-middle mr-1 sm:mr-1.5">
                      {t("from")}
                    </span>
                    <span className="text-2xl sm:text-5xl font-black">
                      {Number(g.min_price_tjs).toLocaleString("tj-TJ")}
                    </span>
                    <span className="ml-1 sm:ml-1.5 text-sm sm:text-xl font-bold opacity-90">
                      {t("currency")}
                    </span>
                    {/* асбоб (масалан «кристалл») — дар ҳамон хат */}
                    {g.currency && (
                      <span className="ml-1 sm:ml-1.5 text-xs sm:text-lg font-semibold opacity-75 align-middle">
                        {g.currency}
                      </span>
                    )}
                  </h3>
                ) : (
                  <h3 className="mt-2 text-2xl sm:text-4xl font-extrabold leading-none tracking-tight">
                    {g.currency}
                  </h3>
                )}

                {/* Тугма */}
                <span
                  className="mt-3.5 inline-flex w-fit items-center gap-2 rounded-full bg-white
                             px-4 py-2 sm:px-5 sm:py-2 text-xs sm:text-sm font-bold text-slate-900
                             shadow-md hover:bg-slate-50 transition duration-200
                             group-active:scale-[0.97] motion-reduce:transition-none"
                >
                  <Ic icon={ArrowRight} size="xs" strokeWidth={2.5} />
                  {t("pay")}
                </span>
              </div>
            </Link>
          ))}
        </m.div>
      </div>

      {/* 🔘 Нуқтаҳо */}
      {n > 1 && (
        <div className="mt-3 flex items-center justify-center gap-1.5">
          {games.map((gg, idx) => (
            <button
              key={gg.id}
              onClick={() => setI(idx)}
              aria-label={gg.name}
              className={`h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none ${
                idx === i ? "w-6 bg-brand-600" : "w-1.5 bg-slate-300 hover:bg-slate-400"
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
