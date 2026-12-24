import { useEffect, useRef } from "react";
import type { SnowIntensity, SnowSize, SnowSpeed } from "../../types";

/**
 * ☃️ CANVAS-И БАРФ — ягона canvas барои тамоми саҳифа.
 *
 * ТАЛАБОТҲОИ ТЕХНИКӢ (ҳама иҷро шудааст):
 *  • `position: fixed; pointer-events: none; z-index: 15`
 *    → ҲЕҶ ГОҲ кликро намегирад ва ДАР ЗЕРИ ҳамаи модалҳо (≥30) аст.
 *  • Шиддат → шумораи зарраҳо аз `width × height` ҳисоб мешавад
 *    (мобил камтар, десктоп бештар) — на як адади устувор.
 *  • `devicePixelRatio` = MAX 2 → дар экранҳои 4K бори кор намешавад.
 *  • Андоза/суръат/дрифт ҳар як зарра ТАҒЙИРЁБАНДА + дур (blur) = нопадид.
 *  • `visibilitychange` → ҳангоми пинҳон будани таб пауза (энергия сарф намешавад).
 *  • `prefers-reduced-motion: reduce` → танҳо як кадр (бе ғалтак).
 *  • `data-anim="off"` → ҲЕҶ ГОҲ барф (мувофиқи танзими саҳифа).
 *  • CLS = 0 → `position: fixed`, ҳеҷ ҷойгузаркунии ҷузъҳо нест.
 *  • Дар мобил танҳо вақте ки админ `mobileSnow`-ро фаъол кардааст.
 */

/** Зарра дар 1px² — шиддати барф */
const RATE: Record<SnowIntensity, number> = {
  low: 0.000055,
  medium: 0.000105,
  high: 0.00017,
};

/** Андозаи зарра (коэффициент ба шишаи миёна) */
const SIZE_K: Record<SnowSize, number> = {
  small: 0.68,
  medium: 1,
  large: 1.55,
};

/** Суръати афтодан (коэффициент) */
const SPEED_K: Record<SnowSpeed, number> = {
  slow: 0.55,
  medium: 1,
  fast: 1.8,
};

/** Ҳадди шумораи зарраҳо: дар телефон таъсири оромтар ва сабуктар аст. */
const MAX_FLAKES_DESKTOP = 220;
const MAX_FLAKES_MOBILE = 96;

interface Flake {
  x: number;
  y: number;
  r: number;   // шиша (px)
  sp: number;  // суръати поён (px/кадр)
  dr: number;  // шиддати дрифт (px)
  ph: number;  // фазаи мавҷи амудӣ
  al: number;  // шаффофият
  far: boolean; // дур → таркиши мулоим (blur)
}

/** Sprite-и ягона: таркиши мулоим → «дур будан» бе `ctx.filter` (суръат) */
function makeSoftSprite(size: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  if (!g) return c;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.95)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  g.fill();
  return c;
}

export default function SnowCanvas({
  intensity,
  size,
  speed,
  mobileSnow,
}: {
  intensity: SnowIntensity;
  size: SnowSize;
  speed: SnowSpeed;
  mobileSnow: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const root = document.documentElement;
    const animOff = root.getAttribute("data-anim") === "off";
    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      root.getAttribute("data-anim") === "reduced";
    const isMobile = () => window.matchMedia("(max-width: 640px)").matches;

    // 🚫 Ҳолатҳое, ки барф НАБОЯД ояд
    if (animOff) return;
    if (isMobile() && !mobileSnow) return;

    const sizeK = SIZE_K[size];
    const speedK = SPEED_K[speed];
    const soft = makeSoftSprite(32);
    let flakes: Flake[] = [];
    let w = 0;
    let h = 0;
    let raf = 0;
    let phase = 0;
    let resizeTimer: number | undefined;

    const makeFlake = (anywhere: boolean): Flake => {
      // Дур = хурд + суст + каме шаффоф → таҳш-и чуқурӣ (depth)
      const far = Math.random() < 0.45;
      const r = (far ? 0.7 + Math.random() * 1.1 : 1.7 + Math.random() * 2.1) * sizeK;
      return {
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : -r - Math.random() * 40,
        r,
        sp:
          ((far ? 0.22 : 0.55) + Math.random() * (far ? 0.35 : 0.75)) * speedK,
        dr: 0.12 + Math.random() * 0.5,
        ph: Math.random() * Math.PI * 2,
        al: far ? 0.3 + Math.random() * 0.3 : 0.6 + Math.random() * 0.4,
        far,
      };
    };

    const seed = () => {
      const mobile = isMobile();
      const density = mobile ? RATE[intensity] * 0.65 : RATE[intensity];
      const target = Math.min(
        mobile ? MAX_FLAKES_MOBILE : MAX_FLAKES_DESKTOP,
        Math.max(mobile ? 14 : 24, Math.round(w * h * density)),
      );
      flakes = new Array(target);
      for (let i = 0; i < target; i++) flakes[i] = makeFlake(true);
    };

    const resize = () => {
      // DPR ≤ 2 — дар Retina/4K беш аз 2 бор намешавад
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
      if (reduced) drawFrame(); // бе ғалтак — як кадри тоқиф
    };

    const drawFrame = () => {
      ctx.clearRect(0, 0, w, h);
      phase += 1;
      for (const f of flakes) {
        f.y += f.sp;
        f.x += Math.sin(f.ph + phase * 0.012) * f.dr;
        if (f.y - f.r > h) {
          f.y = -f.r;
          f.x = Math.random() * w;
        } else if (f.x < -12) f.x = w + 12;
        else if (f.x > w + 12) f.x = -12;

        if (f.far) {
          // Дур = таркиши мулоим (бе ctx.filter — суръат)
          const d = f.r * 3.4;
          ctx.globalAlpha = f.al;
          ctx.drawImage(soft, f.x - d / 2, f.y - d / 2, d, d);
        } else {
          ctx.globalAlpha = f.al;
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    const loop = () => {
      drawFrame();
      raf = window.requestAnimationFrame(loop);
    };

    // ⏸️ Таб пинҳон → пауза (энергия сарф намешавад)
    const onVisibility = () => {
      if (document.hidden) {
        if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
      } else if (!reduced && !raf) {
        raf = window.requestAnimationFrame(loop);
      }
    };

    const onResize = () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 160);
    };

    resize();
    if (!reduced) raf = window.requestAnimationFrame(loop);

    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      if (resizeTimer) window.clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      ctx.clearRect(0, 0, w, h);
    };
  }, [intensity, size, speed, mobileSnow]);

  // Компонент ТАНҲО ҳангоми `enabled=true` содда мешавад →
  // ҳангоми «Хомӯш» ҳеҷ canvas вуҷуд надорад (осори боқимона = 0).
  return (
    <canvas
      id="winter-snow"
      ref={ref}
      aria-hidden="true"
      data-intensity={intensity}
      data-size={size}
      data-speed={speed}
    />
  );
}
