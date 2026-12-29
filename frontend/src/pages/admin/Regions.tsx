import { useEffect, useState } from "react";
import { Globe2, Loader2, Package } from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { Toggle } from "../../components/admin/Primitives";

interface Row {
  id?: number;
  name: string;
  enabled: boolean;
  custom?: boolean;
}

interface GameOption {
  slug: string;
  name: string;
}

/** 🎨 ТАНҲО UI: як Toggle-и ягона + сатри якхела; onToggle ҲАМОН. */
function ToggleRow({
  name,
  label,
  enabled,
  saving,
  onToggle,
}: {
  name: string;
  label: string;
  enabled: boolean;
  saving: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      className="ad-row"
      onClick={onToggle}
      role="button"
      tabIndex={0}
      aria-label={`${label}: ${enabled ? "фаъол" : "хомӯш"}`}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle();
        }
      }}
      style={{ cursor: "pointer" }}
    >
      <span className="ad-row__lead" aria-hidden="true">
        {saving ? <Loader2 size={18} className="animate-spin" /> : <Package size={18} strokeWidth={2} />}
      </span>
      <span className="ad-row__main">
        <span className="ad-row__title">{label || name}</span>
      </span>
      <span className="ad-row__trail">
        {/* 🎚️ ON = сабз, OFF = slate — як хел дар ҲАМА экранҳо (пеналти нест) */}
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <Toggle
            checked={enabled}
            onChange={onToggle}
            disabled={saving}
            label={`${label}: ${enabled ? "фаъол" : "хомӯш"}`}
          />
        </span>
      </span>
    </div>
  );
}

/** 🌍 + 📦 Минтақаҳо ва гурӯҳҳои маҳсулот — соҳиб 20—21.11.2026.
 *  Ба ҲАМАИ бозиҳое, ки dropdown доранд, татбиқ мешавад. */
export default function Regions() {
  const { t } = useApp();
  const [games, setGames] = useState<GameOption[]>([]);
  const [game, setGame] = useState("");
  const [regions, setRegions] = useState<Row[]>([]);
  const [groups, setGroups] = useState<Row[]>([]);
  const [products, setProducts] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    api
      .adminRegionGames()
      .then((d) => {
        if (!alive) return;
        setGames(d);
        if (d.length) setGame((prev) => prev || d[0].slug);
      })
      .catch(() => {
        if (alive) setError("Рӯйхати бозиҳо бор нашудааст");
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!game) return;
    let alive = true;
    setLoading(true);
    setError("");
    Promise.all([
      api.adminRegions(game),
      api.adminGroups(game),
      api.adminProductsVisibility(game),
    ])
      .then(([r, g, p]) => {
        if (!alive) return;
        setRegions(r.regions);
        setGroups(g.groups);
        setProducts(
          p.products.map((x) => ({ id: x.id, name: x.name, enabled: x.enabled })),
        );
      })
      .catch(() => {
        if (alive) setError("Боркунӣ ноком шуд");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [game]);

  const toggle = async (kind: "region" | "group" | "product", row: Row) => {
    if (saving || !game) return;
    const next = !row.enabled;
    const setter =
      kind === "region" ? setRegions : kind === "group" ? setGroups : setProducts;
    const patch = (v: Row[]) =>
      v.map((r) => (r.name === row.name ? { ...r, enabled: next } : r));
    setSaving(String(row.id ?? row.name));
    setError("");
    setter(patch);
    try {
      if (kind === "region") {
        await api.setAdminRegion({ game, region: row.name, enabled: next });
      } else if (kind === "group") {
        await api.setAdminGroup({ game, group: row.name, enabled: next });
      } else {
        if (row.id != null)
          await api.setAdminProductVisibility({
            game,
            product_id: row.id,
            enabled: next,
          });
      }
    } catch {
      setter((v: Row[]) =>
        v.map((r) => (r.name === row.name ? { ...r, enabled: !next } : r)),
      );
      setError("Наҷот дода нашуд — такрор кунед");
    } finally {
      setSaving("");
    }
  };

  const groupLabel: Record<string, string> = {
    likes: t("secLikes"),
    diamonds: t("secDiamonds"),
    currency: t("secCurrency"),
    vouchers: t("secVouchers"),
    passes: t("secPasses"),
    packs: t("secPacks"),
  };

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-1">
          <Globe2 className="w-5 h-5 text-brand-600" aria-hidden />
          <h2 className="text-lg font-extrabold text-slate-800">{t("regions")}</h2>
        </div>
        <p className="text-xs text-slate-500 mb-3">
          Ҳамаи бозиҳое, ки минтақа доранд. Хомӯшшудаҳо дар саҳифаи харидор
          намоён намешаванд.
        </p>
        <label className="label mb-2 block" htmlFor="regions-game">
          Бозӣ
        </label>
        <select
          id="regions-game"
          className="input mb-4 w-full sm:w-72"
          value={game}
          onChange={(e) => setGame(e.target.value)}
        >
          {games.map((g) => (
            <option key={g.slug} value={g.slug}>
              {g.name}
            </option>
          ))}
        </select>
        {loading && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Боркунӣ…
          </div>
        )}
        {!loading && regions.length === 0 && (
          <p className="text-sm text-slate-500">Минтақаҳо ёфт нашуданд.</p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {regions.map((r) => (
            <ToggleRow
              key={r.name}
              name={r.name}
              label={r.name}
              enabled={r.enabled}
              saving={saving === r.name}
              onToggle={() => void toggle("region", r)}
            />
          ))}
        </div>
      </section>

      <section className="card p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-1">
          <Package className="w-5 h-5 text-brand-600" aria-hidden />
          <h2 className="text-lg font-extrabold text-slate-800">Бахшҳои маҳсулот</h2>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Алмосҳо, пропускҳо, ваучерҳо ва ғайра. Хомӯшшуда бахш ва маҳсулоти он
          дар саҳифаи харидор нест мешавад.
        </p>
        {error && <p className="text-sm text-rose-600 mb-2">{error}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {groups.map((g) => (
            <ToggleRow
              key={g.name}
              name={g.name}
              label={groupLabel[g.name] || g.name}
              enabled={g.enabled}
              saving={saving === g.name}
              onToggle={() => void toggle("group", g)}
            />
          ))}
        </div>
      </section>

      <section className="card p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-1">
          <Package className="w-5 h-5 text-brand-600" aria-hidden />
          <h2 className="text-lg font-extrabold text-slate-800">{t("products")}</h2>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Ҳар баста алоҳида. Хомӯшшуда дар рӯйхати харидор нест мешавад.
        </p>
        {!loading && products.length === 0 && (
          <p className="text-sm text-slate-500">Маҳсулот ёфт нашудааст.</p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-96 overflow-y-auto pr-1">
          {products.map((p) => (
            <ToggleRow
              key={p.id ?? p.name}
              name={p.name}
              label={`${p.name} (#${p.id})`}
              enabled={p.enabled}
              saving={saving === String(p.id)}
              onToggle={() => void toggle("product", p)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
