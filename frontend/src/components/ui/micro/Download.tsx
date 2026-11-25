import { useEffect, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";
import "./micro.css";

export interface DownloadProps {
  onComplete?: () => void;
  label?: string;
  duration?: number;
}

/** 07 — Arrow becomes a progress ring, then a checkmark. */
export function Download({ onComplete, label = "Download", duration = 900 }: DownloadProps) {
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const [progress, setProgress] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (state !== "loading") return;
    if (reduced) {
      setState("done");
      onComplete?.();
      return;
    }
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      setProgress(p);
      if (p < 1) requestAnimationFrame(tick);
      else { setState("done"); onComplete?.(); }
    };
    const raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state, duration, reduced, onComplete]);

  return (
    <button
      type="button"
      className="mic-file"
      data-done={state === "done"}
      aria-label={label}
      disabled={state === "loading"}
      onClick={() => { setProgress(0); setState("loading"); }}
    >
      {state === "loading" && (
        <svg className="mic-file-ring" viewBox="0 0 48 48" aria-hidden>
          <circle cx="24" cy="24" r="22" strokeDasharray={2 * Math.PI * 22} strokeDashoffset={2 * Math.PI * 22 * (1 - progress)} />
        </svg>
      )}
      <svg className="mic-file-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 4v12m0 0l-5-5m5 5l5-5" />
      </svg>
      <svg className="mic-file-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M5 13l4 4L19 7" />
      </svg>
    </button>
  );
}
export default Download;
