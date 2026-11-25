import { useState } from "react";
import "./micro.css";

export interface SortItem { id: string; label: string }

export interface DragToSortProps {
  items: SortItem[];
  onChange?: (items: SortItem[]) => void;
  label?: string;
}

/** 32 — Reorderable list; also supports Alt+Arrow keys for keyboard users. */
export function DragToSort({ items: input, onChange, label = "Sortable list" }: DragToSortProps) {
  const [items, setItems] = useState<SortItem[]>(input);
  const [dragging, setDragging] = useState<string | null>(null);
  const list = Array.isArray(input) && input.length ? input : items;

  const commit = (next: SortItem[]) => { setItems(next); onChange?.(next); };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length) return;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    commit(next);
  };

  return (
    <div className="mic-sortlist" role="list" aria-label={label}>
      {list.map((item, i) => (
        <div
          key={item.id}
          role="listitem"
          className="mic-sortrow"
          data-dragging={dragging === item.id}
          draggable
          tabIndex={0}
          aria-label={`${item.label}. Position ${i + 1} of ${list.length}. Alt plus arrow keys to move.`}
          onDragStart={() => setDragging(item.id)}
          onDragEnd={() => setDragging(null)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (dragging && dragging !== item.id) {
              const from = list.findIndex((x) => x.id === dragging);
              move(from, i);
            }
            setDragging(null);
          }}
          onKeyDown={(e) => {
            if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
            e.preventDefault();
            move(i, i + (e.key === "ArrowUp" ? -1 : 1));
          }}
        >
          <span className="mic-sorthandle" aria-hidden>⠿</span>
          <span>{item.label}</span>
        </div>
      ))}
    </div>
  );
}
export default DragToSort;
