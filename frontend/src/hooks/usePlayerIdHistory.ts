/**
 * 🕘 Таърихи Player ID — ҳар бозӣ ва ҳар корбар АЛОҲИДА.
 * ────────────────────────────────────────────────────────────────
 * · Калид: `danatel_pid_hist:{userId|guest}:{gameSlug}`
 *   → таърихи корбарҳои дигар ҲЕЧ ГОҲ намоиш дода намешавад ва
 *     бозии дигар таърихи худи худро дорад.
 * · Тартиб: охирин истифодашуда ДАР БОЛО; дубликат нест — ҳангоми
 *   такрорӣ ҳамон ID ба боло мекӯчад.
 * · Ҳадд: 10 ID (зиёда аз он партофта мешавад).
 * · Захираи ХУДКОР: ID-и дуруст-форматӣ пас аз 1 сония таваққуф
 *   (ба ҳар як ҳарф сабт НАМЕШАВАД) + ҳангоми баромадан аз майдон.
 *   Ҳангоми давоми навиштан (1234567 → 12345678) танҳо ID-и
 *   охирин мемонад — сатрҳои нопурра партофта мешаванд.
 * · Танҳо localStorage — ҳеҷ дархост ба сервер, ҳеҷ тағйири
 *   API / нарх / SKU / фармоиш.
 * · Бе emoji.
 */

import { useCallback, useEffect, useRef, useState } from "react";

const PREFIX = "danatel_pid_hist";
/** Ҳадди максималии ID дар таърих */
export const PID_HISTORY_MAX = 10;
/** Таваққуф пеш аз захираи худкор (мс) */
const SAVE_DEBOUNCE_MS = 1000;

interface Options {
  /** `user.id` — корбари ҷорӣ; `null` = вуруд накардааст */
  userId: number | null;
  /** Слоти бозӣ (`free-fire`, `pubg-mobile` …) */
  gameSlug: string;
  /** Мазмуни ҷории майдон */
  value: string;
  /** Майдони рақамӣ (`inputMode="numeric"`) ё матнӣ */
  numeric: boolean;
}

export interface PidHistory {
  /** Рӯйхати ID (охирин дар боло) */
  items: string[];
  /** Оё рӯйхат кушода аст? */
  open: boolean;
  toggle: () => void;
  close: () => void;
  /** Интихоби ID аз рӯйхат — ба боло мекӯчад ва рӯйхат мепӯшад */
  pick: (id: string) => void;
  /** Хориц кардани як ID */
  remove: (id: string) => void;
  /** Пок кардани ҲАМАИ таърих */
  clear: () => void;
  /** Захираи ФАВРӢ (барои `onBlur`) — бе таваққуф */
  save: (value?: string) => void;
}

/** Калиди localStorage — ҳамон корбар + ҳамон бозӣ */
function storageKey(userId: number | null, gameSlug: string): string {
  return `${PREFIX}:${userId ?? "guest"}:${gameSlug || "unknown"}`;
}

/** Хондани рӯйхат (хатогӣ → рӯйхати холӣ, ҳеҷ истисно) */
function readItems(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    for (const entry of parsed) {
      if (typeof entry !== "string") continue;
      const id = entry.trim();
      if (id && !out.includes(id)) out.push(id);
      if (out.length >= PID_HISTORY_MAX) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** Навиштан (localStorage пур/маҳдуд → хатогӣ НАМЕДИҲЕМ) */
function writeItems(key: string, items: string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(items.slice(0, PID_HISTORY_MAX)));
  } catch {
    /* режими махфӣ / ҳаҷм пур → беҳуда хатогӣ надиҳем */
  }
}

/**
 * Оё ID аз рӯи формати бозӣ ДУРУСТ навишта шудааст?
 * · Рақамӣ → мин 7 рақам (MLBB барои Zone = 7; боқия ҳамон 8+).
 * · Матнӣ (GrowID / Username / @username) → мин 3 ҳарф.
 */
