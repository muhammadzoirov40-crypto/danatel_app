import "./micro.css";

export interface SkeletonProps {
  lines?: number;
  width?: number | string;
  height?: number;
  label?: string;
}

/** 12 — Shimmer placeholder blocks for loading states. */
export function Skeleton({ lines = 3, width = "100%", height = 12, label = "Loading content" }: SkeletonProps) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="mic- mic-skeleton" style={{ width }}>
      {Array.from({ length: lines }, (_, i) => (
        <span
          key={i}
          className="mic-skeleton-block"
          style={{ height, width: i === lines - 1 && lines > 1 ? "65%" : "100%" }}
          aria-hidden
        />
      ))}
      <span className="mic-sr">{label}</span>
    </div>
  );
}
export default Skeleton;
