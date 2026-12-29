/**
 * Дастфишории байни shell-и HTML ва React.
 *
 * Splash-и аввал пеш аз бор шудани React аз `index.html` меояд. Ин функсияҳо
 * ба он хабар медиҳанд, ки React воқеан оғоз шуд, санҷиши сервер чӣ натиҷа
 * дод ва кай барнома барои нишон додани саҳифа омода аст.
 */
export type BootState = "checking" | "ready" | "error";

export interface BootController {
  mounted: () => void;
  progress: (value: number) => void;
  ready: () => void;
  error: (message: string) => void;
  reset: () => void;
}

declare global {
  interface Window {
    __donatshopBoot?: BootController;
    __donatshopBootState?: BootState;
  }
}

export function bootMounted(): void {
  window.__donatshopBoot?.mounted();
}

export function bootProgress(value: number): void {
  window.__donatshopBoot?.progress(value);
}

export function bootReady(): void {
  window.__donatshopBoot?.ready();
}

export function bootError(message: string): void {
  window.__donatshopBoot?.error(message);
}

export function bootReset(): void {
  window.__donatshopBoot?.reset();
}
