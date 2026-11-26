import { useState } from "react";
import { useAnimOff } from "./useReducedMotion";
import "./micro.css";

export interface ToggleProps {
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}

/** 01 — Accessible switch with a sliding knob. */
export function Toggle({ checked, defaultChecked = false, onChange, label = "Toggle", disabled }: ToggleProps) {
  const [internal, setInternal] = useState(defaultChecked);
  // «Кам»: фидбэки ламс/тугма МЕМОНАД; «Хомӯш»: танҳо ҷои худ
  const off = useAnimOff();
  const on = checked ?? internal;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      className="mic-button mic-toggle"
      style={off ? { transition: "none" } : undefined}
      onClick={() => {
        const next = !on;
        setInternal(next);
        onChange?.(next);
      }}
    >
      <span className="mic-toggle-knob" aria-hidden />
    </button>
  );
}
export default Toggle;
