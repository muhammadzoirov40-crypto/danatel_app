import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useApp } from "../context/AppContext";

type UpdateState = "idle" | "available" | "applying" | "error";

const POLL_MS = 10 * 60 * 1000;
const DISMISSED_BUILD_KEY = "donatshop:update-dismissed-build:v2";
const RELOAD_BUILD_KEY = "donatshop:update-reload-build:v2";
const CONTROLLER_TIMEOUT_MS = 10_000;

function currentBuild(): string | null {
  const script = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src*="/assets/index-"]',
  );
  const match = script?.src.match(/assets\/(index-[^?]+\.js)/);
  return match?.[1] || null;
}

function readMarker(key: string): string | null {
  try {
    const local = window.localStorage.getItem(key);
    if (local) return local;
  } catch {
    // Дар private mode ба localStorage дастрасӣ набошад, sessionStorage истифода мешавад.
  }
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeMarker(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
    return;
  } catch {
    // fallback-и поён
  }
  try { window.sessionStorage.setItem(key, value); } catch { /* storage ихтиёрӣ аст */ }
}

function removeMarker(key: string): void {
  try { window.localStorage.removeItem(key); } catch { /* storage ихтиёрӣ аст */ }
  try { window.sessionStorage.removeItem(key); } catch { /* storage ихтиёрӣ аст */ }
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

async function readRemoteBuild(signal: AbortSignal): Promise<string | null> {
  const response = await fetch(`/version.json?_=${Date.now()}`, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) return null;
  const data = await response.json() as { build?: unknown };
  return typeof data.build === "string" && data.build.trim() ? data.build.trim() : null;
}

export default function UpdateToastV2() {
  const { t } = useApp();
  const { pathname } = useLocation();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const [state, setState] = useState<UpdateState>("idle");
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [targetBuild, setTargetBuild] = useState<string | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const targetBuildRef = useRef<string | null>(null);
  const inspectInFlight = useRef(false);
  const updateRequestedForBuild = useRef<string | null>(null);
  const reloadStarted = useRef(false);
  const applyRequested = useRef(false);
  const controllerTimer = useRef<number | null>(null);
  const stateRef = useRef<UpdateState>("idle");
  stateRef.current = state;

  const clearCurrentState = useCallback((build: string) => {
    if (readMarker(RELOAD_BUILD_KEY) === build) removeMarker(RELOAD_BUILD_KEY);
    if (readMarker(DISMISSED_BUILD_KEY) === build) removeMarker(DISMISSED_BUILD_KEY);
    targetBuildRef.current = null;
    setTargetBuild(null);
    setState("idle");
  }, []);

  const reloadOnce = useCallback((build: string) => {
    if (reloadStarted.current) return;
    if (readMarker(RELOAD_BUILD_KEY) === build) {
      reloadStarted.current = true;
      return;
    }
    reloadStarted.current = true;
    writeMarker(RELOAD_BUILD_KEY, build);
    window.location.reload();
  }, []);

  const inspect = useCallback(async (reg?: ServiceWorkerRegistration) => {
    if (inspectInFlight.current) return;
    const current = currentBuild();
    if (!current) return;
    inspectInFlight.current = true;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);
    try {
      const remote = await readRemoteBuild(controller.signal);
      if (!remote || remote === "dev") return;

      if (remote === current) {
        updateRequestedForBuild.current = null;
        clearCurrentState(current);
        return;
      }

      const dismissed = readMarker(DISMISSED_BUILD_KEY);
      if (dismissed === remote) {
        targetBuildRef.current = remote;
        setTargetBuild(remote);
        if (stateRef.current !== "applying") setState("idle");
        return;
      }

      const attempted = readMarker(RELOAD_BUILD_KEY);
      if (attempted && attempted !== remote) removeMarker(RELOAD_BUILD_KEY);

      const activeReg = reg || registrationRef.current;
      if (activeReg) {
        registrationRef.current = activeReg;
        setRegistration(activeReg);
        if (updateRequestedForBuild.current !== remote) {
          updateRequestedForBuild.current = remote;
          void activeReg.update().catch(() => {
            // Нокомии update ба худи баннер халал намерасонад; ҳангоми пахш reload fallback мешавад.
          });
        }
      }
      targetBuildRef.current = remote;
      setTargetBuild(remote);
      if (stateRef.current !== "applying") {
        setState(attempted === remote ? "error" : "available");
      }
    } catch {
      // Офлайн будан набояд баннер ё ҳолати нодуруст эҷод кунад.
    } finally {
      window.clearTimeout(timeoutId);
      inspectInFlight.current = false;
    }
  }, [clearCurrentState]);

  useEffect(() => {
    let disposed = false;
    let attachedRegistration: ServiceWorkerRegistration | null = null;
    let onUpdateFound: (() => void) | null = null;

    const onControllerChange = () => {
      if (!applyRequested.current) return;
      applyRequested.current = false;
      if (controllerTimer.current != null) {
        window.clearTimeout(controllerTimer.current);
        controllerTimer.current = null;
      }
      const build = targetBuildRef.current;
      if (build) reloadOnce(build);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void inspect();
    };
    const onOnline = () => { void inspect(); };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        const build = targetBuildRef.current;
        if (build) {
          writeMarker(DISMISSED_BUILD_KEY, build);
          if (readMarker(RELOAD_BUILD_KEY) === build) removeMarker(RELOAD_BUILD_KEY);
        }
        applyRequested.current = false;
        setState("idle");
      }
    };

    const attachRegistration = async () => {
      if (!("serviceWorker" in navigator) || !window.isSecureContext) {
        void inspect();
        return;
      }
      try {
        // App.tsx ягона сабти service worker-ро анҷом медиҳад. Ин ҷо танҳо ҳамон
        // registration гирифта мешавад, то updatefound дубора сабт нашавад.
        let reg = await navigator.serviceWorker.getRegistration("/");
        if (!reg) {
          await new Promise((resolve) => window.setTimeout(resolve, 100));
          reg = await navigator.serviceWorker.getRegistration("/");
        }
        if (disposed) return;
        if (!reg) {
          void inspect();
          return;
        }
        attachedRegistration = reg;
        registrationRef.current = reg;
        setRegistration(reg);
        onUpdateFound = () => {
          const worker = reg?.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) void inspect(reg);
          });
        };
        reg.addEventListener("updatefound", onUpdateFound);
        void inspect(reg);
      } catch {
        void inspect();
      }
    };

    navigator.serviceWorker?.addEventListener("controllerchange", onControllerChange);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    window.addEventListener("keydown", onKey);
    const timer = window.setInterval(() => void inspect(), POLL_MS);
    void attachRegistration();

    return () => {
      disposed = true;
      window.clearInterval(timer);
      if (controllerTimer.current != null) window.clearTimeout(controllerTimer.current);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("keydown", onKey);
      navigator.serviceWorker?.removeEventListener("controllerchange", onControllerChange);
      if (attachedRegistration && onUpdateFound) attachedRegistration.removeEventListener("updatefound", onUpdateFound);
    };
  }, [inspect, reloadOnce]);

  if (state === "idle" || !targetBuild) return null;
  const applying = state === "applying";

  const apply = () => {
    const build = targetBuildRef.current;
    if (!build || applying || applyRequested.current) return;
    if (hasUnsavedWork(pathnameRef.current)) {
      setState("error");
      return;
    }
    // Хатои кӯшиши қаблӣ танҳо барои ҳамин build аст; кӯшиши дастии нав иҷозат аст.
    if (state === "error" && readMarker(RELOAD_BUILD_KEY) === build) {
      removeMarker(RELOAD_BUILD_KEY);
      reloadStarted.current = false;
    }
    setState("applying");
    applyRequested.current = true;
    const waiting = registration?.waiting || registrationRef.current?.waiting;
    if (!waiting) {
      reloadOnce(build);
      return;
    }
    waiting.postMessage({ type: "SKIP_WAITING" });
    controllerTimer.current = window.setTimeout(() => {
      if (!applyRequested.current) return;
      applyRequested.current = false;
      setState("error");
    }, CONTROLLER_TIMEOUT_MS);
  };

  const dismiss = () => {
    const build = targetBuildRef.current;
    if (build) {
      writeMarker(DISMISSED_BUILD_KEY, build);
      if (readMarker(RELOAD_BUILD_KEY) === build) removeMarker(RELOAD_BUILD_KEY);
    }
    applyRequested.current = false;
    setState("idle");
  };

  return (
    <div role="status" aria-live="polite" className="update-toast fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[55] mx-auto flex max-w-[420px] items-center gap-3 rounded-[20px] border border-white/60 bg-white/90 p-3 shadow-[0_16px_40px_-12px_rgba(15,23,42,.4)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/95 md:bottom-6">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white ${applying ? "animate-spin" : ""}`} aria-hidden="true"><RefreshCw size={19} /></span>
      <div className="min-w-0 flex-1"><p className="text-sm font-bold text-slate-900 dark:text-white">{t("updateAvailable")}</p><p className="text-xs text-slate-500 dark:text-slate-300">{applying ? t("updateApplying") : state === "error" ? t("updateRetry") : t("updateSubtitle")}</p></div>
      <button type="button" onClick={apply} disabled={applying} className="min-h-11 shrink-0 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 text-xs font-bold text-white shadow-lg shadow-blue-600/25 transition active:scale-95 disabled:cursor-wait disabled:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">{applying ? t("updateApplying") : state === "error" ? t("updateRetry") : t("updateNow")}</button>
      <button type="button" onClick={dismiss} aria-label={t("updateLater")} className="grid min-h-11 min-w-11 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-slate-800"><X size={18} /></button>
    </div>
  );
}
