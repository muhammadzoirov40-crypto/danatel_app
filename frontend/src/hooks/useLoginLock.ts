import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";

const STORAGE_KEY = "danatel_login_lock";

/**
 * ⏳ 429 qulfiga qarshi countdown.
 *
 * `retry_after` ni **vaqt belgisi** (epoch ms) ga aylantiramiz → tab
 * background bo'lsa ham hisob to'g'ri turadi. Sahifa qayta yuklansa,
 * saqlangan telefon raqami bilan backenddan `/auth/login-status` so'raymiz.
 */
export function useLoginLock(phone: string) {
  const [lockUntil, setLockUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // Saqlangan qulfni tiklash (qayta yuklashda ham davom etadi)
  useEffect(() => {
    let savedPhone = "";
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { phone?: string; until?: number };
        savedPhone = parsed.phone ?? "";
        if (parsed.until && parsed.until > Date.now()) {
          setLockUntil(parsed.until);
          setNow(Date.now());
        }
      }
    } catch {
      /* storage cheklangan */
    }
    if (!savedPhone) return;
    let alive = true;
    void api
      .loginStatus(savedPhone)
      .then((res) => {
        if (!alive || !res.locked || !res.retry_after) return;
        const until = Date.now() + res.retry_after * 1000;
        setLockUntil(until);
        setNow(Date.now());
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!lockUntil) return;
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [lockUntil]);

  const seconds = lockUntil ? Math.max(0, Math.ceil((lockUntil - now) / 1000)) : 0;

  useEffect(() => {
    if (lockUntil && seconds === 0) {
      setLockUntil(0);
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }
    }
  }, [lockUntil, seconds]);

  const start = useCallback((retryAfterSeconds: number, lockedPhone: string) => {
    const until = Date.now() + Math.max(1, retryAfterSeconds) * 1000;
    setLockUntil(until);
    setNow(Date.now());
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ phone: lockedPhone, until }),
      );
    } catch {
      /* ignore */
    }
  }, []);

  const clear = useCallback(() => {
    setLockUntil(0);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  return { locked: seconds > 0, seconds, start, clear, phone };
}
