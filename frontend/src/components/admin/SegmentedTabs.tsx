import type { LucideIcon } from "lucide-react";
import { Ic } from "../Icons";

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  count?: number;
}

export default function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel = "Зербахшҳо",
}: {
  items: SegmentedTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="ad-segmented" role="tablist" aria-label={ariaLabel}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-pressed={active}
            tabIndex={active ? 0 : -1}
            className="ad-segmented__item"
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => {
              const index = items.findIndex(tab => tab.id === item.id);
              let next = index;
              if (event.key === "ArrowRight") next = (index + 1) % items.length;
              else if (event.key === "ArrowLeft") next = (index - 1 + items.length) % items.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = items.length - 1;
              else return;
              event.preventDefault();
              onChange(items[next].id);
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
            }}
          >
            {item.icon ? <Ic icon={item.icon} size="sm" strokeWidth={2} /> : null}
            <span>{item.label}</span>
            {item.count ? <span className="ad-segmented__count">{item.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
