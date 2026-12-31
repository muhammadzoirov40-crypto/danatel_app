import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Game } from "../types";
import GameLogo from "./GameLogo";
import { REVEAL_ROW_SIZE, useRowReveal } from "../hooks/useRowReveal";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";

/** Роҳҳое, ки қаблан prefetch шуданд → такроран дархост НАМЕШАВАД. */
const prefetchedSlugs = new Set<string>();

/** Шакли шохаи барф: 3 вариант → такроршавӣ дар сатр нест (дефект 1). */
function capVariant(index: number): number {
  return (index % 3) + 1;
}

/** Оё ҳаракати аниматсия хомӯш аст (система ё танзими барнома)? */
function motionReduced(): boolean {
  const root = document.documentElement;
  return (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    root.getAttribute("data-anim") === "reduced" ||
    root.getAttribute("data-anim") === "off"
  );
}

/**
 * Корти бозӣ — мисли persshop.com:
 *   айкони калон (squircle, мисли app-icon) + ном дар поён + нархи аз.
 *
 * ❄️ ШОХАИ БАРФ (дефект 1): дар дохили ҳар як плитка як `<span class=
 *    "w-tile-cap">` ҳаст → шохаи БОЗӢ аз иконкаи ҳамон плитка. Андоза =
 *    андозаи иконка, канори поёнӣ 4–6px болои иконка.
 *
 * 🍂 АФТОД (дефект 2): ҳангоми пахш шоха 450ms меравад → баъд саҳифаи
 *    бозӣ кушода мешавад; ҳангоми баргашт шоха 300ms дубора пайдо мешавад.
 *
 * ⚠️ Бейҷаи «ХИТ» ТАНҲО ВАҚТЕ СОХТА МЕШАВАД, ки админ `is_popular`-ро
 *    фаъол кардааст — рейтинги ҷаълӣ нест.
 */
export default function GameCard({
  game,
  priority = false,
  revealIndex,
  destination,
}: {
  game: Game;
  /** Сатрҳои аввали намоянда → eager + fetchpriority=high */
  priority?: boolean;
  /**
   * 🎞️ Индекси бозӣ дар сетка → scroll-reveal аз рӯи САТР (4 ба сатр).
   * Ҳамин индекс шакли шохаи барфро низ медиҳад.
   * `undefined` → reveal нест (дар бақияи саҳифаҳо картор бе тағйир).
   */
  revealIndex?: number;
  destination?: string;
}) {
  /** Сатр = `floor(index / 4)` → ҳамаи 4-тои сатр ҲАМЗАМОН пайдо мешаванд */
  const revealEnabled = typeof revealIndex === "number";
  const revealRow = revealEnabled ? Math.floor((revealIndex as number) / REVEAL_ROW_SIZE) : 0;
  const revealRef = useRowReveal(revealRow, revealEnabled);
  const { lang } = useApp();
  const navigate = useNavigate();
  const target = destination ?? `/game/${game.slug}`;
  // Ду манбаи Free Fire дар каталоги муштарӣ бояд аз ҳам фарқ кунанд, вале
  // номи бозӣ ва иконкаи худи Free Fire яксон мемонад.
  const providerLabel =
    game.slug === "free-fire-b2b"
      ? "B2B"
      : game.slug === "free-fire"
        ? "Firelot"
        : null;
  const cardName = providerLabel ? `${game.name} | ${providerLabel}` : game.name;

  /** 🍂 Ҳолати «афтодани шоха» — танҳо як бор иҷозат дода мешавад */
  const [falling, setFalling] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  /**
   * 🚀 НИЯТ → ПЕШАКИ боркунӣ (prefetch).
   *    Hover дар компютер / touch дар телефон → маълумоти ҳамон бозӣ
   *    қаблан бор мешавад → пахш = саҳифаи БЕ ТАЪХИР кушода мешавад.
   *    Роҳҳои такрорӣ = як дархост (Set + кэши 30-сониягӣ).
   */
  const prefetch = () => {
    if (prefetchedSlugs.has(game.slug)) return;
    prefetchedSlugs.add(game.slug);
    void api.game(game.slug, lang).catch(() => {});
  };

  /**
   * 🍂 Пахши плитка (дефект 2):
   *    1) зимистон фаъол АСТ → шоха меафтиад (450ms) → баъд кушодан;
   *    2) ҳаракат хомӯш → шоха бе аниматсия нест мешавад → фавран кушодан;
   *    3) зимистон хомӯш / modifier-клик → оддӣ, бе таъхир.
   */
  const onTileClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    ) {
      return; // кушодани таби нав ва ғайра → дахолат намекунем
    }
    const root = document.documentElement;
    const winterOn =
      root.classList.contains("winter") && root.classList.contains("winter-tiles");
    if (!winterOn || falling) return; // хомӯш → оддӣ, бе таъхир

    if (motionReduced()) {
      // 🚫 Ҳаракат хомӯш → шоха бе аниматсия нест мешавад, фавран мебарем
      e.preventDefault();
      setFalling(true);
      navigate(target);
      return;
    }

    e.preventDefault();
    setFalling(true);
    timerRef.current = window.setTimeout(() => {
      navigate(target);
    }, 450); // 400–500ms талаб шудааст
  };

  const variant = capVariant(revealIndex ?? 0);

  return (
    <Link
      to={target}
      onPointerEnter={prefetch}
      onTouchStart={prefetch}
      onClick={onTileClick}
      className="w-tile group relative flex flex-col items-center text-center gap-1.5
                 w-full max-w-[100px] sm:max-w-[110px] md:max-w-[118px] mx-auto
                 transition active:scale-[0.96]"
    >
      {/* 🏷️ «ХИТ» — танҳо аз рӯи маълумоти сервер */}
      {/* ХИТ-баadge удален — автоматическая популярность рассчитывается на основе
   количества успешных заказов через бэкенд. */}

      {/* Тасвир — squircle калон, мисли app-icon.
          `row-reveal`: opacity + translateY + scale аз рӯи сатр (4-то ҳамзамон).
          `relative` → ҷойгоҳи шохаи барф (absolute, CLS = 0). */}
      <div
        ref={revealRef}
        className={`relative w-full ${revealEnabled ? "row-reveal" : ""}`}
      >
        <GameLogo game={game} size="card" priority={priority} />

        {/* ❄️ ШОХАИ БАРФИ ҲАР ПЛИТКА (дефект 1) — узви худи плитка,
            aria-hidden, pointer-events:none, зери модалҳо.
            `data-variant` = шакли гуногун аз рӯи индекс.
            `data-snow="tile"` = ЕДИН механизм шохаҳо (winter.css §2). */}
        <span
          aria-hidden="true"
          data-snow="tile"
          data-variant={variant}
          className={`w-tile-cap${falling ? " is-falling" : ""}`}
        />
      </div>

      {/* Ном — то 2 сатр.
          ⚠️ Нарх дар корт НЕСТ (дархости соҳиб): танҳо логотип ва ном. */}
      <div className="w-full text-[11px] sm:text-xs font-bold leading-tight line-clamp-2 text-slate-800">
        {cardName}
      </div>
    </Link>
  );
}
