import { useEffect, useMemo, useState } from "react";
import { getToken } from "../api/client";

/**
 * 🎁 Танзимоти бонус (ADMIN). strict backend; not retroactive; audit.
 * threshold sm -> backend bonus_threshold_diram. percent 1..100.
 */
export default function BonusSettingsAdmin() {
  const [threshold, setThreshold] = useState("100"); // Ҳадди пурра (sm)
  const [percent, setPercent] = useState("10");      // Фоиз (%)
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const token = getToken();
        const res = await fetch("/api/admin/bonus-settings", { headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: "include" });
        if (!res.ok) { const body = await res.text(); throw new Error(`${res.status} ${body}`); }
        const d = await res.json(); setThreshold(String(d.threshold ?? 100)); setPercent(String(d.percent ?? 10));
      } catch (err) { console.error("[BonusSettingsAdmin] GET", err); setMsg(`Хато дар боркунии танзимот: ${err instanceof Error ? err.message : String(err)}`); }
      finally { setLoading(false); }
    })();
  }, []);

  const preview = useMemo(() => {
    const thresholdN = Number(threshold) || 0; const percentN = Number(percent) || 0;
    const top = 150; // example
    // integer diram preview
    const topDiram = Math.round(top * 100); const thrDiram = Math.round(thresholdN * 100);
    const bonusDiram = topDiram >= thrDiram ? Math.floor((topDiram * percentN) / 100) : 0;
    const bonusSm = (bonusDiram / 100).toFixed(2).replace(/\.0+$/, "").replace(/(\.\d*[1-9])0+$/, "$1");
    return `Пур кардан ${top} sm -> бонус ${bonusSm} sm`;
  }, [threshold, percent]);

  const save = async () => {
    setSaving(true); setMsg(null);
    const thresholdN = Number(threshold); const percentN = Number(percent);
    if (!(thresholdN > 0 && thresholdN <= 100000)) { setMsg("Ҳадди пурра бояд > 0 ва <= 100000 sm бошад"); setSaving(false); return; }
    if (!(percentN >= 1 && percentN <= 100)) { setMsg("Фоиз бояд аз 1 то 100 бошад"); setSaving(false); return; }
    try {
      const token = getToken();
      const res = await fetch("/api/admin/bonus-settings", { method: "PUT", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, credentials: "include", body: JSON.stringify({ threshold: thresholdN, percent: percentN }) });
      if (!res.ok) { const body = await res.text(); throw new Error(`${res.status} ${body}`); }
      setMsg("Сабт шуд"); // success toast text
    } catch (err) { console.error("[BonusSettingsAdmin] PUT", err); setMsg(`Хато дар сабт: ${err instanceof Error ? err.message : String(err)}`); } finally { setSaving(false); }
  };

  return (
    <section className="rounded-3xl border border-[#f3d878] bg-white p-4 dark:border-amber-400/30 dark:bg-slate-900">
      <h3 className="text-[16px] font-extrabold text-slate-900 dark:text-white">Танзимоти бонус</h3>
      <div className="mt-3 flex flex-col gap-2">
        <label className="text-[13px] font-bold text-slate-600 dark:text-slate-300">Ҳадди пурра (sm)
          <input value={threshold} onChange={(e) => setThreshold(e.target.value)} inputMode="decimal" disabled={loading} className="mt-1 h-[44px] w-full rounded-2xl border border-slate-200 px-3 tabular-nums dark:bg-slate-800 dark:text-white" /></label>
        <label className="text-[13px] font-bold text-slate-600 dark:text-slate-300">Фоиз (%)
          <input value={percent} onChange={(e) => setPercent(e.target.value)} inputMode="numeric" disabled={loading} className="mt-1 h-[44px] w-full rounded-2xl border border-slate-200 px-3 tabular-nums dark:bg-slate-800 dark:text-white" /></label>
      </div>
      <p className="mt-2 text-center text-[12px] font-bold text-[#5d6a8a] dark:text-slate-400">{preview}</p>
      <button type="button" onClick={() => void save()} disabled={saving} className="mt-3 inline-flex h-[44px] w-full items-center justify-center rounded-full bg-[linear-gradient(135deg,#f59e0b,#f97316)] text-[15px] font-extrabold text-white active:scale-[.97]">Save</button>
      {msg && <p className="mt-2 text-center text-[13px] font-bold text-slate-700 dark:text-amber-100">{msg}</p>}
    </section>
  );
}
