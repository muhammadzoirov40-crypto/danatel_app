import type { CSSProperties } from "react";
import { useReducedMotion } from "./useReducedMotion";
import "./micro.css";

export interface BarChartProps {
  values: number[];
  labels?: string[];
  max?: number;
  label?: string;
}

/** 42 — Bars grow from zero on mount. */
export function BarChart({ values, labels, max, label = "Bar chart" }: BarChartProps) {
  const reduced = useReducedMotion();
  const ceiling = max ?? Math.max(...values, 1);
  return (
    <div
      role="img"
      aria-label={`${label}: ${values.map((v, i) => `${labels?.[i] ?? i + 1}: ${v}`).join(", ")}`}
      className="mic-bars"
    >
      {values.map((v, i) => (
        <i
          key={i}
          aria-hidden
          style={{
            "--mic-h": String(Math.max(0.04, Math.min(1, v / ceiling))),
            animation: reduced ? "none" : undefined,
            transform: reduced ? `scaleY(${Math.max(0.04, Math.min(1, v / ceiling))})` : undefined,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}
export default BarChart;
