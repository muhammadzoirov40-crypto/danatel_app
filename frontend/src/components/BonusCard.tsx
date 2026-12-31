import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Gift, RefreshCw, TriangleAlert } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { Ic } from "./Icons";
import DonatshopAnimation from "./DonatshopAnimation";

/**
 * 🎁 Пур кун ва бонус бигир — ONE row.
 * bonus = topUp * percent / 100 (current server settings, NOT hardcoded).
 * Exact integer diram; client only displays API `bonus`. Card size unchanged.
 */
interface BonusProgress {
  dayTotal?: number; day_total?: number; toppedUp?: number; topped_up?: number; dayTotalDiram?: number;
  bonus?: number; bonusDiram?: number; totalBonus?: number; total_bonus?: number;
  threshold?: number; threshold_diram?: number; bonus_threshold_diram?: number;
  percent?: number; bonus_percent?: number; [k: string]: unknown;
}
interface Props { variant?: "full" | "compact" }

const BLOCK = "w-full min-h-[178px] rounded-3xl";
const SM_PER = 100; // 1 sm = 100 diram

/** integer diram from sm (no raw float display math). */
export function toDiram(value: number | string): number {
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * SM_PER);
}

/** integer diram -> sm string, trimmed max 2 decimals, no trailing zeros. */
export function formatSmFromDiram(diram: number): string {
  const d = Math.trunc(Number(diram) || 0);
  const neg = d < 0;
  const abs = Math.abs(d);
  const sm = Math.floor(abs / 100);
  const frac = abs % 100;
  const int = sm.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u202F");
  const frac2 = frac === 0 ? "" : (frac < 10 ? `0${frac}` : `${frac}`).replace(/0+$/, "");
  return `${neg ? "-" : ""}${int}${frac2 ? `.${frac2}` : ""}`;
}

/** format sm via integer diram; no raw float multiplication for shown amount. */
export function formatSm(value: number | string): string { return formatSmFromDiram(toDiram(value)); }

/** exact 10%-style helper: floor(toppedUpDiram/10)=bonus for 10%; general percent. server is source of truth. */
export function bonusDiramFromToppedUp(toppedUp: number | string, percent = 10, thresholdSm = 100): number {
  const total = Math.max(0, toDiram(toppedUp));
  const thresholdDiram = toDiram(thresholdSm);
  if (total < thresholdDiram) return 0;
  return Math.floor((total * percent) / 100); // integer diram, floor
}

