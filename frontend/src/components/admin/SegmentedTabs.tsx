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
            className="ad-segmented__item"
            onClick={() => onChange(item.id)}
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
