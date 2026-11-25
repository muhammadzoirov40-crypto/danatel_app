import { useEffect, useRef, useState } from "react";
import "./micro.css";

export interface SearchExpandProps {
  placeholder?: string;
  onSearch?: (value: string) => void;
  label?: string;
}

/** 15 — Search icon expands into an input; Enter submits, Escape closes. */
export function SearchExpand({ placeholder = "Search", onSearch, label = "Search" }: SearchExpandProps) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  return (
    <span className="mic- mic-search" data-open={open}>
      <button type="button" className="mic-search-btn" aria-label={label} aria-expanded={open} onClick={() => setOpen(true)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" />
        </svg>
      </button>
      <input
        ref={inputRef}
        className="mic-search-input"
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        tabIndex={open ? 0 : -1}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { onSearch?.(value); setOpen(false); }
          if (e.key === "Escape") { setOpen(false); setValue(""); }
        }}
      />
    </span>
  );
}
export default SearchExpand;
