import { useState } from "react";
import "./micro.css";

export interface MenuCloseProps {
  open?: boolean;
  defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
  label?: string;
}

/** 14 — Hamburger morphs into an X. */
export function MenuClose({ open, defaultOpen = false, onToggle, label = "Menu" }: MenuCloseProps) {
  const [internal, setInternal] = useState(defaultOpen);
  const isOpen = open ?? internal;
  return (
    <button
      type="button"
      className="mic-menu"
      aria-expanded={isOpen}
      aria-label={label}
      onClick={() => {
        const next = !isOpen;
        setInternal(next);
        onToggle?.(next);
      }}
    >
      <i aria-hidden /><i aria-hidden />
    </button>
  );
}
export default MenuClose;
