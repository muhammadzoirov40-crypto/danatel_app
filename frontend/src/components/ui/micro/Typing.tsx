import { useEffect, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";
import "./micro.css";

export interface TypingProps {
  text?: string;
  speed?: number;
  loop?: boolean;
  label?: string;
}

/** 34 — Typing indicator that types out text (or just dots when no text). */
export function Typing({ text, speed = 60, loop = false, label = "Typing" }: TypingProps) {
  const reduced = useReducedMotion();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!text || reduced) return;
    if (count >= text.length && !loop) return;
    const timer = window.setTimeout(() => setCount((c) => (c >= text.length ? (loop ? 0 : c) : c + 1)), speed);
    return () => window.clearTimeout(timer);
  }, [count, text, speed, loop, reduced]);

  if (!text) {
    return (
      <span className="mic-typing mic-typing-dots" role="status" aria-label={label}>
        <i aria-hidden /><i aria-hidden /><i aria-hidden />
      </span>
    );
  }
  const shown = reduced ? text : text.slice(0, count);
  return (
    <span className="mic-typing" role="status" aria-label={label}>
      {shown}<span className="mic-caret" aria-hidden />
    </span>
  );
}
export default Typing;
