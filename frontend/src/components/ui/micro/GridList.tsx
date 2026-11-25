import { useState } from "react";
import "./micro.css";

export interface GridListProps {
  view?: "grid" | "list";
  defaultView?: "grid" | "list";
  onChange?: (view: "grid" | "list") => void;
  itemCount?: number;
  label?: string;
}

/** 20 — Toggle between grid and list layout with animated items. */
export function GridList({ view, defaultView = "grid", onChange, itemCount = 6, label = "Layout" }: GridListProps) {
  const [internal, setInternal] = useState(defaultView);
  const current = view ?? internal;
  const set = (v: "grid" | "list") => { setInternal(v); onChange?.(v); };
  return (
    <div className="mic- mic-gridlist" style={{ width: "100%" }}>
      <div className="mic-gridlist-toggle" role="group" aria-label={label}>
        {(["grid", "list"] as const).map((v) => (
          <button
            key={v}
            type="button"
            className="mic-button"
            aria-pressed={current === v}
            style={{ minHeight: 36, minWidth: 36, padding: "6px 10px", fontSize: 12 }}
            onClick={() => set(v)}
          >
            {v === "grid" ? "Grid" : "List"}
          </button>
        ))}
      </div>
      <div className="mic-gridlist-items" data-view={current} aria-label={`${itemCount} items`}>
        {Array.from({ length: itemCount }, (_, i) => (
          <div key={i} className="mic-gridlist-item" style={{ background: ["#8b5cf6", "#2e90fa", "#ec4899", "#12b76a", "#f79009", "#64748b"][i % 6] }} />
        ))}
      </div>
    </div>
  );
}
export default GridList;
