import { useState } from "react";
import "./micro.css";

export interface SendButtonProps {
  onSend?: () => void | Promise<void>;
  label?: string;
  sentLabel?: string;
  disabled?: boolean;
}

/** 13 — Icon flies away, button shows a "Sent" state. */
export function SendButton({ onSend, label = "Send", sentLabel = "Sent", disabled }: SendButtonProps) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  return (
    <button
      type="button"
      className="mic-send"
      data-sent={state === "sent"}
      disabled={disabled || state === "sending"}
      aria-label={state === "sent" ? sentLabel : label}
      onClick={async () => {
        setState("sending");
        try { await onSend?.(); setState("sent"); }
        catch { setState("idle"); }
      }}
    >
      <svg className="mic-send-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M3 20l18-8L3 4l4 8-4 8z" />
      </svg>
      {state === "sent" ? sentLabel : label}
    </button>
  );
}
export default SendButton;
