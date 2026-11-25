import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * 🪗 Collapse — аккордеони дастрас.
 *
 * • Кӯдакон танҳо вақте дар DOM ҳастанд, ки кушода ё дар ҳоли пӯшидан бошанд.
 * • Баъд аз 200ms пӯшидан кӯдакон АЗ DOM хориҷ мешаванд → focusable/readable нестанд.
 * • `inert` + `aria-hidden` ҳангоми пӯшида.
 * • Аниматсияи height (grid-template-rows) + opacity 200ms; reduced-motion эҳтиром.
 */
export function Collapse({
  open,
  id,
  labelledBy,
  children,
}: {
  open: boolean;
  id: string;
  labelledBy?: string;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(open);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: number | undefined;
    let raf: number | undefined;
    if (open) {
      setMounted(true);
      // Як frame баъд → transition аз 0fr ба 1fr оғоз мешавад
      raf = window.requestAnimationFrame(() => setShown(true));
    } else {
      setShown(false);
      timer = window.setTimeout(() => setMounted(false), 220);
    }
    return () => {
      if (timer) window.clearTimeout(timer);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [open]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.toggleAttribute("inert", !open);
  }, [open, mounted]);

  return (
    <div
      id={id}
      ref={ref}
      role="region"
      aria-labelledby={labelledBy}
      aria-hidden={!open}
      className={`admin-accordion ${shown ? "is-open" : ""}`}
      onClick={(e) => e.stopPropagation()}
    >
      {mounted && <div className="admin-accordion-inner">{children}</div>}
    </div>
  );
}
