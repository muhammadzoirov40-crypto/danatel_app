import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Database, Eye, Loader2, ShieldAlert, X } from "lucide-react";
import { api, ApiError } from "../../api/client";
import type { Game, SupplierSource, SupplierSources } from "../../types";
import { ADMIN_ICONS } from "../../components/admin/icons";
import { Ic } from "../../components/Icons";
import "../../styles/admin-suppliers.css";

type SupplierId = "fireloot" | "alu" | "leakstudio" | "toplane";

const NAMES: Record<SupplierId, string> = {
  fireloot: "FireLoot",
  alu: "ALU",
  leakstudio: "Leak Studio",
  toplane: "Toplane B2B",
};
const ORDER: SupplierId[] = ["fireloot", "alu", "leakstudio", "toplane"];

const normalise = (value: string | undefined | null): SupplierId => {
  const raw = (value || "").trim().toLowerCase();
  if (!raw || raw === "fireloot" || raw === "fire-loot") return "fireloot";
  if (raw === "alu" || raw === "aluu") return "alu";
  return raw as SupplierId;
};

type PreviewRow = { key: string; title: string; sku?: string; price?: string | number | null; state: string };

function fallbackSources(game: Game): SupplierSource[] {
  const counts = new Map<SupplierId, number>();
  for (const product of game.products || []) {
    const id = normalise(product.provider);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]))
    .map(([provider, product_count], index) => ({ provider, name: NAMES[provider] || provider, priority: index + 1, enabled: true, product_count, configured: false }));
}

