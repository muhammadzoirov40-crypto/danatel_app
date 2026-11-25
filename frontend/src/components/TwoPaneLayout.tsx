import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "../context/AppContext";

interface TwoPaneLayoutProps {
  left: ReactNode;
  right: ReactNode;
  leftLabel: string;
  rightLabel: string;
  onActiveChange?: (index: 0 | 1) => void;
}

/**
 * Единая страница для двух равных секций.
 *
 * - Десктоп (md+): grid с двумя колонками, каждая колонка — независимый
 *   вертикальный скролл со стикированным заголовком (см. страницу).
 * - Мобили: CSS-скролл с snap-x (2 слайда, `min-w-full`), таб-бар и dots
 *   синхронизированы со свайпом через `onScroll`.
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
      {/* Таб-бар — только мобили */}
      <div className="md:hidden rounded-2xl border border-slate-200/80 bg-white/90 p-1 shadow-sm dark:border-white/10 dark:bg-slate-950/90">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/10">
          <button
            type="button"
            onClick={() => goTo(0)}
            aria-pressed={active === 0}
            className={`min-h-[40px] rounded-lg px-3 text-sm font-extrabold transition ${
              active === 0
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
                : "text-slate-500 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            {leftLabel}
          </button>
          <button
            type="button"
            onClick={() => goTo(1)}
            aria-pressed={active === 1}
            className={`min-h-[40px] rounded-lg px-3 text-sm font-extrabold transition ${
              active === 1
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
                : "text-slate-500 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            {rightLabel}
          </button>
        </div>
        <div className="mt-1.5 flex justify-center gap-2" role="tablist" aria-label="Выбор раздела">
          <button
            type="button"
            aria-label={t("tabOrders")}
            className={`grid h-11 w-11 place-items-center rounded-lg transition ${
              active === 0 ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-400"
            }`}
            onClick={() => goTo(0)}
          />
          <button
            type="button"
            aria-label={t("tabIds")}
            className={`grid h-11 w-11 place-items-center rounded-lg transition ${
              active === 1 ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-400"
            }`}
            onClick={() => goTo(1)}
          />
        </div>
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
