import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { api, setToken } from "../api/client";
import { useApp } from "../context/AppContext";

function decodeTelegramResult(value: string): Record<string, string> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const bytes = Uint8Array.from(window.atob(padded), (char) => char.charCodeAt(0));
  const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const parsed: unknown = JSON.parse(decoded);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid_telegram_result");
  return Object.fromEntries(Object.entries(parsed).map(([key, item]) => [key, String(item)]));
}

export default function TelegramCallback() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { refreshUser } = useApp();
  const handled = useRef(false);
  const next = (() => { const value = params.get("next") || "/profile"; return value.startsWith("/") && !value.startsWith("//") ? value : "/profile"; })();

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const hash = window.location.hash;
    const query = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
    const state = query.get("state") || hashParams.get("state");
    window.history.replaceState(null, "", window.location.pathname);
    void (async () => {
      try {
        if (!state) throw new Error("telegram_state_missing");
        const encoded = hashParams.get("tgAuthResult") || query.get("tgAuthResult");
        let telegramData: Record<string, string>;
        if (encoded) {
          telegramData = decodeTelegramResult(encoded);
        } else {
          const source = hashParams.has("hash") ? hashParams : query;
          telegramData = Object.fromEntries(
            Array.from(source.entries()).filter(([key]) => key !== "state"),
          );
        }
        if (!telegramData.hash || (!telegramData.id && !telegramData.user)) {
          throw new Error("telegram_result_missing");
        }
        const result = await api.telegramWidgetLogin({ ...telegramData, state });
        setToken(result.access_token);
        await refreshUser();
        nav(next, { replace: true });
      } catch {
        nav("/login?error=telegram", { replace: true });
      }
    })();
  }, [nav, next, refreshUser]);

  return <main className="auth-page" aria-live="polite"><section className="auth-wrap"><div className="auth-card"><Loader2 className="animate-spin" size={28} aria-label="Signing in with Telegram" /><p className="auth-subtitle">Signing in with Telegram…</p></div></section></main>;
}
