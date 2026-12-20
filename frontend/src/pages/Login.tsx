import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Code2, Globe2, KeyRound, Loader2, Mail, Send } from "lucide-react";
import { api, ApiError, setToken } from "../api/client";
import { useApp } from "../context/AppContext";

type Step = "email" | "code";

/** Экрани ягонаи воридшавӣ: танҳо email-code ва се провайдери тасдиқшуда. */
export default function Login() {
  const { refreshUser } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = (() => { const value = params.get("next") || params.get("redirect") || ""; return value.startsWith("/") && !value.startsWith("//") ? value : "/profile"; })();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<Step>("email");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const hash = window.location.hash;
    const value = hash.startsWith("#token=") ? decodeURIComponent(hash.slice(7)) : "";
    if (!value) return;
    setToken(value); window.history.replaceState(null, "", window.location.pathname + window.location.search);
    void refreshUser().then(() => nav(next, { replace: true }));
  }, [nav, next, refreshUser]);
  useEffect(() => { if (!seconds) return; const timer = window.setInterval(() => setSeconds((v) => Math.max(0, v - 1)), 1000); return () => window.clearInterval(timer); }, [seconds]);

  const requestCode = async (event?: FormEvent) => {
    event?.preventDefault(); setError(""); setMessage("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError("Email-ро дуруст ворид кунед."); return; }
    setLoading(true);
    try { await api.requestEmailCode(email.trim()); setStep("code"); setSeconds(60); setMessage("Агар ин email дуруст бошад, коди 6-рақама фиристода шуд."); }
    catch (err) { setError(err instanceof ApiError ? err.message : "Фиристодани код имконнопазир аст."); }
    finally { setLoading(false); }
  };
  const verifyCode = async (event: FormEvent) => {
    event.preventDefault(); setError(""); setLoading(true);
    try { const result = await api.verifyEmailCode(email.trim(), code); setToken(result.access_token); await refreshUser(); nav(next, { replace: true }); }
    catch (err) { setError(err instanceof ApiError ? err.message : "Код нодуруст ё муҳлаташ гузаштааст."); }
    finally { setLoading(false); }
  };
  const oauth = (provider: "google" | "github") => window.location.assign(`/api/auth/${provider}/start`);
  const telegram = async () => {
    setError("");
    const webApp = (window as Window & { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp;
    if (!webApp?.initData) { setError("Telegram Login дар ин муҳит танзим нашудааст."); return; }
    setLoading(true);
    try { const result = await api.telegramLogin(webApp.initData); setToken(result.access_token); await refreshUser(); nav(next, { replace: true }); }
    catch (err) { setError(err instanceof ApiError ? err.message : "Воридшавӣ тавассути Telegram ноком шуд."); }
    finally { setLoading(false); }
  };
  return (
    <main className="auth-page" aria-labelledby="login-title"><div className="auth-bg" aria-hidden /><section className="auth-wrap"><div className="auth-card">
      <div className="auth-logo-wrap"><img src="/icons/donatshop-logo.png" alt="Donatshop" className="auth-logo" /></div>
      <h1 id="login-title" className="auth-title">Воридшавӣ</h1><p className="auth-subtitle">Ба ҳисоб ворид шавед ё ҳисоби нав созед</p>
      <form onSubmit={step === "email" ? requestCode : verifyCode} className="auth-form">
        <div className="auth-field"><label className="auth-label" htmlFor="login-email">Email</label><input id="login-email" className="auth-input" type="email" autoComplete="email" inputMode="email" value={email} disabled={step === "code"} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required /></div>
        {step === "code" && <div className="auth-field"><label className="auth-label" htmlFor="login-code">Коди тасдиқ</label><input id="login-code" className="auth-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="000000" required /></div>}
        {message && <div className="auth-success" role="status">{message}</div>}{error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" type="submit" disabled={loading || (step === "code" && code.length !== 6)}>{loading ? <Loader2 className="animate-spin" size={20} /> : step === "email" ? <Mail size={20} /> : <KeyRound size={20} />}{loading ? "Интизор шавед..." : step === "email" ? "Давом додан" : "Ворид шудан"}</button>
        {step === "code" && <button className="auth-secondary" type="button" disabled={loading || seconds > 0} onClick={() => void requestCode()}>{seconds ? `Такрор фиристодан (${seconds})` : "Такрор фиристодани код"}</button>}
      </form><div className="auth-divider"><span>ё</span></div><div className="auth-providers" aria-label="Усулҳои дигари воридшавӣ">
        <button className="auth-provider" type="button" onClick={() => oauth("google")}><Globe2 size={19} /> Continue with Google</button>
        <button className="auth-provider" type="button" onClick={() => void telegram()}><Send size={19} /> Continue with Telegram</button>
        <button className="auth-provider" type="button" onClick={() => oauth("github")}><Code2 size={19} /> Continue with GitHub</button>
      </div>
    </div></section></main>
  );
}
