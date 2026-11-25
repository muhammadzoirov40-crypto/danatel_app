import { useState } from "react";
import "./micro.css";

export interface StepperProps {
  value?: number;
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
  onChange?: (value: number) => void;
  label?: string;
}

/** 29 — Numeric stepper with animated number change. */
export function Stepper({ value, defaultValue = 1, min = 0, max = 99, step = 1, onChange, label = "Quantity" }: StepperProps) {
  const [internal, setInternal] = useState(defaultValue);
  const [dir, setDir] = useState<"up" | "down">("up");
  const current = value ?? internal;
  const set = (next: number, d: "up" | "down") => {
    const clamped = Math.max(min, Math.min(max, next));
    setDir(d);
    setInternal(clamped);
    onChange?.(clamped);
  };
  return (
    <div className="mic- mic-stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Decrease ${label}`} disabled={current <= min} onClick={() => set(current - step, "down")}>−</button>
      <span key={current} className="mic-stepper-value" data-anim={dir} aria-live="polite">{current}</span>
      <button type="button" aria-label={`Increase ${label}`} disabled={current >= max} onClick={() => set(current + step, "up")}>+</button>
    </div>
  );
}
export default Stepper;
