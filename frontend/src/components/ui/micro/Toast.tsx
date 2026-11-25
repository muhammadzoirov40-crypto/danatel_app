import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import "./micro.css";

export type ToastTone = "success" | "error" | "info";
export interface ToastData { id: number; message: string; tone: ToastTone }

type ShowToast = (message: string, tone?: ToastTone, duration?: number) => void;
const ToastContext = createContext<ShowToast>(() => {});

/** 24 — Toast notification. Auto-dismisses; closes on click. */
export function Toast({ message, tone = "info", onClose }: { message: string; tone?: ToastTone; onClose?: () => void }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className="mic-toast"
      data-tone={tone}
      onClick={onClose}
      style={{ cursor: onClose ? "pointer" : "default" }}
    >
      <span aria-hidden>{tone === "success" ? "✓" : tone === "error" ? "!" : "i"}</span>
      <span>{message}</span>
    </div>
  );
}

/** Provider that hosts the toast stack for the app. */
export function ToastProvider({ children, duration = 3200 }: { children: ReactNode; duration?: number }) {
  const [items, setItems] = useState<ToastData[]>([]);
  const show = useCallback<ShowToast>((message, tone = "info", ms = duration) => {
    const id = Date.now() + Math.random();
    setItems((list) => [...list, { id, message, tone }]);
    window.setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), ms);
  }, [duration]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="mic-toast-host" aria-live="polite">
        {items.map((t) => (
          <Toast key={t.id} message={t.message} tone={t.tone} onClose={() => setItems((list) => list.filter((x) => x.id !== t.id))} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Access the toast function from any component. */
export function useToast(): ShowToast {
  return useContext(ToastContext);
}

export default Toast;
