import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useApp } from "../context/AppContext";

type UpdateState = "idle" | "available" | "applying" | "error";

const POLL_MS = 10 * 60 * 1000;
const RELOAD_KEY = "donatshop:update-reload";
const SHOWN_KEY = "donatshop:update-shown";
const DISMISSED_KEY = "donatshop:update-dismissed";
const OPENED_KEY = "donatshop:update-opened";

function currentBuild(): string | null {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]');
  const match = script?.src.match(/assets\/(index-[^?]+\.js)/);
  return match?.[1] || null;
}

function hasUnsavedWork(pathname: string): boolean {
  if (/^\/order\//.test(pathname)) return true;
  if (document.querySelector('[role="dialog"]:not([aria-hidden="true"])')) return true;
  const active = document.activeElement as HTMLElement | null;
  if (active && ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)) return true;
  return Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    "input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea",
  )).some((field) => Boolean(field.value));
}

function rememberBannerShown() {
  try { sessionStorage.setItem(SHOWN_KEY, "1"); } catch { /* storage is optional */ }
}

export default function UpdateToastV2() {
  const { t } = useApp();
  const { pathname } = useLocation();
  const [state, setState] = useState<UpdateState>("idle");
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const reloadStarted = useRef(false);
  const firstInspection = useRef(true);
  const wasOpenInSession = useRef(false);
  const stateRef = useRef<UpdateState>("idle");
  stateRef.current = state;

  const reloadOnce = useCallback(() => {
    if (reloadStarted.current) return;
    let already = false;
    try { already = sessionStorage.getItem(RELOAD_KEY) === "1"; } catch { /* private mode */ }
    if (already) return;
    reloadStarted.current = true;
    try { sessionStorage.setItem(RELOAD_KEY, "1"); } catch { /* private mode */ }
    window.location.reload();
  }, []);

  const markReady = useCallback(() => {
    try { sessionStorage.removeItem(RELOAD_KEY); sessionStorage.removeItem(SHOWN_KEY); } catch { /* no storage */ }
    setState("idle");
  }, []);

  const inspect = useCallback(async (reg?: ServiceWorkerRegistration) => {
    const current = currentBuild();
    if (!current) return;
    try { if (sessionStorage.getItem(DISMISSED_KEY) === "1") return; } catch { /* no storage */ }
    const activeReg = reg || registrationRef.current;
    if (activeReg?.waiting) {
      setRegistration(activeReg);
      registrationRef.current = activeReg;
      let shown = false;
      try { shown = sessionStorage.getItem(SHOWN_KEY) === "1"; } catch { /* no storage */ }
      const applyOnNextOpen = wasOpenInSession.current && firstInspection.current && shown;
      firstInspection.current = false;
      if (applyOnNextOpen && !hasUnsavedWork(pathname)) {
        activeReg.waiting.postMessage({ type: "SKIP_WAITING" });
        return;
      }
      rememberBannerShown();
      setState("available");
      return;
    }
    firstInspection.current = false;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(`/version.json?_=${Date.now()}`, { cache: "no-store", signal: controller.signal });
      if (!response.ok) return;
      const data = await response.json() as { build?: string };
      if (!data.build || data.build === "dev" || data.build === current) {
        markReady();
        return;
      }
      // Версия нав аст, вале аввалин кушодан баннер намедиҳад, агар SW ҳанӯз waiting нест.
      rememberBannerShown();
      setState("available");
    } catch {
      // Offline: баннер нишон дода намешавад ва навсозӣ ба корбар халал намерасонад.
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, [markReady, pathname]);

  useEffect(() => {
    let disposed = false;
    try {
      wasOpenInSession.current = sessionStorage.getItem(OPENED_KEY) === "1";
      sessionStorage.setItem(OPENED_KEY, "1");
    } catch {
      wasOpenInSession.current = false;
    }
    firstInspection.current = true;
    const onControllerChange = () => {
      if (stateRef.current === "applying") reloadOnce();
    };
    const onVisibility = () => { if (document.visibilityState === "visible") void inspect(); };
    const onOnline = () => { void inspect(); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setState("idle"); };
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
      navigator.serviceWorker.register("/sw.js?rev=46", { scope: "/", updateViaCache: "none" })
        .then((reg) => {
          if (disposed) return;
          registrationRef.current = reg;
          setRegistration(reg);
          reg.addEventListener("updatefound", () => {
            const worker = reg.installing;
            if (!worker) return;
            worker.addEventListener("statechange", () => { if (worker.state === "installed" && navigator.serviceWorker.controller) void inspect(reg); });
          });
          void reg.update();
          void inspect(reg);
        }).catch(() => { void inspect(); });
    } else {
      void inspect();
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    window.addEventListener("keydown", onKey);
    const timer = window.setInterval(() => void inspect(), POLL_MS);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("keydown", onKey);
      navigator.serviceWorker?.removeEventListener("controllerchange", onControllerChange);
    };
  }, [inspect, reloadOnce]);

  if (state === "idle") return null;
  const applying = state === "applying";
  const apply = async () => {
    if (hasUnsavedWork(pathname)) { setState("error"); return; }
    setState("applying");
    const waiting = registration?.waiting || registrationRef.current?.waiting;
    if (waiting) { waiting.postMessage({ type: "SKIP_WAITING" }); return; }
    // Fallback барои браузере, ки service worker надорад.
    reloadOnce();
  };
  const dismiss = () => { try { sessionStorage.setItem(DISMISSED_KEY, "1"); } catch { /* no storage */ } setState("idle"); };

  return (
    <div role="status" aria-live="polite" className="update-toast fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[55] mx-auto flex max-w-[420px] items-center gap-3 rounded-[20px] border border-white/60 bg-white/90 p-3 shadow-[0_16px_40px_-12px_rgba(15,23,42,.4)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/95 md:bottom-6">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white ${applying ? "animate-spin" : ""}`} aria-hidden="true"><RefreshCw size={19} /></span>
      <div className="min-w-0 flex-1"><p className="text-sm font-bold text-slate-900 dark:text-white">{t("updateAvailable")}</p><p className="text-xs text-slate-500 dark:text-slate-300">{applying ? t("updateApplying") : state === "error" ? t("updateRetry") : t("updateSubtitle")}</p></div>
      <button type="button" onClick={() => void apply()} disabled={applying} className="min-h-11 shrink-0 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 text-xs font-bold text-white shadow-lg shadow-blue-600/25 transition active:scale-95 disabled:cursor-wait disabled:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">{applying ? t("updateApplying") : state === "error" ? t("updateRetry") : t("updateNow")}</button>
      <button type="button" onClick={dismiss} aria-label={t("updateLater")} className="grid min-h-11 min-w-11 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-slate-800"><X size={18} /></button>
    </div>
  );
}
