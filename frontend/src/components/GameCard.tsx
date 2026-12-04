import { Link } from "react-router-dom";
import type { Game } from "../types";
import { useApp } from "../context/AppContext";
import GameLogo from "./GameLogo";
import { REVEAL_ROW_SIZE, useRowReveal } from "../hooks/useRowReveal";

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
  const { t } = useApp();

  /** Сатр = `floor(index / 4)` → ҳамаи 4-тои сатр ҲАМЗАМОН пайдо мешаванд */
  const revealEnabled = typeof revealIndex === "number";
  const revealRow = revealEnabled ? Math.floor((revealIndex as number) / REVEAL_ROW_SIZE) : 0;
  const revealRef = useRowReveal(revealRow, revealEnabled);

  return (
    <Link
      to={`/game/${game.slug}`}
      className="group relative flex flex-col items-center text-center gap-1.5
                 w-full max-w-[100px] sm:max-w-[110px] md:max-w-[118px] mx-auto
                 transition active:scale-[0.96]"
    >
      {/* 🏷️ «ХИТ» — танҳо аз рӯи маълумоти сервер */}
      {game.is_popular && (
        <span
          className="absolute -top-1.5 -right-1.5 z-10 rounded-full bg-rose-500
                     px-2 py-0.5 text-[9px] sm:text-[10px] font-black uppercase
                     tracking-wide text-white shadow-[0_4px_10px_-3px_rgba(225,29,72,0.6)]"
        >
          {t("popular")}
        </span>
      )}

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
