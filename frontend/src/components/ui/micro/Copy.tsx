import { useState } from "react";
import "./micro.css";

export interface CopyProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  onCopied?: (ok: boolean) => void;
  className?: string;
  disabled?: boolean;
}

/** 40 — Copies text to the clipboard and shows a "Copied" state. */
export function Copy({ text, label = "Copy link", copiedLabel = "Copied", onCopied, className, disabled }: CopyProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        ta.remove();
      }
    } catch { ok = false; }
    setCopied(ok);
    onCopied?.(ok);
    if (ok) window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      className={className ? `${className} mic-copy-custom` : "mic-copy"}
      data-copied={copied}
      aria-label={copied ? copiedLabel : label}
      disabled={disabled}
      onClick={copy}
    >
      {copied ? `✓ ${copiedLabel}` : label}
      <span className="mic-sr" aria-live="polite">{copied ? copiedLabel : ""}</span>
    </button>
  );
}
export default Copy;
