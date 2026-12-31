import { ChevronRight, Loader2 } from "lucide-react";
import type { Game } from "../../types";
import { Toggle } from "./Primitives";
import { GameIcon } from "./GameIcon";

export default function GameListItem({
  game,
  busy = false,
  disabled = false,
  onToggle,
  onOpen,
  regionCount = 0,
  activeLabel,
  inactiveLabel,
}: {
  game: Game;
  busy?: boolean;
  disabled?: boolean;
  onToggle: (game: Game) => void;
  onOpen?: (game: Game) => void;
  regionCount?: number;
  activeLabel: string;
  inactiveLabel: string;
}) {
  const active = game.is_active !== false;
  const sources = game.catalog_sources?.filter(Boolean).join(", ");
  return (
    <div
      className="ad-game-item ad-game-item--clickable"
      style={{ opacity: disabled && !busy ? 0.6 : 1 }}
      role={onOpen ? "link" : undefined}
      tabIndex={onOpen ? 0 : undefined}
      onClick={() => onOpen?.(game)}
      onKeyDown={(event) => {
        if (onOpen && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onOpen(game);
        }
      }}
    >
      <GameIcon game={game} size={40} />
      <span className="ad-game-item__main">
        <span className={`ad-game-item__title ${active ? "" : "is-muted"}`}>
          {game.name}{sources ? <span className="ad-game-item__source"> | {sources}</span> : null}
        </span>
        <span className="ad-game-item__slug">/{game.slug}</span>
        <span className="ad-game-item__meta">
          {game.products_count ?? 0} маҳсулот{regionCount > 0 ? ` · ${regionCount} минтақа` : ""}
        </span>
      </span>
      <span className="ad-game-item__action">
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
        <span onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
          <Toggle checked={active} onChange={() => onToggle(game)} disabled={disabled} label={`${game.name}: ${active ? activeLabel : inactiveLabel}`} />
        </span>
        {onOpen ? <ChevronRight size={20} aria-hidden="true" /> : null}
      </span>
    </div>
  );
}
