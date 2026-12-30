/** 🔄 retry lazy import 2x; clear the stale shell once, never loop. */
import { recoverFromAssetFailure } from "./assetRecovery";
export const CHUNK_RELOAD_KEY = "donatshop:chunk-reload";

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

export function hardReloadOnce(): void {
  try {
    const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY + ":ts") || "0");
    if (last && Date.now() - last < 10000) return; // max one reload per 10s
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY + ":ts", String(Date.now()));
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY, "1");
  } catch { /* storage blocked */ }
  console.error("[chunk] asset recovery once");
  void recoverFromAssetFailure();
}

export function clearChunkReloadFlag(): void {
  try { window.sessionStorage.removeItem(CHUNK_RELOAD_KEY); } catch { /* */ }
}

export async function retryImport<T>(fn: () => Promise<T>, retries = 2, delay = 250): Promise<T> {
  try {
    const mod = await fn();
    if (mod === undefined || mod === null) throw new Error("Invalid module: " + (fn.name || "importer")); // never return undefined to <Lazy>
    clearChunkReloadFlag();
    return mod;
  } catch (err) {
    console.error("[chunk] dynamic import failed", err); // log, not shown raw
    if (retries > 0) { await sleep(delay); return retryImport(fn, retries - 1, delay); }
    hardReloadOnce();
    throw err;
  }
}

/** register Vite preload-error handler once. */
export function registerChunkErrorHandler(): void {
  window.addEventListener("vite:preloadError", (event: Event) => {
    // do NOT preventDefault(): let Vite/dynamic import reject so retryImport catches it.
    console.error("[chunk] vite:preloadError", (event as unknown as { payload?: unknown }).payload ?? event); // WHICH file/dependency
    hardReloadOnce();
  });
  window.addEventListener("unhandledrejection", (event) => {
    const message = event.reason instanceof Error ? event.reason.message : String(event.reason ?? "");
    if (/ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(message)) {
      hardReloadOnce();
    }
  });
}
