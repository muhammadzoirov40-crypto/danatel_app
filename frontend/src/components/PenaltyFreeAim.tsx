import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import PowerMeter from "./PowerMeter";

/**
 * ⚽ PenaltyFreeAim — free aim anywhere (even outside goal = MISS on server),
 * power meter green->yellow->red->yellow->green, sends ONLY {x,y,speed_level}+idempotency.
 * Server computes keeper/speed/save/goal/miss/payout. Client animates returned result.
 * isBusy disables Shoot; inline error + Retry; null-safe ??; size stable.
 *
 * Small-screen layout fix:
 *  - the pad is `absolute inset-0` so it exactly fills `.pen-goal` → pad coords are the
 *    goal coords (crosshair lines up) and nothing can sit on top of it to eat taps;
 *  - PowerMeter + Shoot are portaled into `dock` (below `.pen-scene`) so the ball,
 *    the penalty spot and the pitch lines can never paint over the button;
 *  - `setPointerCapture` keeps drag-aiming alive when the finger leaves the pad.
 */
export type SpeedLevel = "green" | "yellow" | "red"; // green slow, yellow medium, red fast
export interface ShotResult { result?: string; goal?: boolean; saved?: boolean; miss?: boolean; keeper?: { x: number; y: number } | null; payout?: number | string | null; balance?: number | string | null; [k: string]: unknown }

interface Props {
  onShoot: (shot: { x: number; y: number; speed_level: SpeedLevel; idempotency_key: string }) => Promise<ShotResult>;
  busy?: boolean;
  /** Node below the pitch; when given, meter+Shoot are portaled into it. */
  dock?: HTMLElement | null;
  /** Normalised aim (0..1 of the goal) so the parent can move crosshair + aim arrow. */
  onAimChange?: (aim: { x: number; y: number }) => void;
}

export default function PenaltyFreeAim({ onShoot, busy = false, dock, onAimChange }: Props) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [aim, setAim] = useState({ x: 0.5, y: 0.5 });
  const [meter, setMeter] = useState(0);
  const levelRef = useRef<SpeedLevel>("green"); // 0..1
  const [level, setLevel] = useState<SpeedLevel>("green");
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastShot = useRef<{ x: number; y: number; speed_level: SpeedLevel; idempotency_key: string } | null>(null);

  // continuous green->yellow->red->yellow->green
  const color = meter < 0.5 ? "green" : meter < 0.75 ? "yellow" : meter < 0.95 ? "red" : "yellow";
  const speedLevel: SpeedLevel = levelRef.current; // not source; PowerMeter writes levelRef every frame
  void color; void speedLevel; void level; void setMeter; void setLevel; // kept for parity with the meter

  const applyAim = useCallback((x: number, y: number) => {
    const next = { x, y };
    setAim(next);
    onAimChange?.(next);
  }, [onAimChange]);

  /**
   * Aim inside the GOAL BOX only.
   * The pad is `absolute inset:0` inside `.pen-goal`, so the pad rect IS the goal rect →
   * 0..1 here == 0..100% of the goal. Pointer events cover BOTH touch and mouse.
   * Positions outside the goal are IGNORED (the target can never leave the frame).
   */
  const onMove = useCallback((e: React.PointerEvent) => {
    const r = areaRef.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return;
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return; // outside the goal → ignore
    applyAim(x, y);
  }, [applyAim]);

  const onDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    // Keep the drag alive after the pointer leaves the pad (touch + mouse).
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not supported */ }
    onMove(e);
  }, [onMove]);

  const shoot = useCallback(async () => {
    if (isBusy || busy) return;
    setIsBusy(true); setError(null);
    const shot = { x: aim.x, y: aim.y, speed_level: levelRef.current, idempotency_key: `penalty-${Date.now()}-${Math.random().toString(36).slice(2)}` };
    lastShot.current = shot;
    try {
      await onShoot(shot); // the page runs the full round (animation + banner + balance)
      setLevel(shot.speed_level);
    } catch (err) { console.error("[PenaltyFreeAim]", err); setError("Хатои API"); }
    finally { setIsBusy(false); }
  }, [aim, onShoot, isBusy, busy]);

  const retry = useCallback(async () => { if (lastShot.current) { /* retry same shot/idempotency */ try { setIsBusy(true); setError(null); await onShoot(lastShot.current); } catch (e) { console.error(e); setError("Хатои API"); } finally { setIsBusy(false); } } }, [onShoot]);

  const busyNow = isBusy || busy;

  const docked = (
    <>
      <div className="pen-dock-meter"><PowerMeter levelRef={levelRef} running={!busyNow} /></div>
      <button type="button" onClick={() => void shoot()} disabled={busyNow} className="pen-dock-shoot">Shoot</button>
      {error && <p className="pen-dock-error">{error} <button type="button" onClick={() => void retry()} className="underline">Retry</button></p>}
      {/* No raw API enum here — the page shows the localized win/loss banner. */}
    </>
  );

  return (
    <section className="pen-free-aim-root">
      <div
        ref={areaRef}
        onPointerDown={onDown}
        onPointerMove={onMove}
        className="pen-free-aim-area"
        role="application"
        aria-label="Гол"
      >
        {/* server goal bounds: GOAL_X0/Y0=0.15/0.22 → 0.85/0.80 of this pad */}
        <div className="pen-free-aim-frame" />
        {/* clamped 0..100% → the glowing circle always stays inside the goal frame */}
        <div className="pen-aim-dot" style={{ left: `${Math.max(0, Math.min(100, aim.x * 100))}%`, top: `${Math.max(0, Math.min(100, aim.y * 100))}%` }} />
      </div>
      {dock ? createPortal(docked, dock) : dock === undefined ? docked : null}
    </section>
  );
}
