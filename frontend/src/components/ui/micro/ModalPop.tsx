import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import "./micro.css";

export interface ModalPopProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children?: ReactNode;
}

/** 23 — Backdrop fade + scale-in modal; closes on Esc/backdrop, focus moves inside. */
export function ModalPop({ open, onClose, title = "Dialog", children }: ModalPopProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prev = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => { document.removeEventListener("keydown", onKey); prev?.focus(); };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="mic-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="mic-modal"
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <strong>{title}</strong>
          <button type="button" className="mic-button" style={{ minHeight: 36, minWidth: 36 }} aria-label="Close" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
export default ModalPop;
