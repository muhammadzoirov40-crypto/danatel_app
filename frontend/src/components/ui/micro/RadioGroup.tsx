import { useRef, useState } from "react";
import "./micro.css";

export interface RadioOption {
  value: string;
  label: string;
}

export interface RadioGroupProps {
  options: RadioOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  label?: string;
  name?: string;
}

/** 06 — Radio group; selected dot scales in. Arrow keys move selection. */
export function RadioGroup({ options, value, defaultValue, onChange, label = "Options", name }: RadioGroupProps) {
  const [internal, setInternal] = useState(defaultValue ?? options[0]?.value ?? "");
  const current = value ?? internal;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (v: string) => {
    setInternal(v);
    onChange?.(v);
  };
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
    const next = (i + dir + options.length) % options.length;
    select(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-label={label} className="mic- mic-radio-group" data-name={name}>
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => { refs.current[i] = el; }}
          type="button"
          role="radio"
          aria-checked={current === o.value}
          tabIndex={current === o.value ? 0 : -1}
          className="mic-radio"
          onClick={() => select(o.value)}
          onKeyDown={(e) => onKeyDown(e, i)}
        >
          <span className="mic-radio-dot" aria-hidden />
          {o.label}
        </button>
      ))}
    </div>
  );
}
export default RadioGroup;
