import { useEffect, useState } from "react";
import {
  applyLevel,
  effectiveLevel,
  readChoice,
  systemReduced,
  type AnimChoice,
  type AnimLevel,
} from "../../../anim";

/** 📡 Ягона manбаи ҳақиқӣ барои ҳамаи hook-ҳо (бе polling). */
function useChoice(): AnimChoice {
  const [choice, setChoice] = useState<AnimChoice>(() => readChoice());
  useEffect(() => {
    const onLocal = () => setChoice(readChoice());
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith("danatel_anim")) setChoice(readChoice());
    };
    window.addEventListener("danatel-anim-change", onLocal);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("danatel-anim-change", onLocal);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return choice;
}

/** 📡 Сатҳи системавӣ дар вақти воқеӣ (`Remove animations` / `Reduce Motion`). */
function useSystemReduced(): boolean {
  const [sys, setSys] = useState<boolean>(() => systemReduced());
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setSys(e.matches);
    setSys(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  return sys;
}

/** 🎚️ Сатҳи амалӣ + навиштани он дар `<html data-anim>` (CSS ҳамон лаҳза иваз). */
export function useAnimLevelValue(): AnimLevel {
  const choice = useChoice();
  const sys = useSystemReduced();
  const level = effectiveLevel(choice, sys);
  useEffect(() => {
    applyLevel(level);
  }, [level]);
  return level;
}

/**
 * 🎞️ Оё ҳаракат КАМ шудааст? (`reduced` ё `off`)
 *
 * Ҳангоми `true`: ҳаракати калон / ҳалқаҳои беоҳира қатъ мешаванд,
 * аммо фейди кӯтоҳи ранг/opacity ва фидбэкҳои UI ҳанӯз ҷой доранд.
 * (Пештар ин танҳо `prefers-reduced-motion`-и системавӣ буд → дар
 * телефонҳо ҳама чиз мемурд.)
 */
export function useReducedMotion(): boolean {
  return useAnimLevelValue() !== "full";
}

/**
 * 🎞️ Оё аниматсия ПУРРАН қатъ аст? (`off` — «Хомӯш»).
 *
 * Ҳангоми `true`: ҳеҷ аниматсия/переход — танҳо ҷавоби оқилонаи UI.
 * «Кам» (reduced) ин ҷо `false` аст → спиннер/скелетон/фидбэк кор мекунад.
 */
export function useAnimOff(): boolean {
  return useAnimLevelValue() === "off";
}

export default useReducedMotion;
