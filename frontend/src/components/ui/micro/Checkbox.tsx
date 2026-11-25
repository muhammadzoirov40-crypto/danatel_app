import { useState } from "react";
import "./micro.css";

export interface CheckboxProps {
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}

/** 05 — Checkbox with a checkmark that draws itself. */
export function Checkbox({ checked, defaultChecked = false, onChange, label = "Checkbox", disabled }: CheckboxProps) {
  const [internal, setInternal] = useState(defaultChecked);
  const on = checked ?? internal;
  return (
    <span className="mic-" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        aria-label={label}
        disabled={disabled}
        className="mic-checkbox"
        onClick={() => {
          const next = !on;
          setInternal(next);
          onChange?.(next);
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden><path d="M5 13l4 4L19 7" /></svg>
      </button>
      <span aria-hidden>{label}</span>
    </span>
  );
}
export default Checkbox;
