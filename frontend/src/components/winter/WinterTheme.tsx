import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { WinterTheme as WinterThemeConfig } from "../../types";
import SnowCanvas from "./SnowCanvas";
import {
  WINTER_CHANGED_EVENT,
  WINTER_PREVIEW_EVENT,
  applyWinterClasses,
} from "./themeClasses";

/**
 * ❄️ МАВЗӮИ ЗИМИСТОН — пайвасткунӣ бо СЕРВЕР.
 *
 * • Танзимот аз `GET /api/public/theme` меояд (ДАТАБЕС), на аз код →
 *   админ тағйир дод → саҳифаи кушода БЕ reload нав мешавад.
 * • Ҳангоми «Хомӯш» ҳамаи классҳо дур мешаванд ва canvas вуҷуд намеёфтад
 *   → ҲЕҶ ГОҲ осори боқимона намемонад (талаби «ролбэк бо як ивазкунанда»).
 * • Ҳангоми баргашт ба таб (visibilitychange) аз нав хонда мешавад →
 *   тағйироти админ дар ҳамон лаҳза пайдо мешавад.
 * • `winter-theme-preview` → пешниҳоди зиндаи админ (бе сабт) ҳамон лаҳза.
 */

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
          applyWinterClasses(c);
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
    window.addEventListener(WINTER_CHANGED_EVENT, onVisibility);

    // 👀 Пешниҳоди зинда (асбоби «Зимняя тема») — БЕ сабт, бевосита
    const onPreview = (e: Event) => {
      const detail = (e as CustomEvent<WinterThemeConfig | null>).detail;
      if (!alive) return;
      if (detail === null) {
        load(); // баромад аз админ → ҳолати воқеии сервер
        return;
      }
      setCfg(detail);
      applyWinterClasses(detail);
    };
    window.addEventListener(WINTER_PREVIEW_EVENT, onPreview);

    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(WINTER_CHANGED_EVENT, onVisibility);
      window.removeEventListener(WINTER_PREVIEW_EVENT, onPreview);
      // Ҳангоми нобудшавӣ → ҳамаи классҳо тоза (хатогӣ → барф намемонад)
      applyWinterClasses(null);
    };
  }, []);

  // 🚫 Хомӯш / ҳанӯз номаълум → ҳеҷ canvas нест
  if (!cfg?.enabled) return null;

  return (
    <SnowCanvas
      intensity={cfg.snowIntensity}
      size={cfg.snowSize}
      speed={cfg.snowSpeed}
      mobileSnow={cfg.mobileSnow}
    />
  );
}
