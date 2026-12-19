import type { WinterTheme } from "../../types";

/**
 * ❄️ ЯГОНА МАНБАИ КЛASSҲОИ ЗИМИСТОН.
 *
 * Ҳам `WinterTheme` (сайти оддӣ) ва ҳам `pages/admin/Winter.tsx`
 * (пешниҳоди зинда) аз ҳамин ҷо истифода мебаранд → классҳо ҲЕҶ ГОҲ
 * аз ҳам ҷудо намешаванд ва «Хомӯш» ҳамеша ҲАМАРО нест мекунад.
 *
 * Классҳо ТАНҲО дар `<html>` гузошта мешаванд:
 *   winter                 → мавзӯи зимистон фаъол (дарвозаи асосӣ)
 *   winter-tiles           → шохаи барф дар ПЛИТКАҲОИ БОЗИ
 *   winter-caps            → шохаи барф дар КОРТҲОИ МАҲСУЛОТ
 *   winter-button-caps     → шохаи барф дар ТУГМАҳо ва чип/табҳо (зимистон-2)
 *   winter-frost           → лёд ва иней дар ПАНЕЛҳо (зимистон-2)
 *   winter-icicles         → ларзишҳои ях дар поёни сарлавҳа
 *   winter-drift           → тухмипоҳандаи барф дар поёни саҳифа
 *   winter-icy             → услуби яхдӯшта (дурахши рамзҳо)
 *   winter-snow-<level>    → шиддати барф
 *   winter-flake-<size>    → андозаи зарра
 *   winter-speed-<speed>   → суръати афтодан
 *   winter-mobile-snow     → барф дар телефон фаъол
 *
 * «Хомӯш» (enabled=false) → ҲАМАИ ин классҳо дур мешаванд →
 * ҲЕҶ ГОҲ як осори боқимона намемонад.
 */
export const WINTER_CLASSES = [
  "winter",
  "winter-tiles",
  "winter-caps",
  "winter-button-caps",
  "winter-frost",
  "winter-icicles",
  "winter-drift",
  "winter-icy",
  "winter-snow-low",
  "winter-snow-medium",
  "winter-snow-high",
  "winter-flake-small",
  "winter-flake-medium",
  "winter-flake-large",
  "winter-speed-slow",
  "winter-speed-medium",
  "winter-speed-fast",
  "winter-mobile-snow",
] as const;

/** Классҳоро ба `<html>` мегузорад. `null` ё `enabled=false` → ҲАМА дур. */
export function applyWinterClasses(cfg: WinterTheme | null): void {
  const el = document.documentElement;
  el.classList.remove(...WINTER_CLASSES);
  if (!cfg || !cfg.enabled) return; // 🚫 «Хомӯш» → ҳеҷ осор

  el.classList.add("winter");
  if (cfg.tileCaps) el.classList.add("winter-tiles");
  if (cfg.snowCaps) el.classList.add("winter-caps");
  if (cfg.buttonCaps) el.classList.add("winter-button-caps");
  if (cfg.frostPanels) el.classList.add("winter-frost");
  if (cfg.icicles) el.classList.add("winter-icicles");
  if (cfg.drifts) el.classList.add("winter-drift");
  if (cfg.icyStyle) el.classList.add("winter-icy");
  if (cfg.mobileSnow) el.classList.add("winter-mobile-snow");
  el.classList.add(`winter-snow-${cfg.snowIntensity}`);
  el.classList.add(`winter-flake-${cfg.snowSize}`);
  el.classList.add(`winter-speed-${cfg.snowSpeed}`);
}

/** Рӯйхати ҳодисаҳо барои ҳамоҳангсозии пешниҳод (админ ↔ саҳифа) */
export const WINTER_PREVIEW_EVENT = "winter-theme-preview";
export const WINTER_CHANGED_EVENT = "winter-theme-changed";

/** Пешниҳоди зинда: танзимоти носабтшуда ҳамон лаҳза дар саҳифа */
export function dispatchWinterPreview(cfg: WinterTheme | null): void {
  window.dispatchEvent(
    new CustomEvent<WinterTheme | null>(WINTER_PREVIEW_EVENT, { detail: cfg }),
  );
}

/** Сабт шуд → аз нав хондан аз сервер (кэш нав мешавад) */
export function dispatchWinterChanged(): void {
  window.dispatchEvent(new Event(WINTER_CHANGED_EVENT));
}
