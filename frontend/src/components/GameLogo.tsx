import { useEffect, useRef, useState } from "react";
import { Gamepad2 } from "lucide-react";
import { Ic } from "./Icons";

/** Фолбэк: агар расм нобурд → иконкаи касбии бозӣ (на emoji) */
function GamepadFallback() {
  return <Ic icon={Gamepad2} size="xl" strokeWidth={1.75} className="text-white/70" />;
}

interface Props {
  /**
   * Танҳо ном + расм кофист (мисли корти фармоиш: `Game` пурра лозим нест).
   * `thumb` / `thumb_srcset` аз API меоянд (144/288 WebP, ҳамон-маҳаллӣ);
   * агар набошанд → ба `image_url`-и кӯҳна бармегардем.
   */
  game: {
    slug?: string;
    name: string;
    image_url?: string | null;
    thumb?: string | null;
    thumb_srcset?: string | null;
  };
  /** Андоза: "card" (саҳифаи асосӣ) | "hero" (тафсилот) */
  size?: "card" | "hero";
  /**
   * Сатрҳои аввали намоянда → `loading="eager"` + `fetchpriority="high"`.
   * ❗ Пеш ҲАМА `loading="lazy"` буд → рӯйхати аввал ҳам мунтазир мешуд
   *    ва «муробои кабури холӣ»-и дароз пайдо мешуд.
   */
  priority?: boolean;
}

/** `sizes` барои ҳар андозаи қутти (4 / 6 / 9 сутун). */
const SIZES: Record<"card" | "hero", string> = {
  // cell ≈ 77px дар мобилӣ (4 сутун), 118px дар md → srcset 144w/288w интихоб мекунад
  card: "(max-width: 640px) 24vw, (max-width: 1024px) 15vw, 118px",
  hero: "(max-width: 640px) 80px, 112px",
};

/**
 * Тасвири бозӣ — мисли persshop.com.
 * - Чоркунҷаи мудаввар (squircle) бо тасвири пурра (`object-cover`)
 * - Сурхи сафед + сояи кабуд  ← ТАРҲИ КУХНА, ДАСТ НАЗАРДОД
 * - 🦴 СKELETON ҳангоми боркунӣ (ба ҷои муробои кабури холӣ) → fade-in
 * - 🚀 IO бо `rootMargin=100%` → боркунӣ **1 экран пеш** аз намоиш
 * - 🔁 Як бор такрор + баъд иконкаи фолбэк
 */
export default function GameLogo({ game, size = "card", priority = false }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  /** IO гуфт: 1 экран наздик аст → оғоз кун */
  const [near, setNear] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Ҳамаи расмҳои бозӣ аз assets-и худи сайт меоянд. URL-и provider/CDN ҳамчун
  // image fallback дигар истифода намешавад, то privacy, CSP ва устувории UI нигоҳ дошта шавад.
  const localRoblox = /roblox/i.test(game.name)
    ? "/assets/roblox/roblox-logo-2025-256.png?v=20261221-wikimedia-roblox-v2"
    : null;
  const localRobloxSrcSet = /roblox/i.test(game.name)
    ? "/assets/roblox/roblox-logo-2025-256.png?v=20261221-wikimedia-roblox-v2 256w, /assets/roblox/roblox-logo-2025-512.png?v=20261221-wikimedia-roblox-v2 512w"
    : null;
  const localImage = game.image_url?.startsWith("/") ? game.image_url : null;
  // B2B-и Free Fire ҳамон иконкаи локалии бозии асосиро истифода мебарад;
  // барои он файли дуюм ё тасвири беруна бор намекунем.
  const sharedThumb =
    game.slug === "free-fire-b2b" ? "/thumbs/free-fire-144.webp" : game.thumb;
  const sharedThumbSrcSet =
    game.slug === "free-fire-b2b"
      ? "/thumbs/free-fire-144.webp 144w, /thumbs/free-fire-288.webp 288w"
      : game.thumb_srcset;
  const primary = localRoblox || sharedThumb || localImage || null;
  const secondary = null;
  /**
   * Зинаи фолбэк: 0 = asset-и маҳаллӣ → 1 = иконкаи фолбэк.
   */
  const [stage, setStage] = useState(0);
  const src = stage === 0 ? primary : secondary;
  const srcSet =
    stage === 0 ? localRobloxSrcSet || sharedThumbSrcSet || undefined : undefined;
  const failed = stage > 1 || !src;

  /** Оё бояд расмро воқеан бор кард? */
  const shouldLoad = !!src && !failed && (priority || near);

  // 🎯 IntersectionObserver — 100% қутти = ~1 экран пеш аз намоиш
  useEffect(() => {
    if (shouldLoad) return;
    const el = boxRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true); // браузари кӯҳна → беҳтараш бор кунем
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setNear(true);
            io.disconnect();
          }
        }
      },
      { rootMargin: "100% 0px 100% 0px", threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shouldLoad]);

  const box =
    size === "hero"
      ? "w-20 h-20 sm:w-28 sm:h-28 rounded-[24%]"
      : "w-full aspect-square rounded-[22%]";

  const showImage = shouldLoad && !failed;

  return (
    <div
      ref={boxRef}
      className={`${box} relative grid place-items-center overflow-hidden
                  bg-gradient-to-br from-brand-100 to-brand-200
                  ring-1 ring-white/70
                  shadow-[0_10px_22px_-10px_rgba(37,99,235,0.45)]
                  group-hover:scale-[1.04] group-hover:shadow-[0_14px_28px_-10px_rgba(37,99,235,0.55)]
                  transition duration-200`}
    >
      {/* 🦴 SKELETON — танҳо вақте ки расм ҳанӯз дар роҳ аст (холӣ/дастназаридод → муробои
          маъмулӣ, ки ҳеҷ кас намебинад). Ҳамон андоза, ҳамон шакл → 0 CLS. */}
      {shouldLoad && !loaded && (
        <span
          aria-hidden
          className="absolute inset-0 animate-pulse
                     bg-gradient-to-br from-brand-200/80 via-brand-100/60 to-brand-300/80"
        />
      )}

      {showImage ? (
        <img
          // key → ҳар зиннаи фолбэк аз нав насб мешавад (хато дар cache намемонад)
          key={stage}
          // 🚀 `fetchpriority` бо ref гузошта мешавад: React 18 онро ҳамчун
          //    атрибути маълум намешиносад (React 19 лозим аст), вале дар ҳамон
          //    commit-и `src` месет → браузер пеш аз оғози fetch мебинад.
          ref={(el) => {
            if (el) {
              (el as HTMLImageElement & { fetchPriority?: string }).fetchPriority =
                priority ? "high" : "auto";
            }
          }}
          src={src as string}
          srcSet={srcSet}
          sizes={srcSet ? SIZES[size] : undefined}
          alt={game.name}
          // 📐 эксплиситӣ → браузер ҷои тасвирро пешакӣ медонад → 0 CLS
          width={size === "hero" ? 112 : 144}
          height={size === "hero" ? 112 : 144}
          // 🚀 сатрҳои аввал: eager; боқимонда: lazy + decoding async
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            // Asset-и маҳаллӣ ноком шуд → иконкаи бетараф нишон дода мешавад.
            setStage((s) => s + 1);
          }}
          className={`w-full h-full object-cover transition-opacity duration-300
                      ${loaded ? "opacity-100" : "opacity-0"}`}
        />
      ) : (
        /* Иконкаи фолбэк: ҳарду манба ноком шуданд ё расм аслан нест */
        failed && <GamepadFallback />
      )}
    </div>
  );
}
