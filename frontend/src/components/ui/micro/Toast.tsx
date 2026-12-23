import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { AnimatePresence, useReducedMotion } from "framer-motion";
import * as m from "framer-motion/m";
import { Check, CircleAlert, Info } from "lucide-react";
import "./micro.css";

export type ToastTone = "success" | "error" | "info";
export interface ToastData { id: number; message: string; tone: ToastTone }

type ShowToast = (message: string, tone?: ToastTone, duration?: number) => void;
const ToastContext = createContext<ShowToast>(() => {});

/** 24 — Toast notification. Auto-dismisses; closes on click. */
export function Toast({ message, tone = "info", onClose }: { message: string; tone?: ToastTone; onClose?: () => void }) {
  const reduceMotion = useReducedMotion();
  const Icon = tone === "success" ? Check : tone === "error" ? CircleAlert : Info;
  return (
    <m.div
      role={tone === "error" ? "alert" : "status"}
      className="mic-toast"
      data-tone={tone}
      onClick={onClose}
      style={{ cursor: onClose ? "pointer" : "default" }}
      initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: "easeOut" }}
    >
      <span aria-hidden className="inline-flex shrink-0"><Icon size={18} strokeWidth={tone === "success" ? 3 : 2.4} /></span>
      <span>{message}</span>
    </m.div>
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
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <Toast key={t.id} message={t.message} tone={t.tone} onClose={() => setItems((list) => list.filter((x) => x.id !== t.id))} />
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

/** Access the toast function from any component. */
export function useToast(): ShowToast {
  return useContext(ToastContext);
}

export default Toast;
