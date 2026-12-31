import { clearRuntimeCaches } from "../utils/assetRecovery";
import DonatshopAnimation from "./DonatshopAnimation";

interface StartupScreenProps {
  status: "checking" | "error";
  progress: number;
  error: string | null;
  retrying: boolean;
  onRetry: () => void;
}

/**
 * Экрани оғози барнома.
 *
 * Пешрафт танҳо аз рӯйи ҳолатҳои воқеӣ меояд: 8% — shell-и HTML, 100% —
 * ҷавоби муваффақи `/api/health`. Дархости беҷавоб экранро овезон намекунад.
 */
export default function StartupScreen({
  status,
  progress,
  error,
  retrying,
  onRetry,
}: StartupScreenProps) {
  const isError = status === "error" && !retrying;
  const percent = Math.round(Math.max(0, Math.min(1, progress)) * 100);

  return (
    <main
      className="startup-screen"
      role={isError ? "alert" : "status"}
      aria-live="polite"
      aria-busy={!isError}
    >
      <picture>
        <source type="image/webp" srcSet="/icons/donatshop-logo.webp" />
        <img
          className="boot-logo"
          src="/icons/donatshop-logo.png"
          alt="donatshop"
          fetchPriority="high"
          decoding="sync"
        />
      </picture>
      <p className="startup-title">donatshop</p>
      {!isError && <DonatshopAnimation name="sweep" size={40} className="startup-ds" label="Боргирӣ" />}
      <p className="startup-message">
        {isError
          ? error
          : retrying
            ? "Пайвастшавӣ ба сервер аз нав санҷида мешавад…"
            : "Пайвастшавӣ ба сервер…"}
      </p>
      {!isError && (
        <div
          className="boot-progress startup-progress"
          role="progressbar"
          aria-label="Пешрафти боргирӣ"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <span style={{ width: `${percent}%`, transform: "none" }} />
        </div>
      )}
      {isError && (
        <>
          <button id="boot-retry-btn" className="boot-retry-btn startup-retry" type="button" onClick={onRetry}>
            Аз нав кӯшиш кунед
          </button>
          <button id="boot-clear-btn" className="boot-retry-btn startup-retry boot-clear-btn" type="button" onClick={() => {
            void (async () => {
              try { sessionStorage.removeItem("donatshop:asset-recovery:v2"); } catch { /* */ }
              await clearRuntimeCaches();
              window.location.reload();
            })();
          }}>
            Тоза кардани кэш
          </button>
        </>
      )}
    </main>
  );
}
