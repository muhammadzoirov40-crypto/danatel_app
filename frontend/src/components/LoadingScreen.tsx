import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useApp } from "../context/AppContext";

declare global {
  interface Window {
    /** Пешрафти preloader-и index.html то оғози React (0–90). */
    __bootPct?: number;
    /** Вақти оғози splash, барои нигоҳ доштани аниматсияи тақрибан 3-сонияина. */
    __splashStartedAt?: number;
  }
}

// Splash бояд брендингро нишон диҳад, вале ба саҳифа монеъ нашавад.
// Пештар 3–4.5 сония интизор мешуд ва дар шабакаи суст дер менамуд.
const MIN_DURATION = 2200;
const MAX_WAIT = 3200;
const FADE_DURATION = 240;

const LETTERS = ["d", "o", "n", "a", "t", "s", "h", "o", "p"];
const DIAMONDS = [
  ["10%", "18%", "9px", ".1s", "3.2s"],
  ["84%", "16%", "13px", "1.1s", "4.1s"],
  ["8%", "55%", "7px", ".7s", "3.5s"],
  ["91%", "52%", "10px", "1.6s", "3.8s"],
  ["19%", "78%", "6px", ".4s", "4.3s"],
  ["77%", "80%", "8px", "1.3s", "3.7s"],
  ["52%", "13%", "6px", "1.9s", "4.5s"],
  ["66%", "35%", "8px", ".9s", "3.4s"],
] as const;

function initialProgress() {
  if (typeof window === "undefined") return 0.08;
  return Math.min(0.84, Math.max(0.08, (window.__bootPct ?? 8) / 100));
}

/** Splash-и кинематографӣ. Баромадан аз он ба authReady пайваст аст. */
export default function LoadingScreen({ onDone }: { onDone: () => void }) {
  const { t, authReady } = useApp();
  const startedAt = useRef(
    typeof window !== "undefined" && window.__splashStartedAt !== undefined
      ? window.__splashStartedAt
      : typeof performance !== "undefined"
        ? performance.now()
        : Date.now(),
  );
  const doneRef = useRef(onDone);
  const releaseTimer = useRef<number | null>(null);
  const [progress, setProgress] = useState(initialProgress);
  const [fading, setFading] = useState(false);

  doneRef.current = onDone;

  useEffect(() => {
    const reduced =
      document.documentElement.getAttribute("data-anim") !== "full" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const minDuration = reduced ? 0 : MIN_DURATION;
    const maxWait = reduced ? 1200 : MAX_WAIT;
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      setProgress(1);
      if (reduced) {
        doneRef.current();
        return;
      }
      setFading(true);
      window.setTimeout(() => doneRef.current(), FADE_DURATION);
    };

    const check = () => {
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      const elapsed = now - startedAt.current;
      const readyToRelease = authReady || elapsed >= maxWait;

      if (!readyToRelease) {
        setProgress((value) => Math.min(0.86, value + 0.006));
        return;
      }

      setProgress(1);
      if (elapsed >= minDuration) {
        finish();
      } else if (releaseTimer.current === null) {
        releaseTimer.current = window.setTimeout(finish, minDuration - elapsed);
      }
    };

    const interval = window.setInterval(check, 50);
    // Ҳатто агар `/me` ҷавоб надиҳад ё шабака овезон шавад, splash баста мешавад.
    const failSafe = window.setTimeout(
      finish,
      Math.max(0, maxWait - (performance.now() - startedAt.current) + 180),
    );
    check();
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(failSafe);
      if (releaseTimer.current !== null) window.clearTimeout(releaseTimer.current);
      releaseTimer.current = null;
    };
  }, [authReady]);

  return (
    <div
      className={`ds-splash-cinematic${fading ? " is-fading" : ""}`}
      role="status"
      aria-live="polite"
      aria-label={t("loading")}
    >
      <div className="ds-splash-scene" aria-hidden="true">
        <div className="ds-splash-aurora" />
        <div className="ds-splash-diamonds">
          {DIAMONDS.map(([x, y, size, delay, duration], index) => (
            <i
              className="ds-splash-diamond"
              key={`${x}-${y}-${index}`}
              style={{ "--x": x, "--y": y, "--size": size, "--delay": delay, "--duration": duration } as CSSProperties}
            />
          ))}
        </div>
        <div className="ds-splash-logo-wrap">
          <img className="ds-splash-logo" src="/icons/donatshop-logo.png" alt="" decoding="sync" />
        </div>
        <div className="ds-splash-wordmark" aria-label="donatshop">
          {LETTERS.map((letter, index) => (
            <span
              className={`ds-splash-letter ${index < 5 ? "donat" : "shop"}`}
              key={`${letter}-${index}`}
              style={{ "--i": index } as CSSProperties}
            >
              {letter}
            </span>
          ))}
        </div>
        <p className="ds-splash-slogan">Донат бо осонӣ!</p>
        <div
          className="ds-splash-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <span className="ds-splash-progress-fill" style={{ "--progress": progress } as CSSProperties} />
        </div>
      </div>
    </div>
  );
}
