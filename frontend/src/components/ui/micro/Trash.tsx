import { useState } from "react";
import { useReducedMotion } from "./useReducedMotion";
import "./micro.css";

export interface TrashProps {
  onDelete?: () => void;
  label?: string;
}

/** 39 — Bin lid lifts and the item drops in on click. */
export function Trash({ onDelete, label = "Delete" }: TrashProps) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  return (
    <button
      type="button"
      className="mic-trash"
      data-open={open}
      aria-label={label}
      onClick={() => {
        setOpen(true);
        window.setTimeout(() => { setOpen(false); onDelete?.(); }, reduced ? 0 : 300);
      }}
    >
      <span className="mic-trash-bin" aria-hidden />
      <span className="mic-trash-lid" aria-hidden />
      <span className="mic-trash-item" aria-hidden />
    </button>
  );
}
export default Trash;
