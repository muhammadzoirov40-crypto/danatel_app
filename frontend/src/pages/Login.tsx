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
  const { refreshUser } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = (() => { const value = params.get("next") || params.get("redirect") || ""; return value.startsWith("/") && !value.startsWith("//") ? value : "/profile"; })();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [codeStep, setCodeStep] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(() => params.get("error") === "telegram" ? "Не удалось войти через Telegram. Попробуйте ещё раз." : params.get("error") === "apple" ? "Не удалось войти через Apple. Попробуйте ещё раз." : params.get("error") === "github" ? "Не удалось войти через GitHub. Попробуйте ещё раз." : "");
  const [seconds, setSeconds] = useState(0);
  const [lastProvider, setLastProvider] = useState<Provider | null>(() => {
    try { return localStorage.getItem(LAST_PROVIDER_KEY) as Provider | null; } catch { return null; }
  });
  const codeRefs = useRef<Array<HTMLInputElement | null>>([]);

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

  const openEmail = () => { setSheetOpen(true); setCodeStep(false); setError(""); setMessage(""); setTimeout(() => document.getElementById("login-email")?.focus(), 120); };
  const closeSheet = () => { if (!loading) { setSheetOpen(false); setCodeStep(false); setCode(""); setError(""); } };
  const requestCode = async (event?: FormEvent) => {
    event?.preventDefault(); setError(""); setMessage("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError("Enter a valid email address."); return; }
    setLoading(true); remember("email");
    try { await api.requestEmailCode(email.trim()); setCodeStep(true); setCode(""); setSeconds(60); setMessage("If this email is valid, a 6-digit code has been sent."); setTimeout(() => codeRefs.current[0]?.focus(), 120); }
    catch (err) { setError(err instanceof ApiError ? err.message : "Could not send the code."); }
    finally { setLoading(false); }
  };
  const verifyCode = async (value: string) => {
    if (value.length !== 6) return;
    setError(""); setLoading(true);
    try { const result = await api.verifyEmailCode(email.trim(), value); setToken(result.access_token); await refreshUser(); nav(next, { replace: true }); }
    catch (err) { setError(err instanceof ApiError ? err.message : "The code is invalid or expired."); setCode(""); setTimeout(() => codeRefs.current[0]?.focus(), 80); }
    finally { setLoading(false); }
  };
  const updateCode = (value: string, index: number) => { const digits = value.replace(/\D/g, "").slice(0, 6); const nextCode = (code.slice(0, index) + digits + code.slice(index + 1)).slice(0, 6); setCode(nextCode); if (nextCode.length === 6) void verifyCode(nextCode); else if (digits && index < 5) codeRefs.current[index + 1]?.focus(); };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => { event.preventDefault(); const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6); setCode(digits); if (digits.length === 6) void verifyCode(digits); else codeRefs.current[digits.length]?.focus(); };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => { if (event.key === "Backspace" && !code[index] && index > 0) codeRefs.current[index - 1]?.focus(); };
  const oauth = (provider: Exclude<Provider, "email">) => { remember(provider); const suffix = provider === "apple" ? `?next=${encodeURIComponent(next)}` : ""; window.location.assign(`/api/auth/${provider}/start${suffix}`); };
  const telegram = async () => {
    remember("telegram");
    const webApp = (window as Window & { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp;
    if (!webApp?.initData) { window.location.assign("/api/auth/telegram/start"); return; }
    setLoading(true);
    try { const result = await api.telegramLogin(webApp.initData); setToken(result.access_token); await refreshUser(); nav(next, { replace: true }); }
    catch (err) { setError(err instanceof ApiError ? err.message : "Telegram sign-in failed."); }
    finally { setLoading(false); }
  };
  const badge = (provider: Provider) => lastProvider === provider ? <span className="auth-last-used">Last used</span> : null;

  return <main className="auth-page" aria-labelledby="login-title">
    <div className="auth-bg" aria-hidden="true" />
    <section className="auth-wrap"><div className="auth-card">
      <div className="auth-logo-wrap"><img src="/icons/donatshop-logo.png" alt="Donat.shop" className="auth-logo" /></div>
      <h1 id="login-title" className="auth-title">Donat.shop</h1>
      <p className="auth-subtitle">Sign in to continue</p>
      <p className="auth-provider-hint">Choose a sign-in method</p>
      <div className="auth-providers" aria-label="Sign-in methods">
        <button className="auth-provider auth-provider-light" type="button" onClick={() => oauth("google")} disabled={loading}><ProviderIcon provider="google" /><span>Continue with Google</span>{badge("google")}</button>
        <button className="auth-provider auth-provider-light" type="button" onClick={() => void telegram()} disabled={loading}><ProviderIcon provider="telegram" /><span>Continue with Telegram</span>{badge("telegram")}</button>
        <button className="auth-provider auth-provider-light" type="button" onClick={() => oauth("github")} disabled={loading}><ProviderIcon provider="github" /><span>Continue with GitHub</span>{badge("github")}</button>
        <button className="auth-provider auth-provider-light" type="button" onClick={() => oauth("apple")} disabled={loading}><ProviderIcon provider="apple" /><span>Continue with Apple</span>{badge("apple")}</button>
        <button className="auth-provider auth-provider-email" type="button" onClick={openEmail} disabled={loading}><Mail size={20} /><span>Continue with email</span>{badge("email")}</button>
      </div>
      {error && !sheetOpen && <div className="auth-error auth-page-error" role="alert">{error}</div>}
      <div className="auth-links"><a href="/privacy">Privacy policy</a><a href="/terms">Terms of service</a></div>
    </div></section>
    {sheetOpen && <div className="auth-sheet-backdrop" role="presentation" onMouseDown={closeSheet}><section className="auth-sheet" role="dialog" aria-modal="true" aria-labelledby="email-sheet-title" onMouseDown={(event) => event.stopPropagation()}>
      <button className="auth-sheet-close" type="button" onClick={closeSheet} aria-label="Close"><X size={20} /></button>
      <h2 id="email-sheet-title">{codeStep ? "Enter verification code" : "Continue with email"}</h2>
      {!codeStep ? <form onSubmit={requestCode} className="auth-form"><label className="auth-label" htmlFor="login-email">Email</label><input id="login-email" className="auth-input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required />{error && <div className="auth-error" role="alert">{error}</div>}<button className="auth-submit" type="submit" disabled={loading}>{loading ? <Loader2 className="animate-spin" size={20} /> : <Mail size={20} />} {loading ? "Sending..." : "Continue"}</button></form> : <div className="auth-form"><p className="auth-sheet-note">{message || "Enter the 6-digit code from your email."}</p><div className="auth-code-grid">{Array.from({ length: 6 }, (_, index) => <input key={index} ref={(node) => { codeRefs.current[index] = node; }} className="auth-code-cell" inputMode="numeric" autoComplete={index === 0 ? "one-time-code" : "off"} maxLength={1} value={code[index] || ""} onChange={(event) => updateCode(event.target.value, index)} onPaste={onPaste} onKeyDown={(event) => onKeyDown(event, index)} aria-label={`Code digit ${index + 1}`} disabled={loading} />)}</div>{error && <div className="auth-error" role="alert">{error}</div>}<button className="auth-secondary" type="button" disabled={loading || seconds > 0} onClick={() => void requestCode()}>{seconds ? `Resend code (${seconds})` : "Resend code"}</button><button className="auth-change-email" type="button" onClick={() => { setCodeStep(false); setCode(""); setError(""); }}>Change email</button></div>}
    </section></div>}
  </main>;
}
