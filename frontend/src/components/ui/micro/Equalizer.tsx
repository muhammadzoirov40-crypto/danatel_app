import { useReducedMotion } from "./useReducedMotion";
import "./micro.css";

export interface EqualizerProps {
  playing?: boolean;
  bars?: number;
  label?: string;
}

/** 27 — Animated audio bars. Static when paused or reduced motion. */
export function Equalizer({ playing = true, bars = 4, label = "Audio level" }: EqualizerProps) {
  const reduced = useReducedMotion();
  const active = playing && !reduced;
  return (
    <span role="img" aria-label={`${label}${playing ? "" : " (paused)"}`} className="mic-eq">
      {Array.from({ length: bars }, (_, i) => (
        <i key={i} style={active ? undefined : { animation: "none", transform: "scaleY(.5)" }} aria-hidden />
      ))}
    </span>
  );
}
export default Equalizer;