export default function SupplierSourcePanel({ game }: { game: Game }) {
  const [sources, setSources] = useState<SupplierSources | null>(null);
  const [sourcesError, setSourcesError] = useState("");
  const [changeProvider, setChangeProvider] = useState<SupplierId | "">("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [previewProvider, setPreviewProvider] = useState<SupplierId | "">("");

  useEffect(() => {
    let alive = true;
    setSourcesError("");
    void api.supplierSources(game.slug)
      .then((result) => { if (alive) setSources(result); })
      .catch((exception) => { if (alive) setSourcesError(exception instanceof ApiError ? exception.message : "Манбаъҳоро хондан нашуд"); });
    return () => { alive = false; };
  }, [game.slug]);

  const sourceRows = useMemo<SupplierSource[]>(() => {
    if (sources?.sources?.length) return sources.sources;
    const fallback = fallbackSources(game);
    if (fallback.length) return fallback;
    return ORDER.map((provider, index) => ({ provider, name: NAMES[provider], priority: index + 1, enabled: false, product_count: 0, configured: false }));
  }, [game, sources]);
  const inferredPrimary = fallbackSources(game)[0]?.provider || "";
  const primary = (sources?.primary_provider || inferredPrimary) as SupplierId | "";

  const loadPreview = async (provider: SupplierId) => {
    setPreviewProvider(provider);
    setBusy(true);
    setError("");
    setRows([]);
    try {
      let next: PreviewRow[] = [];
      if (provider === "fireloot") {
        const result = await api.flCatalog();
        next = (result.items || []).filter((item) => item.game === game.slug).map((item) => ({ key: item.sku, title: item.name, sku: item.sku, price: item.tjs, state: "Каталог" }));
      } else if (provider === "toplane") {
        const result = await api.toplaneCatalog({ q: game.name, limit: 100 });
        next = (result.items || []).map((item) => ({ key: item.id, title: item.title, sku: item.id, price: item.fromPriceTjs, state: "Каталог" }));
      } else if (provider === "leakstudio") {
        const result = await api.lsPackages();
        next = Object.entries(result.packages || {}).flatMap(([kind, values]) => (values || []).map((item, index) => ({ key: `${kind}-${item.id ?? index}`, title: item.display_name || item.name || kind, sku: String(item.code || item.id || ""), price: item.price ?? item.price_per_like, state: kind })));
      } else {
        const settings = await api.aluSettings();
        const result = await api.aluPrices(game.slug, Number(settings.cost_rate));
        next = (result.rows || []).map((item) => ({ key: item.sku, title: item.name, sku: item.sku, price: item.alu_usd, state: item.stock || "Каталог" }));
      }
      setRows(next);
      setOpen(true);
    } catch (exception) {
      setError(exception instanceof ApiError ? exception.message : "Каталоги таъминкунанда бор нашуд");
      setOpen(true);
    } finally {
      setBusy(false);
    }
  };

  const savePrimary = async () => {
    if (!changeProvider || changeProvider === primary) return;
    const name = NAMES[changeProvider] || changeProvider;
    if (!window.confirm(`Манбаи асосии «${game.name}»-ро ба ${name} иваз мекунед? Нархҳо тағйир намеёбанд.`)) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.setSupplierPrimary(game.slug, changeProvider);
      setSources(result);
      setChangeProvider("");
    } catch (exception) {
      setError(exception instanceof ApiError ? exception.message : "Манбаи асосӣ иваз нашуд");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="admin-supplier-source" aria-label="Манбаи таъминкунандаи бозӣ">
      <div className="admin-supplier-source__head"><div><p className="admin-supplier-source__eyebrow"><Database size={15} /> Манбаи маҳсулот</p><h3>{primary ? `Манбаъ: ${NAMES[primary] || primary}` : "Манбаъ муайян нашудааст"}</h3><p>Робита аз <code>Product.provider</code> ва афзалияти админ хонда мешавад; нархҳои мавҷуда худкор иваз намешаванд.</p></div><ShieldAlert size={20} aria-hidden="true" /></div>
      {sourcesError && <div className="admin-supplier-source__error" role="status">{sourcesError}</div>}
      <div className="admin-supplier-source__chips">{sourceRows.length ? sourceRows.map((source) => { const id = normalise(source.provider); const isPrimary = id === primary; return <span key={source.provider} className={`admin-supplier-source__chip ${isPrimary ? "is-primary" : ""}`}><Ic icon={ADMIN_ICONS[id]} size="xs" /> {NAMES[id] || source.name || id} <b>{isPrimary ? "асосӣ" : "захиравӣ"}</b> · {source.product_count} маҳсулот{isPrimary && source.product_count === 0 ? " · бе маҳсулот" : ""}</span>; }) : <span className="admin-supplier-source__muted">Барои ин бозӣ маҳсулоти пайвастшуда нест.</span>}</div>
      <div className="admin-supplier-source__actions">
        {sourceRows.map((source) => { const id = normalise(source.provider); return <button key={source.provider} type="button" className="btn-ghost" disabled={busy} onClick={() => void loadPreview(id)}>{busy && previewProvider === id ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />} Пур кардан аз API: {NAMES[id] || source.name}</button>; })}
        <div className="admin-supplier-source__switch"><label htmlFor={`supplier-primary-${game.id}`}>Манбаи асосӣ</label><select id={`supplier-primary-${game.id}`} value={changeProvider || primary} onChange={(event) => setChangeProvider(event.target.value as SupplierId)} disabled={busy || !sourceRows.length}>{sourceRows.map((source) => <option key={source.provider} value={source.provider}>{NAMES[normalise(source.provider)] || source.name}</option>)}</select><button type="button" className="btn-ghost" disabled={busy || !changeProvider || changeProvider === primary} onClick={() => void savePrimary()}>Иваз кардани манбаъ</button></div>
      </div>
      {error && <div className="admin-supplier-source__error" role="alert">{error}<button type="button" onClick={() => setError("")} aria-label="Пӯшидан"><X size={15} /></button></div>}
      {open && <div className="admin-supplier-preview" role="dialog" aria-modal="true" aria-labelledby={`supplier-preview-title-${game.id}`}><div className="admin-supplier-preview__head"><div><h4 id={`supplier-preview-title-${game.id}`}>Пешнамоиши каталоги {previewProvider ? NAMES[previewProvider] : "API"}</h4><p>Ин қадам танҳо мехонад. Пеш аз воридкунӣ SKU, ном ва нархи мавҷударо санҷед.</p></div><button type="button" className="btn-ghost" onClick={() => setOpen(false)} aria-label="Пӯшидан"><X size={18} /></button></div>{rows.length ? <div className="admin-supplier-preview__rows">{rows.slice(0, 100).map((row) => <div className="admin-supplier-preview__row" key={row.key}><span><strong>{row.title}</strong><small>{row.sku || "SKU нест"}</small></span><span>{row.price == null ? "—" : String(row.price)}<small>{row.state}</small></span></div>)}</div> : <div className="admin-supplier-preview__empty"><CheckCircle2 size={22} /><span>Барои ин бозӣ дар каталоги API маҳсулот ёфт нашуд.</span></div>}<p className="admin-supplier-preview__notice"><ShieldAlert size={15} /> Пешнамоиш ба база чизе нанавишт. Воридкунии атомарӣ бояд аз синхронизатсияи тасдиқшудаи худи таъминкунанда истифода шавад.</p></div>}
    </section>
  );
}
