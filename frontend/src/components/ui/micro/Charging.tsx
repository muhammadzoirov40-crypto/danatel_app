import "./micro.css";

export interface ChargingProps {
  level?: number;
  charging?: boolean;
  label?: string;
}

/** 26 — Battery icon with an animated fill. */
export function Charging({ level = 80, charging = true, label = "Battery" }: ChargingProps) {
  const value = Math.max(0, Math.min(100, level));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="mic-battery"
    >
      <div className="mic-battery-fill" style={{ transform: `scaleX(${value / 100})` }} />
      {charging && <span className="mic-battery-bolt" aria-hidden style={{ position: "absolute", left: 14, top: 0, fontSize: 12 }}>⚡</span>}
      <span className="mic-battery-text">{value}%</span>
    </div>
  );
}
export default Charging;
