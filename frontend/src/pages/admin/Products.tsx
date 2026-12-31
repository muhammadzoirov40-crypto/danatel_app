import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import "./productVisibilityToggle";
import { Check, ChevronDown, CircleCheck, DollarSign, Gamepad2, Loader2, Pencil, Percent, Plus, RotateCcw, Search, X } from "lucide-react";
import { api } from "../../api/client";
import type { Game, Product, ProductBuyers } from "../../types";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import { Collapse } from "../../components/Collapse";
import GameIcon from "../../components/admin/GameIcon";
import { productArt } from "../../utils/productArt";
import { formatSm as formatSmWithUnit } from "../../utils/money";
import { MoreMenu } from "../../components/admin/Primitives";
import type { LiveEvent } from "../../hooks/useAdminLive";
import "../../styles/packlist.css";
import "../../styles/admin-products.css";

const formatSm = (value: number | string | null | undefined) => formatSmWithUnit(value).replace(/\s+sm$/, "");

type GroupKey = "likes" | "diamonds" | "currency" | "vouchers" | "passes" | "packs";
type FilterKey = "all" | "active" | "inactive" | "no-icon" | "recent";
type SortKey = "client" | "price" | "name" | "updated";
const GROUPS: { key: GroupKey; label: string }[] = [
  { key: "likes", label: "Лайкҳо" }, { key: "diamonds", label: "Алмосҳо" }, { key: "currency", label: "Асъори бозӣ" },
  { key: "vouchers", label: "Ваучерҳо" }, { key: "passes", label: "Пропускҳо" }, { key: "packs", label: "Маҷмӯаҳо" },
];
const PREF_KEY = "danatel-admin-prices-ui-v1";
const CHANGED_KEY = `${PREF_KEY}:changed`;

function groupOf(p: Product): GroupKey {
  const n = `${p.name} ${p.provider ?? ""} ${p.ls_kind ?? ""}`.toLowerCase();
  if (p.provider === "leakstudio" || p.ls_kind === "likes" || n.includes("like") || n.includes("лайк")) return "likes";
  if (n.includes("diamond") || n.includes("алмос") || n.includes("алмаз")) return "diamonds";
  if (n.includes("cash") || n.includes("м-каш") || n.includes("мкаш") || p.amount > 0) return "currency";
  if (n.includes("voucher") || n.includes("ваучер")) return "vouchers";
  if (n.includes("pass") || n.includes("пропуск") || n.includes("level")) return "passes";
  return "packs";
}
function clientSort(a: Product, b: Product): number {
  const numberOf = (p: Product) => Number(p.amount) || Number.parseInt(p.name.match(/\d[\d\s,.]*/)?.[0]?.replace(/\D/g, "") || "0", 10);
  return numberOf(a) - numberOf(b) || a.price_tjs - b.price_tjs || a.id - b.id;
}
function readPrefs(): { game: string; group: GroupKey | "all"; filter: FilterKey; sort: SortKey } {
  try { const x = JSON.parse(sessionStorage.getItem(PREF_KEY) || "{}"); return { game: String(x.game || ""), group: (x.group || "all") as GroupKey | "all", filter: (x.filter || "all") as FilterKey, sort: (x.sort || "client") as SortKey }; }
  catch { return { game: "", group: "all", filter: "all", sort: "client" }; }
}
function markChanged(id: number) { try { const x = JSON.parse(localStorage.getItem(CHANGED_KEY) || "{}"); x[String(id)] = Date.now(); localStorage.setItem(CHANGED_KEY, JSON.stringify(x)); } catch { /* storage unavailable */ } }
function wasChanged(id: number): boolean { try { return Date.now() - Number(JSON.parse(localStorage.getItem(CHANGED_KEY) || "{}")[String(id)] || 0) < 30 * 24 * 60 * 60 * 1000; } catch { return false; } }

