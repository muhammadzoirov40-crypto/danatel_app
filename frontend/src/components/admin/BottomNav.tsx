import type { LucideIcon } from "lucide-react";
import { Ic } from "../Icons";

export interface BottomNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  count?: number;
}

interface BottomNavProps {
  items: BottomNavItem[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
}

/** Навигатсияи ягонаи мобилӣ: чор бахш + «Бештар» аз ҷониби Admin дода мешавад. */
export default function BottomNav({ items, value, onChange, ariaLabel = "Навигатсияи асосӣ" }: BottomNavProps) {
  return (
    <nav className="ad-bottom-nav md:hidden" aria-label={ariaLabel}>
      <div className="ad-bottom-nav__inner">
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              className="ad-bottom-nav__item"
              aria-current={active ? "page" : undefined}
              aria-pressed={active}
              onClick={() => onChange(item.id)}
            >
              <span className="ad-bottom-nav__icon">
                <Ic icon={item.icon} size="sm" strokeWidth={2} />
                {item.count ? <span className="ad-bottom-nav__count">{item.count > 99 ? "99+" : item.count}</span> : null}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
