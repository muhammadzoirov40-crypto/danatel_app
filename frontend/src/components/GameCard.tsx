import { Link } from "react-router-dom";
import type { Game } from "../types";
import GameLogo from "./GameLogo";
import { REVEAL_ROW_SIZE, useRowReveal } from "../hooks/useRowReveal";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";

/** Роҳҳое, ки қаблан prefetch шуданд → такроран дархост НАМЕШАВАД. */
const prefetchedSlugs = new Set<string>();

/**
 * Корти бозӣ — мисли persshop.com:
 *   айкони калон (squircle, мисли app-icon) + ном дар поён + нархи аз.
 *
 * ⚠️ Бейҷаи «ХИТ» ТАНҲО ВАҚТЕ СОХТА МЕШАВАД, ки админ `is_popular`-ро
 *    фаъол кардааст — рейтинги ҷаълӣ нест.
 */
export default function GameCard({
  game,
  priority = false,
  revealIndex,
}: {
  game: Game;
  /** Сатрҳои аввали намоянда → eager + fetchpriority=high */
  priority?: boolean;
  /**
   * 🎞️ Индекси бозӣ дар сетка → scroll-reveal аз рӯи САТР (4 ба сатр).
   * `undefined` → reveal нест (дар бақияти саҳифаҳо картор бе тағйир).
   */
  revealIndex?: number;
}) {
  /** Сатр = `floor(index / 4)` → ҳамаи 4-тои сатр ҲАМЗАМОН пайдо мешаванд */
  const revealEnabled = typeof revealIndex === "number";
  const revealRow = revealEnabled ? Math.floor((revealIndex as number) / REVEAL_ROW_SIZE) : 0;
  const revealRef = useRowReveal(revealRow, revealEnabled);
  const { lang } = useApp();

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

  return (
    <Link
      to={`/game/${game.slug}`}
      onPointerEnter={prefetch}
      onTouchStart={prefetch}
      className="group relative flex flex-col items-center text-center gap-1.5
                 w-full max-w-[100px] sm:max-w-[110px] md:max-w-[118px] mx-auto
                 transition active:scale-[0.96]"
    >
      {/* 🏷️ «ХИТ» — танҳо аз рӯи маълумоти сервер */}
      {/* ХИТ-баadge удален — автоматическая популярность рассчитывается на основе
   количества успешных заказов через бэкенд. */}

      {/* Тасвир — squircle калон, мисли app-icon.
          `row-reveal`: opacity + translateY + scale аз рӯи сатр (4-то ҳамзамон). */}
      <div
        ref={revealRef}
        className={`w-full ${revealEnabled ? "row-reveal" : ""}`}
      >
        <GameLogo game={game} size="card" priority={priority} />
      </div>

      {/* Ном — то 2 сатр.
          ⚠️ Нарх дар корт НЕСТ (дархости соҳиб): танҳо логотип ва ном. */}
      <div className="w-full text-[11px] sm:text-xs font-bold leading-tight line-clamp-2 text-slate-800">
        {game.name}
      </div>
    </Link>
  );
}