export default function Products({ live, refreshKey }: { live?: LiveEvent | null; refreshKey?: number } = {}) {
  const { t } = useApp(); const prefs = useMemo(readPrefs, []);
  const [games, setGames] = useState<Game[]>([]); const [active, setActive] = useState(prefs.game); const [detail, setDetail] = useState<Game | null>(null);
  const [loading, setLoading] = useState(true); const [detailLoading, setDetailLoading] = useState(false); const [err, setErr] = useState(""); const [msg, setMsg] = useState("");
  const [query, setQuery] = useState(""); const [group, setGroup] = useState<GroupKey | "all">(prefs.group); const [filter, setFilter] = useState<FilterKey>(prefs.filter); const [sort, setSort] = useState<SortKey>(prefs.sort); const [editor, setEditor] = useState<Product | null>(null);
  const [buyersId, setBuyersId] = useState<number | null>(null); const [buyers, setBuyers] = useState<ProductBuyers | null>(null); const [buyersLoading, setBuyersLoading] = useState(false); const [buyersPage, setBuyersPage] = useState(0);
  const flash = useCallback((text: string) => { setMsg(text); window.setTimeout(() => setMsg(""), 3000); }, []);
  const loadGames = useCallback(async () => { setLoading(true); setErr(""); try { const list = await api.adminGames(); setGames(list); if (!active && list[0]) setActive(list[0].slug); } catch (e) { setErr((e as Error).message || t("error")); } finally { setLoading(false); } }, [active, t]);
  const loadDetail = useCallback(async () => { if (!active) { setDetail(null); return; } setDetailLoading(true); setErr(""); try { setDetail(await api.adminGameFull(active)); } catch (e) { setErr((e as Error).message || t("error")); } finally { setDetailLoading(false); } }, [active, t]);
  useEffect(() => { void loadGames(); }, [loadGames]); useEffect(() => { void loadDetail(); }, [loadDetail]); useEffect(() => { if (refreshKey) void loadDetail(); }, [refreshKey, loadDetail]); useEffect(() => { if (live?.msg.type === "purchase_new") void loadDetail(); }, [live, loadDetail]);
  useEffect(() => { const onSync = () => { void loadGames(); void loadDetail(); }; window.addEventListener("toplane-sync-complete", onSync); return () => window.removeEventListener("toplane-sync-complete", onSync); }, [loadGames, loadDetail]);
  useEffect(() => { sessionStorage.setItem(PREF_KEY, JSON.stringify({ game: active, group, filter, sort })); }, [active, group, filter, sort]);
  const loadBuyers = useCallback(async (id: number, page = 0, append = false) => { setBuyersLoading(true); try { const data = await api.adminProductBuyers(id, 20, page * 20); setBuyers((old) => append && old ? { ...data, buyers: [...old.buyers, ...data.buyers] } : data); setBuyersPage(page); } catch { setBuyers(null); } finally { setBuyersLoading(false); } }, []);
  const toggleBuyers = (id: number) => { if (buyersId === id) { setBuyersId(null); return; } setBuyersId(id); setBuyers(null); void loadBuyers(id); };
  const selectedGame = games.find((g) => g.slug === active) || detail; const allProducts = detail?.products || [];
  const visible = useMemo(() => { const q = query.trim().toLowerCase(); const list = allProducts.filter((p) => { if (group !== "all" && groupOf(p) !== group) return false; if (filter === "active" && p.is_active === false) return false; if (filter === "inactive" && p.is_active !== false) return false; if (filter === "no-icon" && detail && productArt(detail, p)) return false; if (filter === "recent" && !wasChanged(p.id)) return false; return !q || `${p.name} ${p.sku || ""} ${selectedGame?.name || ""}`.toLowerCase().includes(q); }); return [...list].sort((a, b) => sort === "price" ? a.price_tjs - b.price_tjs : sort === "name" ? a.name.localeCompare(b.name, "tg") : sort === "updated" ? Number(wasChanged(b.id)) - Number(wasChanged(a.id)) : clientSort(a, b)); }, [allProducts, detail, filter, group, query, selectedGame?.name, sort]);
  const counts = useMemo(() => Object.fromEntries(GROUPS.map((g) => [g.key, allProducts.filter((p) => groupOf(p) === g.key).length])) as Record<GroupKey, number>, [allProducts]);
  const saveProduct = async (id: number, patch: Record<string, unknown>) => { await api.updateProduct(id, patch); markChanged(id); await loadDetail(); flash("Тағйирот сабт шуд"); };
  const removeProduct = async (p: Product) => { if (!window.confirm(`Ҳазфи «${p.name}»?`)) return; try { await api.deleteProduct(p.id); await loadDetail(); flash("Маҳсулот ҳазф шуд"); } catch (e) { setErr((e as Error).message || t("error")); } };
  if (loading) return <div className="admin-products-ui"><div className="admin-product-skeleton" /><div className="admin-product-skeleton" /></div>;
  return <div className="admin-products-ui">
    {err && <div className="admin-product-error" role="alert">{err}<button className="btn-ghost ml-2" onClick={() => { void loadGames(); void loadDetail(); }}><RotateCcw size={15} /> {t("retry")}</button></div>}
    {msg && <div className="card p-3 text-emerald-700 bg-emerald-50 inline-flex items-center gap-2"><Ic icon={CircleCheck} />{msg}</div>}
    <BulkTools onDone={async (text) => { flash(text); await loadDetail(); }} setError={setErr} />
    <section className="admin-products-toolbar"><div className="admin-products-search"><Search size={18} aria-hidden="true" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ҷустуҷӯи маҳсулот, SKU ё бозӣ..." aria-label="Ҷустуҷӯи маҳсулот" />{query && <button type="button" onClick={() => setQuery("")} aria-label="Тоза кардан"><X size={17} /></button>}</div><div className="admin-products-filter-row">{([['all','Ҳама'],['active','Фаъол'],['inactive','Хомӯш'],['no-icon','Бе нишона'],['recent','Ба наздикӣ тағйирёфта']] as [FilterKey,string][]).map(([k, label]) => <button key={k} type="button" className="admin-products-filter" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>)}<select className="admin-products-sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Тартиб"><option value="client">Тартиби сайт</option><option value="price">Аз рӯйи нарх</option><option value="name">Аз рӯйи ном</option><option value="updated">Аз рӯйи тағйирот</option></select></div></section>
    <section className="admin-products-games" aria-label="Интихоби бозӣ"><div className="admin-products-game-strip"><button type="button" className="admin-products-game" aria-pressed={!active} onClick={() => { setActive(""); setDetail(null); }}><span className="admin-products-game-icon"><Gamepad2 size={28} /></span><span className="admin-products-game-copy"><span className="admin-products-game-name">Ҳамаи бозиҳо</span><span className="admin-products-game-count">{games.reduce((n, g) => n + (g.products_count || 0), 0)} маҳсулот</span></span></button>{games.map((g) => <button type="button" key={g.id} className="admin-products-game" aria-pressed={active === g.slug} onClick={() => { setActive(g.slug); setGroup("all"); }}><GameIcon game={g} size={40} className="admin-products-game-icon" /><span className="admin-products-game-copy"><span className="admin-products-game-name">{g.name}{g.catalog_sources?.length ? ` | ${g.catalog_sources.join(", ")}` : ""}</span><span className="admin-products-game-count">{g.products_count ?? "—"} маҳсулот</span></span></button>)}</div></section>
    {!active || !selectedGame ? <div className="admin-product-empty">Барои дидани маҳсулот як бозиро интихоб кунед.</div> : <section className="admin-products-panel"><div className="admin-products-heading"><div><h2>{selectedGame.name}</h2><p className="admin-simple-copy">{allProducts.length} маҳсулот · ҳамон тартиб ва нишонаҳои сайти муштарӣ</p></div></div><div className="px-4 pt-3"><div className="admin-products-tabs" role="tablist"><button type="button" className="admin-products-tab" aria-selected={group === "all"} onClick={() => setGroup("all")}>Ҳама ({allProducts.length})</button>{GROUPS.filter((g) => counts[g.key] > 0).map((g) => <button type="button" className="admin-products-tab" key={g.key} aria-selected={group === g.key} onClick={() => setGroup(g.key)}>{g.label} ({counts[g.key]})</button>)}</div></div>{detailLoading ? <div className="admin-products-grid">{[1,2,3].map((n) => <div className="admin-product-skeleton" key={n} />)}</div> : visible.length === 0 ? <div className="admin-product-empty">Натиҷа ёфт нашуд. Ҷустуҷӯ ё филтрро тағйир диҳед.</div> : <div className="admin-products-grid">{visible.map((p) => <AdminProductCard key={p.id} game={selectedGame} product={p} changed={wasChanged(p.id)} expanded={buyersId === p.id} onEdit={() => setEditor(p)} onDelete={() => void removeProduct(p)} onBuyers={() => toggleBuyers(p.id)} buyers={buyersId === p.id ? buyers : null} buyersLoading={buyersLoading} onMore={() => void loadBuyers(p.id, buyersPage + 1, true)} />)}</div>}<AddProduct game={selectedGame} onAdded={loadDetail} flash={flash} /></section>}
    {editor && <PriceEditor game={selectedGame} product={editor} onClose={() => setEditor(null)} onSaved={async (patch) => { await saveProduct(editor.id, patch); setEditor(null); }} />}
  </div>;
}

