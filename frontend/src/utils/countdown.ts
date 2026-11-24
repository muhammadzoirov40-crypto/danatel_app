/** ⏳ `299` → `04:59` — барои паёми 429 дар экрани вуруд. */
export function formatClock(totalSeconds: number): string {
  const n = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(n / 60)).padStart(2, "0");
  const ss = String(n % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}
