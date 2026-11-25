import "./micro.css";

export interface DocPreviewProps {
  lines?: number;
  label?: string;
  reveal?: boolean;
}

/** 10 — Document card with lines that reveal in sequence. */
export function DocPreview({ lines = 3, label = "Document preview", reveal = true }: DocPreviewProps) {
  return (
    <div role="img" aria-label={label} className="mic-doc" style={{ width: 44, height: 52 }}>
      {Array.from({ length: lines }, (_, i) => (
        <span
          key={i}
          className={`mic-doc-line${i % 2 ? " blue" : ""}`}
          style={reveal ? { animationDelay: `${i * 70}ms` } : { transform: "scaleX(1)", animation: "none" }}
          aria-hidden
        />
      ))}
    </div>
  );
}
export default DocPreview;
