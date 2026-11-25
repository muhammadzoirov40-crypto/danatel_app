import { useEffect, useRef, useState } from "react";
import "./micro.css";

export interface TabItem { id: string; label: string }

export interface TabSwitchProps {
  tabs: TabItem[];
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  label?: string;
}

/** 19 — Tabs with a sliding indicator; Left/Right arrow keys switch tabs. */
export function TabSwitch({ tabs, value, defaultValue, onChange, label = "Tabs" }: TabSwitchProps) {
  const [internal, setInternal] = useState(defaultValue ?? tabs[0]?.id ?? "");
  const current = value ?? internal;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [ind, setInd] = useState({ x: 0, w: 0 });

  useEffect(() => {
    const i = tabs.findIndex((t) => t.id === current);
    const el = refs.current[i];
    if (el) setInd({ x: el.offsetLeft, w: el.offsetWidth });
  }, [current, tabs]);

  const select = (id: string) => { setInternal(id); onChange?.(id); };

  return (
    <div role="tablist" aria-label={label} className="mic-tabs">
      <span className="mic-tab-indicator" aria-hidden style={{ transform: `translateX(${ind.x}px)`, width: ind.w }} />
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => { refs.current[i] = el; }}
          type="button"
          role="tab"
          aria-selected={current === t.id}
          tabIndex={current === t.id ? 0 : -1}
          className="mic-tab"
          onClick={() => select(t.id)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            e.preventDefault();
            const d = e.key === "ArrowRight" ? 1 : -1;
            const next = (i + d + tabs.length) % tabs.length;
            select(tabs[next].id);
            refs.current[next]?.focus();
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
export default TabSwitch;