export default function BonusCard({ variant = "full" }: Props) {
  const { t, user } = useApp();
  const authed = !!user;
  const [dayTotal, setDayTotal] = useState(0);
  const [bonus, setBonus] = useState(0);
  const [threshold, setThreshold] = useState(100);
  const [percent, setPercent] = useState(10);
  const [pending, setPending] = useState(0); // «В интизорӣ» (pending + awaiting_receipt, НА spent)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); setError(false); setDayTotal(0); setBonus(0); return; }
    setLoading(true); setError(false);
    const fetchOnce = async () => { const c = new AbortController(); const timer = window.setTimeout(() => c.abort(), 10000); try { return await api.bonusOverview(); } finally { window.clearTimeout(timer); } };
    try {
      let d: BonusProgress;
      try { d = (await fetchOnce()) as unknown as BonusProgress; } catch (e) { console.error("[BonusCard] retry", e); d = (await fetchOnce()) as unknown as BonusProgress; }
      const total = Number((d as any).todayTotal ?? d.dayTotal ?? d.day_total ?? d.toppedUp ?? d.topped_up ?? (Number(d.dayTotalDiram ?? 0) / SM_PER));
      setDayTotal(Number.isFinite(total) ? Math.max(0, total) : 0);
      setBonus(Number.isFinite(Number((d as any).bonusEarnedToday ?? d.bonus ?? d.totalBonus ?? d.total_bonus ?? 0)) ? Math.max(0, Number((d as any).bonusEarnedToday ?? d.bonus ?? d.totalBonus ?? d.total_bonus ?? 0)) : 0);
      setPending(Number.isFinite(Number((d as any).pendingTotal ?? (d as any).pending_total ?? 0)) ? Math.max(0, Number((d as any).pendingTotal ?? (d as any).pending_total ?? 0)) : 0);
      const tiers0 = (d as any).tiers;
      const th0 = Array.isArray(tiers0) && tiers0[0] ? Number(tiers0[0].reach ?? tiers0[0].threshold_amount) : NaN;
      setThreshold(Number.isFinite(th0) ? th0
        : (Number.isFinite(Number((d as any).threshold ?? (d as any).threshold_diram ?? (d as any).bonus_threshold_diram ?? 100)) ? Number((d as any).threshold ?? ((Number((d as any).threshold_diram ?? (d as any).bonus_threshold_diram ?? 10000)) / SM_PER)) : 100));
      setPercent(Number.isFinite(Number(d.percent ?? d.bonus_percent ?? 10)) ? Number(d.percent ?? d.bonus_percent ?? 10) : 10);
    } catch (err) { console.error("[BonusCard] GET /api/bonus/overview failed", err); setError(true); } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load, user]);

  // 🔄 навсозии зинда: бозгашт ба фон + пас аз пуркунии муваффақ (бе тағифи logic)
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible") void load(); };
    const onRefresh = () => void load();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onRefresh);
    window.addEventListener("donatshop:bonus-refresh", onRefresh);
    window.addEventListener("donatshop:topup-success", onRefresh);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onRefresh);
      window.removeEventListener("donatshop:bonus-refresh", onRefresh);
      window.removeEventListener("donatshop:topup-success", onRefresh);
    };
  }, [load]);

  const openTopup = () => window.dispatchEvent(new CustomEvent("donatshop:open-topup", { detail: { amount: dayTotal } }));

  const shell = [BLOCK, "flex min-w-0 flex-col justify-between overflow-hidden", "rounded-3xl border border-[#f3d878] p-4 pb-[14px]", "bg-[linear-gradient(160deg,#fffbef,#fff1c7)] shadow-[0_10px_24px_-12px_rgba(180,120,10,0.28)]", "dark:border-amber-400/30 dark:bg-[linear-gradient(160deg,#2a2213,#1c1810)]", variant === "compact" ? "" : ""].join(" ");
  const caption = `Дар як рӯз аз ${formatSm(threshold)} сомонӣ: бонус ${percent}%`;

  if (!authed) return <section aria-label={t("topupBonusOffer")} className={`${shell} items-center justify-center gap-2`}><Gift className="h-6 w-6 text-amber-600" /><p className="text-[13px] font-bold text-center text-slate-700 dark:text-amber-100">{t("login")}</p><a href="/login" className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[linear-gradient(135deg,#f59e0b,#f97316)] px-4 text-[15px] font-extrabold text-white">{t("login")}</a></section>;

  if (loading) return <div aria-busy="true" aria-live="polite" className={`${shell} animate-pulse`}><div className="h-7 w-40 max-w-full rounded-[10px] bg-slate-200 dark:bg-slate-800" /><div className="h-[70px] rounded-2xl border border-[#f3d878]/70 bg-white/70 dark:bg-white/[0.08]" /><div className="h-[44px] rounded-full bg-slate-200 dark:bg-slate-800" /></div>;

  if (error) return <div role="alert" className={`${shell} justify-center gap-1.5`}><Ic icon={TriangleAlert} size="sm" className="text-rose-500" /><p className="text-center text-[13px] font-bold leading-snug text-rose-800 dark:text-rose-200">{t("bonusLoadError")}</p><button type="button" onClick={() => void load()} className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-rose-600 px-4 text-[13px] font-extrabold text-white transition active:scale-[.97]"><Ic icon={RefreshCw} size="sm" />{t("retry")}</button></div>;

  const zero = dayTotal <= 0 && bonus <= 0;
  return (
    <section aria-label={t("topupBonusOffer")} className={shell}>
      <div className="flex min-w-0 items-start gap-2"><span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-[10px] text-white bg-[linear-gradient(135deg,#fbbf24,#f97316)] shadow-[0_4px_10px_-4px_rgba(249,115,22,.6)]"><Gift className="h-4 w-4" strokeWidth={2.4} /></span><h3 className="min-w-0 flex-1 break-words text-[16px] font-extrabold leading-tight tracking-tight text-[#3a2a06] dark:text-amber-100">{t("topupBonusOffer")}</h3><DonatshopAnimation name="coin" size={28} /></div>

      <div className="rounded-2xl border border-[#f3d878]/70 bg-white/70 px-3 py-2 dark:border-amber-400/30 dark:bg-white/[0.08]">
        <div className="grid w-full min-w-0 grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="min-w-0 text-left"><div className="text-[11.5px] font-bold text-[#5d6a8a] dark:text-slate-400">Пур кардед</div><div className={`mt-0.5 whitespace-nowrap tabular-nums font-extrabold text-[clamp(18px,5.6vw,23px)] ${zero ? "text-[#5d6a8a] dark:text-slate-400" : "text-[#12204a] dark:text-white"}`}>{formatSm(dayTotal)} <span className="text-[10px] font-bold">сомонӣ</span></div></div>
          <span className="grid h-7 w-7 place-items-center rounded-full text-white bg-[linear-gradient(135deg,#fbbf24,#f97316)] shadow-[0_4px_10px_-4px_rgba(249,115,22,.6)]"><ArrowRight className="h-4 w-4" /></span>
          <div className="min-w-0 text-right"><div className="text-[11.5px] font-bold text-[#5d6a8a] dark:text-slate-400">Бонус</div><div className={`mt-0.5 whitespace-nowrap tabular-nums font-extrabold text-[clamp(18px,5.6vw,23px)] ${zero ? "text-[#0f8a52]/60 dark:text-green-400/60" : "text-[#0f8a52] dark:text-green-400"}`}>+{formatSm(bonus)} <span className="text-[10px] font-bold">сомонӣ</span></div></div>
        </div>
      </div>

      {pending > 0 && <div className="text-center text-[11.5px] font-bold text-[#9a7b1f] dark:text-amber-300" aria-live="polite">В интизорӣ: {formatSm(pending)} сомонӣ</div>}

      <div className="text-center text-[11.5px] font-bold text-[#5d6a8a] dark:text-slate-400">{caption}</div>

      <button type="button" onClick={openTopup} className={`mt-2 inline-flex min-h-[44px] items-center justify-center gap-2 self-center rounded-full border-0 px-4 text-[13px] font-extrabold text-white bg-[linear-gradient(135deg,#f59e0b,#f97316)] shadow-[0_8px_18px_rgba(249,115,22,.35),inset_0_1px_0_rgba(255,255,255,.35)] transition active:scale-[.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 ${variant === "compact" ? "w-full max-w-[180px]" : "w-full text-[15px]"}`}><Gift className="h-[18px] w-[18px] shrink-0" strokeWidth={2.4} />{t("topup")}</button>
    </section>
  );
}
