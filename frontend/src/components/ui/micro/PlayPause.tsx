import { useState } from "react";
import "./micro.css";

export interface PlayPauseProps {
  playing?: boolean;
  defaultPlaying?: boolean;
  onToggle?: (playing: boolean) => void;
  label?: string;
}

/** 28 — Icon morphs between play and pause. */
export function PlayPause({ playing, defaultPlaying = false, onToggle, label = "Play/Pause" }: PlayPauseProps) {
  const [internal, setInternal] = useState(defaultPlaying);
  const on = playing ?? internal;
  return (
    <button
      type="button"
      className="mic-playpause"
      data-playing={on}
      aria-pressed={on}
      aria-label={label}
      onClick={() => {
        const next = !on;
        setInternal(next);
        onToggle?.(next);
      }}
    >
      <svg className="mic-playpause-play" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg>
      <svg className="mic-playpause-pause" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
    </button>
  );
}
export default PlayPause;
