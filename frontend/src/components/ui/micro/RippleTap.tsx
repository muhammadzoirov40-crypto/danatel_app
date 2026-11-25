import { useState } from "react";
import type { ReactNode, MouseEvent } from "react";
import { useReducedMotion } from "./useReducedMotion";
import "./micro.css";

export interface RippleTapProps {
  children?: ReactNode;
  onClick?: () => void;
  label?: string;
}

interface Ripple { id: number; x: number; y: number }

/** 21 — Material-style ripple originating at the tap position. */
export function RippleTap({ children = "Tap me", onClick, label }: RippleTapProps) {
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const reduced = useReducedMotion();

  const add = (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const id = Date.now() + Math.random();
    if (!reduced) setRipples((list) => [...list, { id, x: e.clientX - r.left, y: e.clientY - r.top }]);
    window.setTimeout(() => setRipples((list) => list.filter((item) => item.id !== id)), 400);
    onClick?.();
  };

  return (
    <button type="button" className="mic-ripple" aria-label={label} onClick={add}>
      {children}
      {ripples.map((r) => (
        <span key={r.id} aria-hidden style={{ left: r.x, top: r.y }} />
      ))}
    </button>
  );
}
export default RippleTap;
