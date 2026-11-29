import { useEffect, useRef, useState, type MutableRefObject } from "react";

/** ⚡ PowerMeter: triangle wave 0..1..0 / 1600ms. green<1/3<yellow<2/3<red. freeze while shot. */
export type PenaltySpeed = "green" | "yellow" | "red";
export const METER_PERIOD_MS = 1600;

export default function PowerMeter({ levelRef, running }: { levelRef: MutableRefObject<PenaltySpeed>; running: boolean }) {
  const [level, setLevel] = useState<PenaltySpeed>("green");
  const [pos, setPos] = useState(0);
  const raf = useRef(0);
  const start = useRef(performance.now());

  useEffect(() => {
    if (!running) { cancelAnimationFrame(raf.current); return; }
    start.current = performance.now();
    const tick = () => {
      const p0 = ((performance.now() - start.current) % METER_PERIOD_MS) / METER_PERIOD_MS;
      const p = p0 < 0.5 ? p0 * 2 : (1 - p0) * 2; // triangle 0..1..0
      const next: PenaltySpeed = p < 1 / 3 ? "green" : p < 2 / 3 ? "yellow" : "red";
      levelRef.current = next;
      setPos(p);
      setLevel((old) => (old === next ? old : next)); // only on change
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [running, levelRef]);

  const color = level === "green" ? "#22c55e" : level === "yellow" ? "#eab308" : "#ef4444";
  const label = level === "green" ? "Суст" : level === "yellow" ? "Миёна" : "Тез";
  return (
    <div className="w-full">
      <div className="relative h-[18px] w-full overflow-hidden rounded-full bg-gradient-to-r from-green-500 via-yellow-400 to-red-500">
        <div className="absolute top-0 h-[18px] w-1 -translate-x-1/2 rounded-full bg-white shadow" style={{ left: `${Math.round(pos * 100)}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] font-bold">
        <span style={{ color: level === "green" ? color : undefined }}>Суст</span>
        <span style={{ color: level === "yellow" ? color : undefined }}>Миёна</span>
        <span style={{ color: level === "red" ? color : undefined }}>Тез</span>
      </div>
      <p className="sr-only" aria-live="polite">{label}</p>
    </div>
  );
}
