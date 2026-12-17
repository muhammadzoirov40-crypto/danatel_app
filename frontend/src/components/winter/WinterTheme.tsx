import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { WinterTheme as WinterThemeConfig } from "../../types";
import SnowCanvas from "./SnowCanvas";

/**
 * ❄️ МАВЗӮИ ЗИМИСТОН — пайвасткунӣ бо СЕРВЕР.
 *
 * • Танзимот аз `GET /api/public/theme` меояд (ДАТАБЕС), на аз код →
 *   админ тағйир дод → саҳифаи кушода БЕ reload нав мешавад.
 * • Ҳангоми «Хомӯш» ҳамаи классҳо дур мешаванд ва canvas вуҷуд намеёфтад
 *   → ҲЕҶ ГОҲ осори боқимона намемонад (талаби «ролбэк бо як ивазкунанда»).
 * • Ҳангоми баргашт ба таб (visibilitychange) аз нав хонда мешавад →
 *   тағйироти админ дар ҳамон лаҳза пайдо мешавад.
 */

/** Ҳамаи классҳое, ки ин компонент метавонад гузорад — барои тоза кардан */
const WINTER_CLASSES = [
  "winter",
  "winter-caps",
  "winter-icy",
  "winter-snow-low",
  "winter-snow-medium",
  "winter-snow-high",
] as const;

/** Классҳоро ба `<html>` мегузорад. `null` ё `enabled=false` → ҲАМА дур. */
function applyClasses(cfg: WinterThemeConfig | null): void {
  const el = document.documentElement;
  el.classList.remove(...WINTER_CLASSES);
  if (!cfg || !cfg.enabled) return; // 🚫 «Хомӯш» → ҳеҷ осор

  el.classList.add("winter");
  if (cfg.snowCaps) el.classList.add("winter-caps");
  if (cfg.icyStyle) el.classList.add("winter-icy");
  el.classList.add(`winter-snow-${cfg.snowIntensity}`);
}

export default function WinterTheme() {
  const [cfg, setCfg] = useState<WinterThemeConfig | null>(null);

  useEffect(() => {
    let alive = true;

    const load = () => {
      api
        .theme()
        .then((c) => {
          if (!alive) return;
          setCfg(c);
          applyClasses(c);
        })
        .catch(() => {
          /* сервер дастрас нест → зимистон хомӯш мемонад (бе хатогӣ) */
        });
    };

    load();

    // 🔄 Баргашт ба таб → аз нав хондан (тағйироти админро гирифтан)
    const onVisibility = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", onVisibility);

    // 🔄 Админ дар панели идора сабт кард → ҳамин лаҳза дар ҳамон саҳифа
    window.addEventListener("winter-theme-changed", onVisibility);

    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("winter-theme-changed", onVisibility);
      // Ҳангоми нобудшавӣ → ҳамаи классҳо тоза (хатогӣ → барф намемонад)
      applyClasses(null);
    };
  }, []);

  // 🚫 Хомӯш / ҳанӯз номаълум → ҳеҷ canvas нест
  if (!cfg?.enabled) return null;

  return <SnowCanvas intensity={cfg.snowIntensity} mobileSnow={cfg.mobileSnow} />;
}
