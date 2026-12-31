import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { api } from "../../api/client";
import { ADMIN_ICONS } from "../../components/admin/icons";
import {
  Button,
  Field,
  Input,
  OkNote,
  SectionCard,
  Toggle,
} from "../../components/admin/Primitives";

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
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-[var(--ad-muted)]">
        <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Боргирӣ...
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-4">
      <SectionCard icon={ADMIN_ICONS.penalty} title="Танзимоти Пеналти">
        {err && (
          <div
            className="card mb-3 p-3 text-sm"
            style={{
              background: "var(--ad-danger-soft)",
              borderColor: "transparent",
              color: "var(--ad-danger)",
            }}
          >
            {err}
          </div>
        )}
        {ok && (
          <div className="mb-3">
            <OkNote>Сабт шуд</OkNote>
          </div>
        )}

        {data && (
          <>
            {/* Фаъол — Toggle якхела дар ҳамаи экранҳо (сабз = ON) */}
            <div className="card mb-3 flex items-center justify-between gap-3 p-3">
              <span className="text-sm font-semibold">Фаъол</span>
              <Toggle
                checked={!!data.enabled}
                label="Фаъол"
                onChange={(v) => setField("enabled", v)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Мин. шарт">
                <Input
                  className="w-full"
                  value={data.min_bet}
                  onChange={(e) => setField("min_bet", e.target.value)}
                />
              </Field>
              <Field label="Макс. шарт">
                <Input
                  className="w-full"
                  value={data.max_bet}
                  onChange={(e) => setField("max_bet", e.target.value)}
                />
              </Field>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="Коэфф. (shoot)">
                <Input
                  className="w-full"
                  value={data.modes?.shoot ?? "2.00"}
                  onChange={(e) =>
                    setData((d: any) => ({
                      ...d,
                      modes: { ...(d.modes || {}), shoot: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field label="Коэфф. (defend)">
                <Input
                  className="w-full"
                  value={data.modes?.defend ?? "2.00"}
                  onChange={(e) =>
                    setData((d: any) => ({
                      ...d,
                      modes: { ...(d.modes || {}), defend: e.target.value },
                    }))
                  }
                />
              </Field>
            </div>

            {/* Ҷадвали душворӣ → картҳои хурд бо сарлавҳаҳои сутунҳо */}
            <div className="mt-5">
              <p className="mb-1 text-sm font-semibold" style={{ color: "var(--ad-text)" }}>
                Ҷадвали душворӣ (tiers)
              </p>
              <p className="admin-simple-copy mb-3 text-xs" style={{ color: "var(--ad-muted)" }}>
                win_prob аз 0 то 1. coefficient холӣ гузоштан мумкин (null) → кэффициенти
                modes истифода мешавад.
              </p>

              {Array.isArray(data.tiers) &&
                data.tiers.map((t: any, i: number) => (
                  <div key={i} className="card mb-3 p-3">
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      <div className="ad-kv">
                        <span className="ad-kv__label">Min</span>
                        <Input
                          className="w-full tabular-nums"
                          placeholder="min_bet"
                          value={t.min_bet}
                          onChange={(e) => {
                            const tiers = [...data.tiers];
                            tiers[i] = { ...tiers[i], min_bet: e.target.value };
                            setField("tiers", tiers);
                          }}
                        />
                      </div>
                      <div className="ad-kv">
                        <span className="ad-kv__label">Max</span>
                        <Input
                          className="w-full tabular-nums"
                          placeholder="max_bet"
                          value={t.max_bet}
                          onChange={(e) => {
                            const tiers = [...data.tiers];
                            tiers[i] = { ...tiers[i], max_bet: e.target.value };
                            setField("tiers", tiers);
                          }}
                        />
                      </div>
                      <div className="ad-kv">
                        <span className="ad-kv__label">Win prob</span>
                        <Input
                          className="w-full tabular-nums"
                          placeholder="win_prob (0..1)"
                          value={String(t.win_prob)}
                          onChange={(e) => {
                            const tiers = [...data.tiers];
                            tiers[i] = {
                              ...tiers[i],
                              win_prob: Number(e.target.value) || 0,
                            };
                            setField("tiers", tiers);
                          }}
                        />
                      </div>
                      <div className="ad-kv">
                        <span className="ad-kv__label">Коэффициент</span>
                        <Input
                          className="w-full tabular-nums"
                          placeholder="coef or empty"
                          value={t.coefficient ?? ""}
                          onChange={(e) => {
                            const tiers = [...data.tiers];
                            tiers[i] = {
                              ...tiers[i],
                              coefficient: e.target.value === "" ? null : e.target.value,
                            };
                            setField("tiers", tiers);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
            </div>

            {/* ✅ Тугмаи тасдиқ sticky дар поёни формаи танзимот */}
            <div className="ad-sticky-save">
              <Button
                type="button"
                variant="primary"
                icon={Save}
                loading={saving}
                disabled={saving}
                onClick={save}
              >
                Сабт кардан
              </Button>
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
}
