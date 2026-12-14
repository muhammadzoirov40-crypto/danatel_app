import { Loader2 } from "lucide-react";
import type { Game } from "../../types";
import { Toggle } from "./Primitives";
import { GameIcon } from "./GameIcon";

export default function GameListItem({
  game,
  busy = false,
  disabled = false,
  onToggle,
  activeLabel,
  inactiveLabel,
}: {
  game: Game;
  busy?: boolean;
  disabled?: boolean;
  onToggle: (game: Game) => void;
  activeLabel: string;
  inactiveLabel: string;
}) {
  const active = game.is_active !== false;
  return (
    <div className="ad-game-item" style={{ opacity: disabled && !busy ? 0.6 : 1 }}>
      <GameIcon game={game} size={40} />
      <span className="ad-game-item__main">
        <span className={`ad-game-item__title ${active ? "" : "is-muted"}`}>{game.name}</span>
        <span className="ad-game-item__slug">/{game.slug}</span>
      </span>
      <span className="ad-game-item__action">
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
        <Toggle checked={active} onChange={() => onToggle(game)} disabled={disabled} label={`${game.name}: ${active ? activeLabel : inactiveLabel}`} />
      </span>
    </div>
  );
}
