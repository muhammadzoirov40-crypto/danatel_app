import "./micro.css";

export interface DotLoaderProps {
  label?: string;
  count?: number;
}

/** 11 — Three bouncing dots; announces its status to screen readers. */
export function DotLoader({ label = "Loading", count = 3 }: DotLoaderProps) {
  return (
    <span role="status" aria-label={label} aria-live="polite" className="mic-dots">
      {Array.from({ length: count }, (_, i) => <i key={i} aria-hidden />)}
      <span className="mic-sr">{label}</span>
    </span>
  );
}
export default DotLoader;
