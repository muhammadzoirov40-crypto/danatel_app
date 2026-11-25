import { useState } from "react";
import "./micro.css";

export interface FloatLabelProps {
  label: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  type?: string;
  id?: string;
  placeholder?: string;
}

/** 35 — Input label floats up on focus or when filled. */
export function FloatLabel({ label, value, defaultValue = "", onChange, type = "text", id, placeholder = " " }: FloatLabelProps) {
  const [internal, setInternal] = useState(defaultValue);
  const [focused, setFocused] = useState(false);
  const current = value ?? internal;
  const inputId = id ?? `mic-float-${label.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <div className="mic-float" data-floating={focused || current.length > 0}>
      <input
        id={inputId}
        type={type}
        value={current}
        placeholder={placeholder}
        aria-label={label}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => { setInternal(e.target.value); onChange?.(e.target.value); }}
      />
      <label htmlFor={inputId}>{label}</label>
    </div>
  );
}
export default FloatLabel;
