import { useCallback, useEffect, useState } from "react";

/**
 * 🎞️ МУҚОРАРАИ АНИМАТСИЯ — ягона манбаи ҳақиқӣ барои ҳамаи сатҳҳо.
 *
 * Сатҳҳо (Профил → «Аниматсияҳо»):
 *   • `full`    — «Пурра»: ҳамаи аниматсияҳо (пешфарз дар бештари телефонҳо);
 *   • `reduced` — «Кам»: танҳо эффектҳои кӯтоҳи нарм (ранг/opacity 150–200ms,
 *                 фидбэкҳои тугма/тугмача/аккордеон/toast/спиннер/скелетон),
 *                 ҳаракати калон, parallax ва ҳалқаҳои беохира КАРД НАМЕШАВАНД;
 *   • `off`     — «Хомӯш»: ҳеҷ аниматсия (танҳо ҷавоби оқилонаи UI мемонад).
 *
 * `auto` (пешфарз, ҳеҷ интихоби корбар) → система `prefers-reduced-motion`
 * → `reduced` (НА `off`), вагарна `full`.
 *
 * ✅ Сабаби асосии «аниматсия дар телефон кор намекунад»: телефонҳо
 * (Android «Remove animations», iOS «Reduce Motion», батарея) маҷбур
 * `prefers-reduced-motion: reduce` медиҳанд → блокҳои кӯҳна ҲАМА чизро
 * мекушоданд. Ҳоло онҳо `html[data-anim=...]`-ро истифода мебаранд.
 */

export type AnimLevel = "full" | "reduced" | "off";
export type AnimChoice = AnimLevel | "auto";

const DEVICE_KEY = "danatel_anim";
const LEVELS: AnimLevel[] = ["full", "reduced", "off"];

/** 🔑 Калиди корбар: «ҳар корбар интихоби худ» (localStorage). */
function keyFor(userId?: string | number | null): string {
  return userId === undefined || userId === null || userId === ""
    ? DEVICE_KEY
    : `${DEVICE_KEY}:${userId}`;
}

/** ⚙️ Оё СИСТЕМА (на барнома) талаби кам кардани ҳаракат кардааст? */
export function systemReduced(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  } catch {
    return false;
  }
}

/** 📖 Интихоби ниҳоии корбар (ё `auto` агар ҳанӯз чизе интихоб накарда бошад). */
export function readChoice(userId?: string | number | null): AnimChoice {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(keyFor(userId)) ?? localStorage.getItem(DEVICE_KEY);
  } catch {
    /* localStorage маҳдуд */
  }
  return raw === "full" || raw === "reduced" || raw === "off" ? raw : "auto";
}

/** 🧮 Сатҳи амалӣ: интихоби корбар → вагарна аз рӯи танзимоти система. */
export function effectiveLevel(choice: AnimChoice, sysReduced: boolean): AnimLevel {
  if (choice === "full" || choice === "reduced" || choice === "off") return choice;
  return sysReduced ? "reduced" : "full";
}

/** 📎 Навиштани сатҳ дар `<html data-anim>` → CSS ҳамон лаҳза иваз мешавад. */
export function applyLevel(level: AnimLevel): void {
  try {
    document.documentElement.setAttribute("data-anim", level);
  } catch {
    /* document нест */
  }
}

/** 💾 Интихоби корбар + ҳамчун нусхаи умумии дастгоҳ (барои саҳифаи login). */
export function saveChoice(choice: AnimChoice, userId?: string | number | null): void {
  try {
    const v = choice === "auto" ? "" : choice;
    if (v) {
      localStorage.setItem(keyFor(userId), v);
      localStorage.setItem(DEVICE_KEY, v);
    } else {
      localStorage.removeItem(keyFor(userId));
      localStorage.removeItem(DEVICE_KEY);
    }
  } catch {
    /* localStorage маҳдуд */
  }
  // 🔔 Ба ҳамаи hook-ҳои ҷорӣ хабар диҳед (бе polling)
  try {
    window.dispatchEvent(new CustomEvent("danatel-anim-change", { detail: choice }));
  } catch {
    /* window нест */
  }
}

/** 🎚️ Hook: сатҳи ҷорӣ + тағйирдиҳӣ. `data-anim`-ро худкор менависад. */
export function useAnimLevel(userId?: string | number | null) {
  const [choice, setChoiceState] = useState<AnimChoice>(() => readChoice(userId));
  const [sysReduced, setSysReduced] = useState<boolean>(() => systemReduced());

  const level = effectiveLevel(choice, sysReduced);

  useEffect(() => {
    applyLevel(level);
  }, [level]);

  // Танзими системавӣ дар вақти воқеӣ иваз шуд (мисол: «Remove animations»)
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setSysReduced(e.matches);
    setSysReduced(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const setChoice = useCallback(
    (c: AnimChoice) => {
      saveChoice(c, userId);
      setChoiceState(c);
    },
    [userId],
  );

  return { level, choice, sysReduced, setChoice };
}

/** 🔍 Маълумоти debug (?debug=1 ё admin) дар экран. */
export function animDebugInfo(level: AnimLevel, choice: AnimChoice, sys: boolean) {
  try {
    const ua = navigator.userAgent;
    let browser = "unknown";
    if (/Edg\//.test(ua)) browser = "Edge";
    else if (/OPR\//.test(ua)) browser = "Opera";
    else if (/Firefox\//.test(ua)) browser = "Firefox";
    else if (/CriOS\//.test(ua)) browser = "Chrome iOS";
    else if (/FxiOS\//.test(ua)) browser = "Firefox iOS";
    else if (/Chrome\//.test(ua)) browser = "Chrome";
    else if (/Safari\//.test(ua)) browser = "Safari";
    const coarse =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    return { browser, sys, level, choice, touch: coarse ? "touch" : "mouse" };
  } catch {
    return { browser: "?", sys, level, choice, touch: "?" };
  }
}

export { LEVELS as ANIM_LEVELS };
