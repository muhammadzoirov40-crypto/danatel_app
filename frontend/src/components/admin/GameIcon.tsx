/**
 * 🎮 <GameIcon game size /> — расми воқеии бозӣ (app-icon style), БЕ emoji.
 * ═══════════════════════════════════════════════════════════
 * Навбати манбаъ (аввалин дастрас):
 *   1. `game.image_url`
 *   2. `game.thumb`
 *   3. `game.thumb_srcset` → + srcset (144/288 WebP)
 *   4. local `/thumbs/<slug>-144.webp` + `-288` (srcset)   [агар ҳаст]
 *   5. local `/assets/games/<slug>.webp` (+ `-256`, srcset) [агар ҳаст]
 *   6. **ФОЛБЭК**: чоркунҷаи даврашуда бо 1–2 ҳарфи ном, ранги стобил
 *      аз ном ҳисоб мешавад. Ҳеҷ гоҳ emoji ё расми шикаста нишон дода намешавад.
 *
 * ✅ `game.emoji` / `game.icon` (backend) ҲЕҶ ГОҲ чоп НАМЕШАВАД. Backend тағир наёфт.
 * ✅ Radius ~22% · border 1px rgba(0,0,0,.08) · soft shadow · lazy-load ·
 *    explicit width/height · alt = номи бозӣ · currentColor-нест.
 */
import { useEffect, useState, type CSSProperties } from "react";

interface GameIconGame {
  slug?: string | null;
  name?: string | null;
  image_url?: string | null;
  thumb?: string | null;
  thumb_srcset?: string | null;
  /** backend `emoji` — ҲЕҶ ГОҲ чоп намешавад */
  emoji?: string | null;
  icon?: string | null;
}

function hash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

/** ранги стобил аз ном (HSL, хониш/контрасти кофии дорад). */
function stableColor(name: string): string {
  return `hsl(${hash(name) % 360} 55% 42%)`;
}

function initials(name: string): string {
  const s = (name || "").trim();
  if (!s) return "?";
  const parts = s.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  // 1 рақам/1-2 ҳарфи аввал
  const letters = s.replace(/[^\p{L}\p{N}]/gu, "");
  return (letters.slice(0, 2) || s.slice(0, 2)).toUpperCase();
}

export function GameIcon({
  game,
  size = 44,
  className = "",
}: {
  game: GameIconGame;
  size?: number;
  className?: string;
}) {
  const name = (game?.name || game?.slug || "Game").trim();
  const slug = (game?.slug || "").trim();
  const isRoblox = /roblox|rubolx/i.test(`${slug} ${name}`);
  const localRoblox = isRoblox
    ? "/assets/roblox/roblox-logo-2025-256.png?v=20261221-wikimedia-roblox"
    : null;
  const localRobloxSrcSet = isRoblox
    ? "/assets/roblox/roblox-logo-2025-256.png?v=20261221-wikimedia-roblox 256w, /assets/roblox/roblox-logo-2025-512.png?v=20261221-wikimedia-roblox 512w"
    : null;
  const [failed, setFailed] = useState(false);
  const [stage, setStage] = useState(0); // 0→1→2→fallback

  useEffect(() => {
    setFailed(false);
    setStage(0);
  }, [game?.image_url, game?.thumb, slug]);

  const radius = Math.round(size * 0.22);

  // навбати манбаъҳо
  const localImage = game?.image_url?.startsWith("/") ? game.image_url : null;
  const candidates = [
    localRoblox,
    localImage,
    game?.thumb || null,
    slug ? `/thumbs/${slug}-144.webp` : null,
    slug ? `/assets/games/${slug}.webp` : null,
  ].filter(Boolean) as string[];

  const src = candidates[stage] ?? null;

  const srcSet =
    stage === 0 && localRobloxSrcSet
      ? localRobloxSrcSet
      : stage === 0 && game?.thumb_srcset
      ? game.thumb_srcset
      : stage === 0 && game?.thumb
        ? undefined
        : src && src.includes("/thumbs/")
          ? `${src} 1x, ${src.replace("-144.", "-288.")} 2x`
          : undefined;

  const baseStyle: CSSProperties = {
    width: size,
    height: size,
    borderRadius: radius,
    border: "1px solid rgba(0,0,0,.08)",
    boxShadow: "0 1px 3px rgba(15,23,42,.12)",
    flex: "0 0 auto",
    overflow: "hidden",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    verticalAlign: "middle",
  };

  if (!failed && src) {
    return (
      <img
        key={`${src}-${stage}`}
        src={src}
        srcSet={srcSet}
        alt={name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        draggable={false}
        className={className}
        style={{ ...baseStyle, objectFit: "cover" }}
        onError={() => {
          // як бор манбаи дигар → вагарна фолбэки ҳарф (ҲЕҶ emoji/синдада)
          if (stage + 1 < candidates.length) setStage(stage + 1);
          else setFailed(true);
        }}
      />
    );
  }

  // 🔤 ФОЛБЭК: 1-2 ҳарф + ранги стобил (ҲЕҶ emoji)
  return (
    <span
      role="img"
      aria-label={name}
      className={className}
      style={{
        ...baseStyle,
        background: stableColor(name),
        color: "#fff",
        fontWeight: 800,
        fontSize: Math.max(10, Math.round(size * 0.38)),
        letterSpacing: "-.02em",
        textTransform: "uppercase",
        lineHeight: 1,
      }}
    >
      {initials(name)}
    </span>
  );
}

export default GameIcon;