function BulkTools({ onDone, setError }: { onDone: (text: string) => Promise<void>; setError: (text: string) => void }) {
  const { t } = useApp();
  const [pct, setPct] = useState("");
  const [mode, setMode] = useState<"current" | "cost">("current");
  const [rate, setRate] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<{ updated: number }>, text: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fn();
      await onDone(text.replace("{n}", String(r.updated)));
    } catch (e) {
      setError((e as Error).message || t("error"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="admin-products-toolbar admin-simple-bulk">
      <summary className="cursor-pointer font-semibold text-sm">Тағйири гурӯҳии нархҳо</summary>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Ic icon={Percent} className="text-brand-600" />
        <select className="admin-products-sort !ml-0" value={mode} onChange={(e) => setMode(e.target.value as "current" | "cost")}>
          <option value="current">Аз нархи фурӯш</option>
          <option value="cost">Аз нархи харид</option>
        </select>
        <input className="input !w-24 !py-2" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} placeholder="%" aria-label="Фоиз" />
        <button className="btn-primary" disabled={!pct || busy} onClick={() => void run(() => api.adjustPrices(Number(pct.replace(",", ".")), mode), "{n} маҳсулот нав шуд")}><Percent size={15} /> Иҷро</button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <DollarSign size={17} className="text-emerald-600" />
        <input className="input !w-28 !py-2" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Қурб" aria-label="Қурби FireLoot" />
        <button className="btn-primary bg-emerald-600" disabled={!rate || busy} onClick={() => void run(() => api.fillCosts(Number(rate.replace(",", "."))), "{n} маҳсулот: нархи харид нав шуд")}>Пур аз FireLoot $</button>
      </div>
    </details>
  );
}

