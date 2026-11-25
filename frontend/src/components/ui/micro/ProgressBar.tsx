import "./micro.css";

export interface ProgressBarProps {
  value: number;
  label?: string;
  showValue?: boolean;
  color?: string;
}

/** 04 — Animated bar with percentage label. */
export function ProgressBar({ value, label = "Progress", showValue = true, color }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="mic- mic-progress">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="mic-progress-track"
      >
        <div className="mic-progress-fill" style={{ transform: `scaleX(${clamped / 100})`, background: color }} />
      </div>
      {showValue && <span className="mic-progress-label">{clamped}%</span>}
    </div>
  );
}
export default ProgressBar;
