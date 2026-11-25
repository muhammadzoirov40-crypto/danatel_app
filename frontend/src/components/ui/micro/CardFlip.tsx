import { useState } from "react";
import type { ReactNode } from "react";
import "./micro.css";

export interface CardFlipProps {
  front: ReactNode;
  back: ReactNode;
  flipped?: boolean;
  defaultFlipped?: boolean;
  onFlip?: (flipped: boolean) => void;
  label?: string;
}

/** 31 — Card flips in 3D to show its back side. */
export function CardFlip({ front, back, flipped, defaultFlipped = false, onFlip, label = "Flip card" }: CardFlipProps) {
  const [internal, setInternal] = useState(defaultFlipped);
  const isFlipped = flipped ?? internal;
  return (
    <button
      type="button"
      className="mic-flip"
      data-flipped={isFlipped}
      aria-pressed={isFlipped}
      aria-label={label}
      onClick={() => {
        const next = !isFlipped;
        setInternal(next);
        onFlip?.(next);
      }}
    >
      <span className="mic-flip-inner">
        <span className="mic-flip-face mic-flip-front" aria-hidden>{front}</span>
        <span className="mic-flip-face mic-flip-back" aria-hidden>{back}</span>
      </span>
    </button>
  );
}
export default CardFlip;
