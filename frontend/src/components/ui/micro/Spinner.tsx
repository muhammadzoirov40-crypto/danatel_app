import "./micro.css";

export interface SpinnerProps {
  size?: number;
  label?: string;
  color?: string;
}

/** 03 — Circular loading spinner (role=status). */
export function Spinner({ size = 36, label = "Loading", color }: SpinnerProps) {
  return (
    <span role="status" aria-label={label} aria-live="polite" className="mic-" style={{ display: "inline-grid", placeItems: "center" }}>
      <svg className="mic-spinner" width={size} height={size} viewBox="0 0 40 40" aria-hidden>
        <circle cx="20" cy="20" r="16" stroke={color} strokeDasharray="70 100" />
      </svg>
      <span className="mic-sr">{label}</span>
    </span>
  );
}
export default Spinner;
