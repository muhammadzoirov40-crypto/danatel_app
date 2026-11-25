import { useRef, useState } from "react";
import type { ReactNode } from "react";
import "./micro.css";

export interface SwipeDeleteProps {
  children: ReactNode;
  onDelete: () => void;
  label?: string;
  deleteLabel?: string;
}

/** 33 — Swipe a row left to reveal a delete action (button also keyboard accessible). */
export function SwipeDelete({ children, onDelete, label = "Item", deleteLabel = "Delete" }: SwipeDeleteProps) {
  const [offset, setOffset] = useState(0);
  const startX = useRef(0);
  const active = useRef(false);

  return (
    <div className="mic-swipe" role="group" aria-label={label}>
      <button
        type="button"
        className="mic-swipe-action"
        aria-label={deleteLabel}
        onClick={() => { setOffset(0); onDelete(); }}
      >
        🗑
      </button>
      <div
        className="mic-swipe-row"
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={(e) => { active.current = true; startX.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          if (!active.current) return;
          const dx = e.clientX - startX.current;
          setOffset(Math.max(-76, Math.min(0, dx)));
        }}
        onPointerUp={() => {
          active.current = false;
          setOffset((v) => (v < -38 ? -76 : 0));
        }}
      >
        {children}
      </div>
    </div>
  );
}
export default SwipeDelete;
