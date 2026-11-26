import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "../context/AppContext";
import TabSwitch from "./ui/TabSwitch";

interface TwoPaneLayoutProps {
  right?: ReactNode;
  rightLabel?: string | undefined;
  left: ReactNode;
  leftLabel: string;
  onActiveChange?: (index: 0 | 1) => void;
}

/**
 * Единая страница для двух равных секций.
 *
 * - Десктоп (md+): grid с двумя колонками, каждая колонка — независимый
 *   вертикальный скролл со стикированным заголовком (см. страницу).
 * - Мобили: CSS-скролл с snap-x (2 слайда, `min-w-full`), TabSwitch
 *   синхронизирован со свайпом через `onScroll`.
 */
export default function TwoPaneLayout({
  left,
  right,
  leftLabel,
  rightLabel,
  onActiveChange,
}: TwoPaneLayoutProps) {
  const { t } = useApp();
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const onActiveChangeRef = useRef(onActiveChange);
  onActiveChangeRef.current = onActiveChange;
  const [active, setActive] = useState(0);

  const emit = (index: 0 | 1) => {
    onActiveChangeRef.current?.(index);
    setActive(index);
  };

  const goTo = (index: 0 | 1) => {
    emit(index);
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ left: index * el.clientWidth, behavior: "smooth" });
  };

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const onScroll = () => {
      const idx = Math.round(el.scrollLeft / (el.clientWidth || 1));
      emit(idx === 1 ? 1 : 0);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-3">
      {/* Таб-бар — только мобили (две равные вкладки + sliding-индикатор) */}
      <div className="md:hidden">
        <TabSwitch
          tabs={[
            { key: "0", label: leftLabel },
            { key: "1", label: rightLabel || "" },
          ]}
          value={active === 0 ? "0" : "1"}
          onChange={(key) => goTo(Number(key) as 0 | 1)}
        />
      </div>

      {/* Единый контейнер: мобили — скролл с 2 слайдами; десктоп — grid с 2 колонками */}
      <div
        ref={scrollerRef}
        className="flex w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain md:grid md:grid-cols-2 md:snap-none md:overflow-visible"
      >
        <div className="left-pane min-w-full shrink-0 snap-start md:min-w-0">{left}</div>
        <div className="right-pane min-w-full shrink-0 snap-start md:min-w-0">{right}</div>
      </div>
    </div>
  );
}
