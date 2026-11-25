import { useState } from "react";
import { useReducedMotion } from "./useReducedMotion";
import "./micro.css";

export interface LikeBurstProps {
  defaultLiked?: boolean;
  onChange?: (liked: boolean) => void;
  label?: string;
  size?: number;
}

/** 02 — Heart fills and emits small particles on click. */
export function LikeBurst({ defaultLiked = false, onChange, label = "Like", size = 40 }: LikeBurstProps) {
  const [liked, setLiked] = useState(defaultLiked);
  const [burst, setBurst] = useState(0);
  const reduced = useReducedMotion();
  return (
    <button
      type="button"
      aria-pressed={liked}
      aria-label={label}
      className="mic-like"
      style={{ width: size, height: size, border: 0, background: "transparent", cursor: "pointer", padding: 0 }}
      onClick={() => {
        const next = !liked;
        setLiked(next);
        onChange?.(next);
        if (next && !reduced) setBurst((n) => n + 1);
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
      </svg>
      {burst > 0 && !reduced &&
        Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4;
          return (
            <span
              key={`${burst}-${i}`}
              className="mic-like-particle"
              aria-hidden
              style={
                {
                  "--mic-dx": `${Math.cos(a) * 26}px`,
                  "--mic-dy": `${Math.sin(a) * 26}px`,
                } as React.CSSProperties
              }
            />
          );
        })}
    </button>
  );
}
export default LikeBurst;
