import { useState } from "react";
import "./micro.css";

export interface StarRatingProps {
  value?: number;
  defaultValue?: number;
  max?: number;
  onChange?: (value: number) => void;
  label?: string;
  readOnly?: boolean;
}

/** 17 — Stars fill in sequence on hover/click; arrow keys supported. */
export function StarRating({ value, defaultValue = 0, max = 5, onChange, label = "Rating", readOnly }: StarRatingProps) {
  const [internal, setInternal] = useState(defaultValue);
  const [hover, setHover] = useState(0);
  const current = value ?? internal;

  const set = (v: number) => {
    if (readOnly) return;
    const next = Math.max(0, Math.min(max, v));
    setInternal(next);
    onChange?.(next);
  };

  return (
    <div role="radiogroup" aria-label={label} className="mic-stars" onMouseLeave={() => setHover(0)}>
      {Array.from({ length: max }, (_, i) => {
        const star = i + 1;
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={current === star}
            aria-label={`${star} ${label}`}
            tabIndex={current === star || (current === 0 && star === 1) ? 0 : -1}
            className="mic-star"
            data-active={(hover || current) >= star}
            onMouseEnter={() => setHover(star)}
            onClick={() => set(star)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); set(current + 1); }
              if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); set(current - 1); }
            }}
          >
            ★
          </button>
        );
      })}
    </div>
  );
}
export default StarRating;
