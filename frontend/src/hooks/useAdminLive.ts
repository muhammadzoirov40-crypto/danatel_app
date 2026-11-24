import { useCallback, useEffect, useRef, useState } from "react";
import { openRealtime, type RealtimeMsg } from "../api/realtime";

export type AdminEventHandler = (
  msg: RealtimeMsg,
  flash: (text: string) => void,
) => void;

/** Паёми нав барои ҷузъҳо (id кафолат медиҳад, ки ҳар паём коркард шавад). */
export interface LiveEvent {
  id: number;
  msg: RealtimeMsg;
}

/**
 * 📡 Зинда будани панели админ.
 *
 * • WebSocket бо exponential backoff (то 15s) дубора пайваст мешавад;
 * • пас аз дубора пайваст шудан ҳамаи маълумот аз нав гирифта мешавад;
 * • агар socket дастрас набошад → ҳар 15s polling (fallback);
 * • `onEvent` барои навсозии гурӯҳҳо/кортҳо дар ҷояшон истифода мешавад.
 */
export function useAdminLive(
  onEvent: AdminEventHandler,
  onRefresh: (reconnected: boolean) => void,
  enabled = true,
) {
  const [connected, setConnected] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const eventRef = useRef(onEvent);
  const refreshRef = useRef(onRefresh);
  const toastTimer = useRef<number | undefined>(undefined);
  eventRef.current = onEvent;
  refreshRef.current = onRefresh;

  const flash = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  useEffect(() => {
    // Токен пас аз вуруд пайдо мешавад → пайвастро аз нав оғоз мекунем
    if (!enabled) {
      setConnected(false);
      return;
    }
    let pollId: number | undefined;
    const startPoll = () => {
      if (pollId != null) return;
      pollId = window.setInterval(() => refreshRef.current(false), 15000);
    };
    const stopPoll = () => {
      if (pollId != null) {
        window.clearInterval(pollId);
        pollId = undefined;
      }
    };

    // то пайваст шудан — polling
    startPoll();
    const close = openRealtime(
      (msg) => eventRef.current(msg, flash),
      (ok, reconnected) => {
        setConnected(ok);
        if (ok) {
          stopPoll();
          if (reconnected) refreshRef.current(true);
        } else {
          startPoll();
        }
      },
    );

    return () => {
      close();
      stopPoll();
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, [flash, enabled]);

  return { connected, toast, flash };
}
