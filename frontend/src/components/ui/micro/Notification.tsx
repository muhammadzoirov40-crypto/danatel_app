import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";
import "./micro.css";

export interface NotificationProps {
  count?: number;
  label?: string;
  onClick?: () => void;
}

/** 16 — Bell shakes when the counter changes and shows a badge. */
export function Notification({ count = 0, label = "Notifications", onClick }: NotificationProps) {
  const [ring, setRing] = useState(0);
  const prev = useRef(count);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (count > prev.current && !reduced) setRing((n) => n + 1);
    prev.current = count;
  }, [count, reduced]);

  return (
    <button
      type="button"
      className="mic-notif"
      aria-label={`${label}${count ? `, ${count} new` : ""}`}
      onClick={() => { onClick?.(); setRing((n) => n + 1); }}
    >
      <svg key={ring} className="mic-notif-bell" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
      </svg>
      {count > 0 && <span className="mic-notif-badge" aria-hidden>{count > 99 ? "99+" : count}</span>}
    </button>
  );
}
export default Notification;
