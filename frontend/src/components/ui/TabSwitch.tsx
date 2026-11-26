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
  top: number;
}

const rootCls =
  "relative grid w-full grid-cols-2 gap-2 rounded-2xl bg-[#141414] p-2 pb-5";

const tabCls = (active: boolean) =>
  `flex min-h-[48px] items-center justify-center rounded-xl px-2 text-[16px] font-bold transition-colors duration-200 sm:px-4 sm:text-[20px] ${
    active ? "text-[var(--mf-green)]" : "text-white hover:text-white/90"
  }`;

/**
 * Переключатель с анимированным индикатором под активной вкладкой.
 * - Две равные вкладки (50% ширины каждая).
 * - Индикатор измеряется по тексту активной вкладки + padding и центрируется.
 * - Sliding `transform` + `width` ~300ms ease-in-out (отключается при prefers-reduced-motion).
 * - Клавиатура: Left/Right переключает, role="tablist"/"tab" + aria-selected.
 */
export default function TabSwitch({ tabs, value, onChange }: TabSwitchProps) {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const [indicator, setIndicator] = useState<Indicator>({
    left: 0,
    width: 0,
    top: 0,
  });

  const activeIndex = tabs.findIndex((t) => t.key === value);

  const measure = () => {
    const el = activeRef.current;
    const root = rootRef.current;
    if (!el || !root) return;
    const labelEl = el.querySelector<HTMLElement>("[data-label]");
    const target = labelEl ?? el;
    const labelRect = target.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const width = Math.max(0, labelRect.width + 16);
    setIndicator({
      // центрируем под текстом: left = labelLeft - (width - labelWidth)/2
      left: Math.max(0, labelRect.left - rootRect.left - 8),
      width,
      top: Math.max(0, labelRect.bottom - rootRect.top + 12),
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
          className={`absolute h-[4px] rounded-[4px] bg-[var(--mf-green)] ${
            reduce
              ? "transition-none"
              : "transition-[transform,width] duration-[300ms] ease-in-out"
          }`}
          style={{
            left: 0,
            top: `${indicator.top}px`,
            width: `${indicator.width}px`,
            transform: `translateX(${indicator.left}px)`,
          }}
        />
      )}
    </div>
  );
}
