import { useState } from "react";
import "./micro.css";

export interface UnlockProps {
  locked?: boolean;
  defaultLocked?: boolean;
  onToggle?: (unlocked: boolean) => void;
  label?: string;
}

/** 38 — Padlock shackle opens when unlocked. */
export function Unlock({ locked, defaultLocked = true, onToggle, label = "Lock" }: UnlockProps) {
  const [internal, setInternal] = useState(defaultLocked);
  const isLocked = locked ?? internal;
  return (
    <button
      type="button"
      className="mic-lock"
      data-unlocked={!isLocked}
      aria-pressed={!isLocked}
      aria-label={label}
      onClick={() => {
        const nextLocked = !isLocked;
        setInternal(nextLocked);
        onToggle?.(!nextLocked);
      }}
    >
      <span className="mic-lock-body" aria-hidden />
      <span className="mic-lock-shackle" aria-hidden />
    </button>
  );
}
export default Unlock;
