import { useState } from "react";
import "./micro.css";

export interface RangeSliderProps {
  value?: number;
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
  onChange?: (value: number) => void;
  label?: string;
}

/** 18 — Native range input with an animated value bubble above the thumb. */
export function RangeSlider({ value, defaultValue = 20, min = 0, max = 100, step = 1, onChange, label = "Value" }: RangeSliderProps) {
  const [internal, setInternal] = useState(defaultValue);
  const current = value ?? internal;
  const pct = ((current - min) / (max - min)) * 100;
  return (
    <div className="mic- mic-range">
      <div className="mic-range-wrap">
        <span className="mic-range-bubble" style={{ left: `calc(${pct}% + ${8 - pct * 0.16}px)` }} aria-hidden>{current}</span>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={current}
          aria-label={label}
          aria-valuetext={`${current}`}
          onChange={(e) => {
            const v = Number(e.target.value);
            setInternal(v);
            onChange?.(v);
          }}
        />
      </div>
    </div>
  );
}
export default RangeSlider;
