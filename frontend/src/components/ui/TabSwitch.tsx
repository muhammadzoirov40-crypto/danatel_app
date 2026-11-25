import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useReducedMotion } from "./micro";

export interface TabSwitchItem {
  key: string;
  label: string;
}

export interface TabSwitchProps {
  tabs: TabSwitchItem[];
  value: string;
  onChange: (key: string) => void;
}

interface Indicator {
  left: number;
  width: number;
}

const rootCls =
  "relative w-full items-stretch gap-1 rounded-xl border border-[var(--mf-divider)] bg-[var(--mf-bg)] p-1 shadow-sm";

const tabCls = (active: boolean) =>
  `relative flex min-h-[44px] flex-1 items-center justify-center rounded-lg px-4 text-[16px] font-bold transition-colors duration-200 ${
    active ? "text-[var(--mf-green)]" : "text-white/85 hover:text-white"
  }`;

/**
 * Переключатель с анимированным индикатором под активной вкладкой.
 * - Две равные вкладки (ширина = 50%).
 * - Индикатор измеряется по тексту активной вкладки + padding.
 * - Sliding `transform` ~300ms ease-in-out (измерения пересчитываются при resize).
 * - Клавиатура: Left/Right переключает.
 */
export default function TabSwitch({ tabs, value, onChange }: TabSwitchProps) {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const [indicator, setIndicator] = useState<Indicator>({ left: 0, width: 0 });

  const activeIndex = tabs.findIndex((t) => t.key === value);

  const measure = () => {
    const el = activeRef.current;
    const root = rootRef.current;
    if (!el || !root) return;
    const labelEl = el.querySelector<HTMLElement>("[data-label]");
    const labelW = labelEl ? labelEl.getBoundingClientRect().width : el.clientWidth;
    const rect = el.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    setIndicator({
      left: Math.max(0, rect.left - rootRect.left + 8),
      width: Math.max(0, labelW + 16),
    });
  };

  useLayoutEffect(() => {
    measure();
  }, [value, tabs]);

  useLayoutEffect(() => {
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const go = (next: number) => {
    const idx = (activeIndex + next + tabs.length) % tabs.length;
    onChange(tabs[idx].key);
  };

  return (
    <div ref={rootRef} role="tablist" className={rootCls}>
      {tabs.map((t, i) => (
        <button
          key={t.key}
          ref={activeIndex === i ? activeRef : null}
          type="button"
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          onKeyDown={(e: KeyboardEvent<HTMLButtonElement>) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              go(-1);
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              go(1);
            }
          }}
          className={tabCls(value === t.key)}
        >
          <span data-label className="truncate text-center">
            {t.label}
          </span>
        </button>
      ))}
      {indicator.width > 0 && (
        <span
          aria-hidden
          className="absolute bottom-1 h-[4px] rounded-full bg-[var(--mf-green)] transition-transform duration-[300ms] ease-in-out"
          style={{
            width: `${indicator.width}px`,
            transform: reduce ? "none" : `translateX(${indicator.left}px)`,
            opacity: reduce ? 0 : 1,
          }}
        />
      )}
    </div>
  );
}
