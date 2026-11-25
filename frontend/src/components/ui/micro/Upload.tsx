import { useEffect, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";
import "./micro.css";

export interface UploadProps {
  onComplete?: () => void;
  label?: string;
  duration?: number;
}

/** 08 — Arrow rises into the cloud, then becomes a checkmark. */
export function Upload({ onComplete, label = "Upload", duration = 700 }: UploadProps) {
  const [state, setState] = useState<"idle" | "uploading" | "done">("idle");
  const reduced = useReducedMotion();

  useEffect(() => {
    if (state !== "uploading") return;
    const ms = reduced ? 0 : duration;
    const timer = window.setTimeout(() => { setState("done"); onComplete?.(); }, ms);
    return () => window.clearTimeout(timer);
  }, [state, duration, reduced, onComplete]);

  return (
    <button
      type="button"
      className="mic-file"
      data-done={state === "done"}
      aria-label={label}
      disabled={state === "uploading"}
      onClick={() => setState("uploading")}
    >
      <svg
        className="mic-file-arrow"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        style={state === "uploading" && !reduced ? { transform: "translateY(-8px) scale(.7)", opacity: 0 } : undefined}
      >
        <path d="M12 20V5m0 0l-6 6m6-6l6 6" />
      </svg>
      <svg className="mic-file-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M5 13l4 4L19 7" />
      </svg>
    </button>
  );
}
export default Upload;
