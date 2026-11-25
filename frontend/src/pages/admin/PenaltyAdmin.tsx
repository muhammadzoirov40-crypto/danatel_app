import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { api } from "../../api/client";
import { Toggle } from "../../components/ui/micro";

export default function PenaltyAdmin() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [data, setData] = useState<any>(null);

  async function load() {
    setLoading(true);
    setErr(null);
    try {
      const d = await api.penaltySettings();
      setData(d);
    } catch (e: any) {
      setErr(e?.message || "Хатогӣ");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function save() {
    if (!data) return;
    setSaving(true);
    setErr(null);
    setOk(false);
    try {
      const d = await api.updatePenaltySettings(data);
      setData(d);
      setOk(true);
      setTimeout(() => setOk(false), 2000);
    } catch (e: any) {
      setErr(e?.message || "Хатогӣ");
    } finally {
      setSaving(false);
    }
  }

  function setField(k: string, v: any) {
    setData((d: any) => ({ ...d, [k]: v }));
  }

  if (loading) {
    return <div className="flex items-center gap-2 py-10 text-slate-500"><Loader2 className="animate-spin" /> Боргирӣ...</div>;
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <h2 className="text-lg font-extrabold text-slate-800">⚽ Танзимоти Пеналти</h2>
      {err && <div className="rounded-xl bg-rose-50 px-4 py-2 text-sm text-rose-700">{err}</div>}
      {ok && <div className="rounded-xl bg-emerald-50 px-4 py-2 text-sm text-emerald-700">Сабт шуд</div>}
      {data && (
        <>
          <div className="flex items-center gap-2 text-sm font-bold">
            <Toggle checked={!!data.enabled} label="Фаъол" onChange={(v) => setField("enabled", v)} />
            Фаъол
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Мин. шарт</label>
              <input className="input w-full" value={data.min_bet} onChange={(e) => setField("min_bet", e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Макс. шарт</label>
              <input className="input w-full" value={data.max_bet} onChange={(e) => setField("max_bet", e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Коэфф. (shoot)</label>
              <input className="input w-full" value={data.modes?.shoot ?? "2.00"} onChange={(e) => setData((d: any) => ({ ...d, modes: { ...(d.modes || {}), shoot: e.target.value } }))} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Коэфф. (defend)</label>
              <input className="input w-full" value={data.modes?.defend ?? "2.00"} onChange={(e) => setData((d: any) => ({ ...d, modes: { ...(d.modes || {}), defend: e.target.value } }))} />
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-bold text-slate-700">Ҷадвали душворӣ (tiers)</p>
            <p className="text-xs text-slate-500 mb-2">win_prob аз 0 то 1. coefficient холӣ гузоштан мумкин (null) → кэффициенти modes истифода мешавад.</p>
            {Array.isArray(data.tiers) && data.tiers.map((t: any, i: number) => (
              <div key={i} className="mb-2 rounded-xl border border-slate-200 p-3 grid grid-cols-2 md:grid-cols-4 gap-2">
                <input className="input text-sm" placeholder="min_bet" value={t.min_bet} onChange={(e) => {
                  const tiers = [...data.tiers]; tiers[i] = { ...tiers[i], min_bet: e.target.value }; setField("tiers", tiers);
                }} />
                <input className="input text-sm" placeholder="max_bet" value={t.max_bet} onChange={(e) => {
                  const tiers = [...data.tiers]; tiers[i] = { ...tiers[i], max_bet: e.target.value }; setField("tiers", tiers);
                }} />
                <input className="input text-sm" placeholder="win_prob (0..1)" value={String(t.win_prob)} onChange={(e) => {
                  const tiers = [...data.tiers]; tiers[i] = { ...tiers[i], win_prob: Number(e.target.value) || 0 }; setField("tiers", tiers);
                }} />
                <input className="input text-sm" placeholder="coef or empty" value={t.coefficient ?? ""} onChange={(e) => {
                  const tiers = [...data.tiers]; tiers[i] = { ...tiers[i], coefficient: e.target.value === "" ? null : e.target.value }; setField("tiers", tiers);
                }} />
              </div>
            ))}
          </div>
          <button type="button" disabled={saving} onClick={save} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">
            {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />} Сабт кардан
          </button>
        </>
      )}
    </div>
  );
}
