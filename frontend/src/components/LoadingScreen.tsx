import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext";
import StartupScreen from "./StartupScreen";

/**
 * Мутобиқати қафо барои ҷойҳое, ки LoadingScreen-и кӯҳнаро истифода мебаранд.
 * Пешрафт дигар сохта намешавад: онро AppContext аз health-и backend мегирад.
 */
export default function LoadingScreen({ onDone }: { onDone: () => void }) {
  const {
    startupStatus,
    startupError,
    startupProgress,
    retryStartup,
  } = useApp();
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (startupStatus === "ready") onDone();
  }, [onDone, startupStatus]);

  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await retryStartup();
    } finally {
      setRetrying(false);
    }
  };

  if (startupStatus === "ready") return null;
  return (
    <StartupScreen
      status={startupStatus === "error" ? "error" : "checking"}
      progress={startupProgress}
      error={startupError}
      retrying={retrying}
      onRetry={() => void retry()}
    />
  );
}