function AdminProductCard({ game, product: p, changed, expanded, onEdit, onDelete, onBuyers, buyers, buyersLoading, onMore }: { game: Game; product: Product; changed: boolean; expanded: boolean; onEdit: () => void; onDelete: () => void; onBuyers: () => void; buyers: ProductBuyers | null; buyersLoading: boolean; onMore: () => void }) { const { t } = useApp(); const art = productArt(game, p); const active = p.is_active !== false; return <article className="admin-product-card" data-product-id={p.id}><button type="button" className="w-full text-left" onClick={onBuyers} aria-expanded={expanded}><div className="admin-product-client-card"><span className="admin-product-client-icon">{art ? <img src={art} alt={p.name} /> : <span className="text-slate-400"><Gamepad2 size={25} /></span>}</span><span className="min-w-0"><span className="admin-product-client-name">{p.name}</span><span className="admin-product-client-sub">SKU: {p.sku || "—"}</span></span><span className="admin-product-client-price">{formatSm(p.price_tjs)}<small> сомонӣ</small></span></div></button><div className="admin-product-meta"><span className={`admin-product-badge ${active ? "active" : "off"}`}>{active ? "Фаъол" : "Хомӯш"}</span>{!art && <span className="admin-product-badge warn">Бе нишона</span>}{changed && <span className="admin-product-badge warn">Нарх тағйир ёфт</span>}{p.buyers_count != null && <span className="admin-product-badge">{p.buyers_count} харид</span>}</div><div className="admin-product-actions"><button type="button" className="btn-primary flex-1" onClick={onEdit}><Pencil size={15} /> {t("edit")}</button><MoreMenu label={`Амалҳои ${p.name}`} items={[{ label: t("delete"), danger: true, onSelect: onDelete }]} /><ChevronDown size={18} className={`self-center transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" /></div><Collapse open={expanded} id={`buyers-${p.id}`}><div className="admin-product-buyers">{buyersLoading && !buyers ? <Loader2 size={16} className="animate-spin" /> : !buyers || !buyers.buyers.length ? <div className="text-xs text-slate-500">Харид вуҷуд надорад.</div> : <>{buyers.buyers.map((b) => <div className="admin-product-buyers-row" key={`${b.user_id}-${b.created_at}`}><span>{b.name}<br /><small>{b.phone_masked}</small></span><b>{formatSm(b.price_tjs)}</b></div>)}{buyers.buyers.length < buyers.buyers_total && <button type="button" className="btn-ghost w-full" onClick={onMore}>Бештар</button>}</>}</div></Collapse></article>; }

function PriceEditor({ game, product: p, onClose, onSaved }: { game: Game | null; product: Product; onClose: () => void; onSaved: (patch: Record<string, unknown>) => Promise<void> }) { const [value, setValue] = useState(String(p.price_tjs)); const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const next = Number(value.replace(",", ".")); const delta = p.price_tjs ? Math.abs(next - p.price_tjs) / p.price_tjs : 0; const large = delta > .3; const valid = Number.isFinite(next) && next > 0 && /^\d+(?:[.,]\d{1,2})?$/.test(value.trim()); const save = async () => { if (!valid) { setError("Нарх бояд рақами мусбат бо ҳадди 2 рақам пас аз вергул бошад."); return; } if (large && !confirm) { setError("Тағйирот аз 30% зиёд аст; тасдиқро фаъол кунед."); return; } setBusy(true); setError(""); try { await onSaved({ price_tjs: Math.round(next * 100) / 100 }); } catch (e) { setError((e as Error).message || "Хатои сабт"); } finally { setBusy(false); } }; const art = game ? productArt(game, p) : null; return <div className="admin-product-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="admin-product-modal" role="dialog" aria-modal="true" aria-labelledby="price-editor-title"><div className="flex items-center justify-between"><h3 id="price-editor-title">Тағйири нарх</h3><button type="button" className="btn-ghost" onClick={onClose} aria-label="Пӯшидан"><X size={18} /></button></div><p className="text-sm text-slate-600 mt-2">{p.name} · SKU: {p.sku || "—"}</p><div className="admin-product-field"><label htmlFor="new-product-price">Нархи нав (сомонӣ)</label><input id="new-product-price" value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" autoFocus /></div>{large && <label className="mt-3 flex items-start gap-2 text-sm text-amber-800"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> Ман тағйири зиёда аз 30%-ро тасдиқ мекунам.</label>}<div className="admin-product-preview"><div className="text-xs text-slate-500 mb-2">Пешнамоиш барои муштарӣ</div><div className="admin-product-client-card"><span className="admin-product-client-icon">{art ? <img src={art} alt="" /> : <Gamepad2 size={25} />}</span><span className="admin-product-client-name">{p.name}</span><span className="admin-product-client-price">{valid ? formatSm(next) : "—"}<small> сомонӣ</small></span></div></div>{error && <div className="text-sm text-rose-700 mt-3" role="alert">{error}</div>}<div className="admin-product-modal-actions"><button type="button" className="btn-ghost" onClick={onClose}>Бекор кардан</button><button type="button" className="btn-primary" disabled={busy} onClick={() => void save()}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Сабт кардан</button></div></div></div>; }

function AddProduct({ game, onAdded, flash }: { game: Game; onAdded: () => Promise<void>; flash: (text: string) => void }) { const { t } = useApp(); const [name, setName] = useState(""); const [price, setPrice] = useState(""); const [amount, setAmount] = useState(""); const [provider, setProvider] = useState(""); const [lsKind, setLsKind] = useState("likes"); const [sku, setSku] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const submit = async (e: FormEvent) => { e.preventDefault(); if (!name.trim() || !price || Number(price) <= 0) { setError(t("requiredField")); return; } setBusy(true); setError(""); try { await api.createProduct({ game_id: game.id, name_tj: name.trim(), price_tjs: Number(price), amount: Number(amount || 0), is_active: true, provider, ls_kind: provider ? lsKind : "", sku: provider ? sku.trim() : "" }); setName(""); setPrice(""); setAmount(""); setSku(""); await onAdded(); flash("Маҳсулот илова шуд"); } catch (e2) { setError((e2 as Error).message || t("error")); } finally { setBusy(false); } }; return <form className="admin-product-add border-t border-slate-100" onSubmit={(e) => void submit(e)}><div className="font-semibold text-sm mb-3 inline-flex items-center gap-2"><Ic icon={Plus} className="text-brand-600" />{t("add")}</div>{error && <div className="text-sm text-rose-700 mb-2">{error}</div>}<div className="admin-product-add-grid"><div><label>Номи маҳсулот</label><input value={name} onChange={(e) => setName(e.target.value)} /></div><div><label>Нарх (сомонӣ)</label><input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" /></div><div><label>Миқдор / ID</label><input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" /></div><div><label>Провайдер</label><select value={provider} onChange={(e) => setProvider(e.target.value)}><option value="">Дастӣ</option><option value="leakstudio">Leak Studio BD</option></select></div><div><label>Навъи Leak Studio</label><select value={lsKind} disabled={!provider} onChange={(e) => setLsKind(e.target.value)}><option value="likes">Лайкҳо</option><option value="auto_likes">Лайкҳои худкор</option></select></div><div><label>SKU</label><input value={sku} disabled={!provider} onChange={(e) => setSku(e.target.value)} /></div></div><button className="btn-primary mt-3" disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} {t("add")}</button></form>; }
