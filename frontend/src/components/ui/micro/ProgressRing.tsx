import "./micro.css";

export interface ProgressRingProps {
  value: number;
  size?: number;
  label?: string;
  color?: string;
}

/** 30 — Circular progress with animated percentage. */
export function ProgressRing({ value, size = 64, label = "Progress", color }: ProgressRingProps) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="mic-ring-wrap"
      style={{ width: size, height: size }}
    >
      <svg className="mic-ring" width={size} height={size} viewBox="0 0 100 100" aria-hidden>
        <circle className="mic-ring-track" cx="50" cy="50" r="44" pathLength={100} />
        <circle className="mic-ring-bar" cx="50" cy="50" r="44" pathLength={100} strokeDasharray={100} strokeDashoffset={100 - pct} stroke={color} />
      </svg>
      <span className="mic-ring-value" aria-hidden>{pct}%</span>
    </div>
  );
}
export default ProgressRing;
