import { useCallback, useRef, useState } from "react";
import PowerMeter from "./PowerMeter";

/**
 * ⚽ PenaltyFreeAim — free aim anywhere (even outside goal = MISS on server),
 * power meter green->yellow->red->yellow->green, sends ONLY {x,y,speed_level}+idempotency.
 * Server computes keeper/speed/save/goal/miss/payout. Client animates returned result.
 * isBusy disables Shoot; inline error + Retry; null-safe ??; size stable.
 */
export type SpeedLevel = "green" | "yellow" | "red"; // green slow, yellow medium, red fast
export interface ShotResult { result?: string; goal?: boolean; saved?: boolean; miss?: boolean; keeper?: { x: number; y: number } | null; payout?: number | string | null; balance?: number | string | null; [k: string]: unknown }

export default function PenaltyFreeAim({ onShoot, busy = false }: { onShoot: (shot: { x: number; y: number; speed_level: SpeedLevel; idempotency_key: string }) => Promise<ShotResult>; busy?: boolean }) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [aim, setAim] = useState({ x: 0.5, y: 0.5 });
  const [meter, setMeter] = useState(0);
  const levelRef = useRef<SpeedLevel>("green"); // 0..1
  const [level, setLevel] = useState<SpeedLevel>("green");
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ShotResult | null>(null);
  const lastShot = useRef<{ x: number; y: number; speed_level: SpeedLevel; idempotency_key: string } | null>(null);

  // continuous green->yellow->red->yellow->green
  const color = meter < 0.5 ? "green" : meter < 0.75 ? "yellow" : meter < 0.95 ? "red" : "yellow";
  const speedLevel: SpeedLevel = levelRef.current; // not source; PowerMeter writes levelRef every frame

  const onMove = useCallback((e: React.PointerEvent) => {
    const r = areaRef.current?.getBoundingClientRect(); if (!r) return;
    const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height; // allow outside 0..1 = MISS
    setAim({ x, y });
  }, []);

  const shoot = useCallback(async () => {
    if (isBusy || busy) return;
    setIsBusy(true); setError(null);
    const shot = { x: aim.x, y: aim.y, speed_level: levelRef.current, idempotency_key: `penalty-${Date.now()}-${Math.random().toString(36).slice(2)}` };
    lastShot.current = shot;
    try {
      const r = await onShoot(shot);
      setResult(r ?? {}); setLevel(shot.speed_level);
    } catch (err) { console.error("[PenaltyFreeAim]", err); setError("Хатои API"); }
    finally { setIsBusy(false); }
  }, [aim, speedLevel, onShoot, isBusy, busy]);

  const retry = useCallback(async () => { if (lastShot.current) { /* retry same shot/idempotency */ try { setIsBusy(true); setError(null); const r = await onShoot(lastShot.current); setResult(r ?? {}); } catch (e) { console.error(e); setError("Хатои API"); } finally { setIsBusy(false); } } }, [onShoot]);

  const busyNow = isBusy || busy;
  return (
    <section className="w-full max-w-[420px] mx-auto min-w-0">
      <div ref={areaRef} onPointerMove={onMove} onPointerDown={onMove} className="pen-free-aim-area relative aspect-[16/9] w-full rounded-2xl border border-slate-200 bg-emerald-500/10 touch-none overflow-hidden" role="application" aria-label="Гол">
        <div className="pen-frame pen-free-aim-frame" style={{left:"15%",top:"22%",width:"70%",height:"58%"}} />
        <div className="absolute left-1/2 top-1/2 h-2 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
        <div className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400" style={{ left: `${Math.max(-20, Math.min(120, aim.x * 100))}%`, top: `${Math.max(-20, Math.min(120, aim.y * 100))}%` }} />
        {/* one keeper visual handled by parent animation; no duplicate keeper */}
      </div>
      <div className="mt-3"><PowerMeter levelRef={levelRef} running={!busyNow} /></div>
      <button type="button" onClick={() => void shoot()} disabled={busyNow} className="mt-3 inline-flex h-[46px] w-full items-center justify-center rounded-full bg-[linear-gradient(135deg,#f59e0b,#f97316)] text-[16px] font-extrabold text-white disabled:opacity-50 active:scale-[.97]">Shoot</button>
      {error && <p className="mt-2 text-center text-[13px] font-bold text-rose-600">{error} <button type="button" onClick={() => void retry()} className="underline">Retry</button></p>}
      <p className="mt-2 text-center text-[12px] font-bold">{result?.result ?? result?.goal ?? ""}{result?.miss ? " MISS" : ""}</p>
    </section>
  );
}
