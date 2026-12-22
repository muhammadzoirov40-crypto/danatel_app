import { useEffect, useRef, useState, type FormEvent, type ClipboardEvent, type KeyboardEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { KeyRound, Loader2, Mail, X } from "lucide-react";
import { api, ApiError, setToken } from "../api/client";
import { useApp } from "../context/AppContext";

type Provider = "google" | "telegram" | "github" | "apple" | "email";
const LAST_PROVIDER_KEY = "donatshop_last_auth_provider";

function ProviderIcon({ provider }: { provider: Exclude<Provider, "email"> }) {
  return <img className="auth-provider-icon" src={`/assets/brands/${provider}.svg`} alt="" aria-hidden="true" />;
}

export default function Login() {
  const { refreshUser, lang } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = (() => { const value = params.get("next") || params.get("redirect") || ""; return value.startsWith("/") && !value.startsWith("//") ? value : "/"; })();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetClosing, setSheetClosing] = useState(false);
  const [codeStep, setCodeStep] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(() => params.get("error") === "telegram" ? "Не удалось войти через Telegram. Попробуйте ещё раз." : params.get("error") === "apple" ? "Не удалось войти через Apple. Попробуйте ещё раз." : params.get("error") === "github" ? "Не удалось войти через GitHub. Попробуйте ещё раз." : params.get("error") === "google" ? "Не удалось войти через Google. Попробуйте ещё раз." : "");
  const [seconds, setSeconds] = useState(0);
  const [lastProvider, setLastProvider] = useState<Provider | null>(() => {
    try { return localStorage.getItem(LAST_PROVIDER_KEY) as Provider | null; } catch { return null; }
  });
  const codeRefs = useRef<Array<HTMLInputElement | null>>([]);
  const closeTimer = useRef<number | null>(null);

  const friendlyEmailError = (value: unknown, fallback: string) => {
    const detail = value instanceof ApiError ? value.message : "";
    const messages: Record<string, string> = {
      email_delivery_unavailable: "Хизматрасонии email ҳоло дастрас нест. Лутфан баъдтар кӯшиш кунед.",
      code_invalid_or_expired: "Код нодуруст аст ё муҳлати он гузаштааст.",
      code_locked: "Кӯшишҳо зиёд шуданд. Барои 15 дақиқа интизор шавед.",
      rate_limited: "Дархостҳо зиёд шуданд. Лутфан каме баъдтар кӯшиш кунед.",
      resend_too_soon: "Коди нав баъди 60 сония дастрас мешавад.",
      email_invalid: "Суроғаи email-ро дуруст ворид кунед.",
    };
    return messages[detail] || fallback;
  };

  const remember = (provider: Provider) => {
    setLastProvider(provider);
    try { localStorage.setItem(LAST_PROVIDER_KEY, provider); } catch { /* storage unavailable */ }
  };
  useEffect(() => {
    const hash = window.location.hash;
    const value = hash.startsWith("#token=") ? decodeURIComponent(hash.slice(7)) : "";
    if (!value) return;
    setToken(value); window.history.replaceState(null, "", window.location.pathname + window.location.search);
    void refreshUser().then(() => nav(next, { replace: true }));
  }, [nav, next, refreshUser]);
  useEffect(() => { if (!seconds) return; const timer = window.setInterval(() => setSeconds((v) => Math.max(0, v - 1)), 1000); return () => window.clearInterval(timer); }, [seconds]);

  const openEmail = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    setSheetClosing(false);
    setSheetOpen(true);
    setCodeStep(false);
    setError("");
    setMessage("");
    window.setTimeout(() => document.getElementById("login-email")?.focus(), 160);
  };
  const closeSheet = () => {
    if (loading || sheetClosing) return;
    setSheetClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setSheetOpen(false);
      setSheetClosing(false);
      setCodeStep(false);
      setCode("");
      setError("");
    }, 190);
  };
  const requestCode = async (event?: FormEvent) => {
    event?.preventDefault(); setError(""); setMessage("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError("Enter a valid email address."); return; }
    setLoading(true); remember("email");
    try { await api.requestEmailCode(email.trim(), lang); setCodeStep(true); setCode(""); setSeconds(60); setMessage("If this email is valid, a 6-digit code has been sent."); setTimeout(() => codeRefs.current[0]?.focus(), 120); }
    catch (err) { if (err instanceof ApiError && err.retryAfter) setSeconds(Math.min(err.retryAfter, 3600)); setError(friendlyEmailError(err, "Кодро фиристода натавонистем. Лутфан баъдтар кӯшиш кунед.")); }
    finally { setLoading(false); }
  };
  const verifyCode = async (value: string) => {
    if (value.length !== 6) return;
    setError(""); setLoading(true);
    try { const result = await api.verifyEmailCode(email.trim(), value); setToken(result.access_token); await refreshUser(); nav(next, { replace: true }); }
    catch (err) { setError(friendlyEmailError(err, "Код нодуруст аст ё муҳлати он гузаштааст.")); setCode(""); window.setTimeout(() => codeRefs.current[0]?.focus(), 80); }
    finally { setLoading(false); }
  };
  const updateCode = (value: string, index: number) => { const digits = value.replace(/\D/g, "").slice(0, 6); const nextCode = (code.slice(0, index) + digits + code.slice(index + 1)).slice(0, 6); setCode(nextCode); if (nextCode.length === 6) void verifyCode(nextCode); else if (digits && index < 5) codeRefs.current[index + 1]?.focus(); };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => { event.preventDefault(); const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6); setCode(digits); if (digits.length === 6) void verifyCode(digits); else codeRefs.current[digits.length]?.focus(); };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => { if (event.key === "Backspace" && !code[index] && index > 0) codeRefs.current[index - 1]?.focus(); };
  const oauth = (provider: Exclude<Provider, "email">) => {
    remember(provider);
    const suffix = provider === "apple" ? `?next=${encodeURIComponent(next)}` : "";
    const url = new URL(`/api/auth/${provider}/start${suffix}`, window.location.origin).toString();
    const webApp = (window as Window & { Telegram?: { WebApp?: { openLink?: (link: string, options?: { try_instant_view?: boolean }) => void } } }).Telegram?.WebApp;
    // Google Web OAuth-ро дар Telegram WebView иҷозат намедиҳад. Дар Mini App
    // онро ба browser-и беруна мекушоем, то cookie-и state ва callback якҷо бошанд.
    if (provider === "google" && webApp?.openLink) {
      webApp.openLink(url, { try_instant_view: false });
      return;
    }
    window.location.assign(url);
  };
  const telegram = async () => {
    remember("telegram");
    const webApp = (window as Window & { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp;
    if (!webApp?.initData) { window.location.assign("/api/auth/telegram/start"); return; }
    setLoading(true);
    try { const result = await api.telegramLogin(webApp.initData); setToken(result.access_token); await refreshUser(); nav(next, { replace: true }); }
    catch (err) { setError(err instanceof ApiError ? err.message : "Воридшавӣ тавассути Telegram ноком шуд."); }
    finally { setLoading(false); }
  };
  const badge = (provider: Provider) => lastProvider === provider ? <span className="auth-last-used">Last used</span> : null;

  return <main className="auth-page" aria-labelledby="login-title">
    <div className="auth-bg" aria-hidden="true" />
    <section className="auth-wrap"><div className="auth-card">
      <div className="auth-logo-wrap"><img src="/icons/donatshop-logo.png" alt="Donat.shop" className="auth-logo" /></div>
      <h1 id="login-title" className="auth-title">Donat.shop</h1>
      <div className="auth-providers" aria-label="Sign-in methods">
        <button className="auth-provider auth-provider-light" type="button" onClick={() => oauth("google")} disabled={loading}><ProviderIcon provider="google" /><span>Continue with Google</span>{badge("google")}</button>
        <button className="auth-provider auth-provider-light" type="button" onClick={() => void telegram()} disabled={loading}><ProviderIcon provider="telegram" /><span>Continue with Telegram</span>{badge("telegram")}</button>
        <button className="auth-provider auth-provider-light" type="button" onClick={() => oauth("github")} disabled={loading}><ProviderIcon provider="github" /><span>Continue with GitHub</span>{badge("github")}</button>
        <button className="auth-provider auth-provider-email" type="button" onClick={openEmail} disabled={loading}><Mail size={20} /><span>Continue with email</span>{badge("email")}</button>
      </div>
      {error && !sheetOpen && <div className="auth-error auth-page-error" role="alert">{error}</div>}
    </div></section>
    {sheetOpen && <div className={`auth-sheet-backdrop${sheetClosing ? " is-closing" : ""}`} role="presentation" onMouseDown={closeSheet}><section className={`auth-sheet${sheetClosing ? " is-closing" : ""}`} role="dialog" aria-modal="true" aria-labelledby="email-sheet-title" onMouseDown={(event) => event.stopPropagation()}>
      <button className="auth-sheet-close" type="button" onClick={closeSheet} aria-label="Close"><X size={20} /></button>
      <h2 id="email-sheet-title">{codeStep ? "Enter verification code" : "Continue with email"}</h2>
      {!codeStep ? <form onSubmit={requestCode} className="auth-form"><label className="auth-label" htmlFor="login-email">Email</label><input id="login-email" className="auth-input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required />{error && <div className="auth-error" role="alert">{error}</div>}<button className="auth-submit" type="submit" disabled={loading}>{loading ? <Loader2 className="animate-spin" size={20} /> : <Mail size={20} />} {loading ? "Sending..." : "Continue"}</button></form> : <div className="auth-form"><p className="auth-sheet-note">{message || "Enter the 6-digit code from your email."}</p><div className="auth-code-grid">{Array.from({ length: 6 }, (_, index) => <input key={index} ref={(node) => { codeRefs.current[index] = node; }} className="auth-code-cell" inputMode="numeric" autoComplete={index === 0 ? "one-time-code" : "off"} maxLength={index === 0 ? 6 : 1} value={code[index] || ""} onChange={(event) => updateCode(event.target.value, index)} onPaste={onPaste} onKeyDown={(event) => onKeyDown(event, index)} aria-label={`Code digit ${index + 1}`} disabled={loading} />)}</div>{error && <div className="auth-error" role="alert">{error}</div>}<button className="auth-secondary" type="button" disabled={loading || seconds > 0} onClick={() => void requestCode()}>{seconds ? `Resend code (${seconds})` : "Resend code"}</button><button className="auth-change-email" type="button" onClick={() => { setCodeStep(false); setCode(""); setError(""); }}>Change email</button></div>}
    </section></div>}
  </main>;
}
