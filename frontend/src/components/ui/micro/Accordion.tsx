import { useState } from "react";
import type { ReactNode } from "react";
import "./micro.css";

export interface AccordionProps {
  title: string;
  children: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
}

/** 22 — Smooth height expand/collapse with rotating chevron. */
export function Accordion({ title, children, open, defaultOpen = false, onToggle }: AccordionProps) {
  const [internal, setInternal] = useState(defaultOpen);
  const isOpen = open ?? internal;
  return (
    <div className="mic- mic-accordion" aria-expanded={isOpen}>
      <button
        type="button"
        className="mic-accordion-head"
        aria-expanded={isOpen}
        onClick={() => {
          const next = !isOpen;
          setInternal(next);
          onToggle?.(next);
        }}
      >
        <span>{title}</span>
        <span className="mic-accordion-chevron" aria-hidden>⌄</span>
      </button>
      <div className="mic-accordion-body" role="region" aria-label={title} aria-hidden={!isOpen}>
        <div><div style={{ padding: "0 14px 14px" }}>{children}</div></div>
      </div>
    </div>
  );
}
export default Accordion;
