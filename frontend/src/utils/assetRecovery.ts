/** Бехатар барқарор кардани shell-и барнома баъди хатои asset/chunk. */
export const ASSET_RECOVERY_KEY = "donatshop:asset-recovery:v2";
const RECOVERY_WINDOW_MS = 30_000;

function canReload(): boolean {
  try {
    const value = window.sessionStorage.getItem(ASSET_RECOVERY_KEY);
    if (!value) return true;
    const timestamp = Number(value);
    return !Number.isFinite(timestamp) || Date.now() - timestamp > RECOVERY_WINDOW_MS;
  } catch {
    return true;
  }
}

export async function clearRuntimeCaches(): Promise<void> {
  if ("serviceWorker" in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    } catch {
      // Маҳдудиятҳои iOS/PWA набояд recovery-ро боздоранд.
    }
  }
  if ("caches" in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    } catch {
      // Агар Cache Storage дастрас набошад, reload ҳамоно кӯмак мекунад.
    }
  }
}

export async function recoverFromAssetFailure(): Promise<boolean> {
  if (!canReload()) return false;
  try { window.sessionStorage.setItem(ASSET_RECOVERY_KEY, String(Date.now())); } catch { /* private mode */ }
  await clearRuntimeCaches();
  const url = new URL(window.location.href);
  url.searchParams.set("_ds_recover", String(Date.now()));
  window.location.replace(url.toString());
  return true;
}

export function clearRecoveryMarker(): void {
  try { window.sessionStorage.removeItem(ASSET_RECOVERY_KEY); } catch { /* */ }
}

export function isAssetLoadError(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? "");
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|vite:preloadError|Importing a module script failed|\.js(?:\?|$)|\.css(?:\?|$)/i.test(text);
}