export function isPidFormatOk(value: string, numeric: boolean): boolean {
  const v = value.trim();
  if (!v) return false;
  if (numeric) return v.replace(/\D/g, "").length >= 7;
  return v.length >= 3;
}

export function usePlayerIdHistory({
  userId,
  gameSlug,
  value,
  numeric,
}: Options): PidHistory {
  const key = storageKey(userId, gameSlug);
  const [items, setItems] = useState<string[]>(() => readItems(key));
  const [open, setOpen] = useState(false);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const valueRef = useRef(value);
  valueRef.current = value;
  const timerRef = useRef<number | null>(null);
  /** ID-е, ки корбар ХУДӢ пок кард → то иваз шуданаш дубора сабт НАМЕШАВАД */
  const skipRef = useRef("");

  const cancelPending = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const persist = useCallback(
    (next: string[]) => {
      setItems(next);
      writeItems(key, next);
    },
    [key],
  );

  // Бозӣ ё корбар иваз шуд → таърихи ҶОНИ ДИГАР (корбарони дигар = 0)
  useEffect(() => {
    setItems(readItems(key));
    setOpen(false);
    skipRef.current = "";
    return cancelPending;
  }, [key, cancelPending]);

  // ✅ Захираи худкори ID-и дуруст — пас аз таваққуф
  useEffect(() => {
    const id = value.trim();
    // Майдон ба дигар ID иваз шуд → мамнуният бекор мешавад
    if (skipRef.current && skipRef.current !== id) skipRef.current = "";
    cancelPending();
    if (!isPidFormatOk(id, numeric) || skipRef.current === id) return;

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      const prev = itemsRef.current;
      if (prev[0] === id) return;
      // Дубликат нест + сатри нопурраи қаблӣ (id онро фаро мегирад) нест
      const next = [
        id,
        ...prev.filter((x) => x !== id && !id.startsWith(x)),
      ].slice(0, PID_HISTORY_MAX);
      persist(next);
    }, SAVE_DEBOUNCE_MS);

    return cancelPending;
  }, [value, numeric, persist, cancelPending]);

  const toggle = useCallback(() => setOpen((v) => !v), []);
  const close = useCallback(() => setOpen(false), []);

  const pick = useCallback(
    (id: string) => {
      const prev = itemsRef.current;
      cancelPending();
      skipRef.current = "";
      if (prev[0] !== id) persist([id, ...prev.filter((x) => x !== id)]);
      setOpen(false);
    },
    [persist, cancelPending],
  );

  const remove = useCallback(
    (id: string) => {
      // Ҳамон ID ҳоло дар майдон аст → то иваз шуданаш дубора сабт на
      if (valueRef.current.trim() === id) skipRef.current = id;
      cancelPending();
      persist(itemsRef.current.filter((x) => x !== id));
    },
    [persist, cancelPending],
  );

  const clear = useCallback(() => {
    const current = valueRef.current.trim();
    skipRef.current = isPidFormatOk(current, numeric) ? current : "";
    cancelPending();
    persist([]);
  }, [numeric, persist, cancelPending]);

  /** Захираи фаврӣ — ҳангоми баромадан аз майдон (баъд аз таваққуф) */
  const save = useCallback(
    (v?: string) => {
      const id = (v ?? valueRef.current).trim();
      if (!isPidFormatOk(id, numeric)) return;
      cancelPending();
      // Корбар ХУДӢ ин ID-ро пок/хориц кард → blur-и баъдӣ набояд
      // баргардонад (вагарна «Пок кардан» беҳуда ба назар мерасад).
      if (skipRef.current === id) return;
      const prev = itemsRef.current;
      if (prev[0] === id) return;
      persist(
        [id, ...prev.filter((x) => x !== id && !id.startsWith(x))].slice(
          0,
          PID_HISTORY_MAX,
        ),
      );
    },
    [numeric, persist, cancelPending],
  );

  return { items, open, toggle, close, pick, remove, clear, save };
}
