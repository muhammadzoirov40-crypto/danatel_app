import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  Gamepad2,
  Globe2,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../../api/client";
import type { Game, Product } from "../../types";
import { AdminLanguage, useApp } from "../../context/AppContext";
import { Toggle } from "../../components/admin/Primitives";
import GameIcon from "../../components/admin/GameIcon";
import { productArt } from "../../utils/productArt";
import { formatSmNumber as formatMoney } from "../../utils/money";
import "../../styles/admin-products.css";
import "../../styles/admin-game-detail.css";
import SupplierSourcePanel from "./SupplierSourcePanel";

type GroupKey = "likes" | "diamonds" | "currency" | "vouchers" | "passes" | "packs";
type FilterKey = "all" | "active" | "inactive" | "no-icon" | "changed";
type RegionRow = { name: string; enabled: boolean; custom?: boolean };
type PricingProduct = {
  id: number;
  manual_override?: boolean;
  manual_price_tjs?: number | null;
  effective_markup_percent?: number | null;
  markup_source?: string;
  profit_tjs?: number | null;
  below_cost?: boolean;
};
type PricingRule = {
  id?: number;
  game_id?: number | null;
  provider?: string | null;
  product_id?: number | null;
  purchase_currency?: string;
  exchange_rate?: number | null;
  exchange_rate_source?: string;
  markup_percent?: number;
  markup_fixed_tjs?: number;
  rounding_step?: string;
  rounding_mode?: string;
  min_price_tjs?: number | null;
  min_margin_percent?: number | null;
  manual_price_tjs?: number | null;
  manual_override?: boolean;
  auto_mode?: "off" | "notify" | "auto";
  schedule_minutes?: number;
  change_threshold_percent?: number;
  daily_apply_limit?: number;
};

const GROUPS: { key: GroupKey; label: string }[] = [
  { key: "likes", label: "Лайкҳо" },
  { key: "diamonds", label: "Алмосҳо" },
  { key: "currency", label: "Асъори бозӣ" },
  { key: "vouchers", label: "Ваучерҳо" },
  { key: "passes", label: "Пропускҳо" },
  { key: "packs", label: "Маҷмӯаҳо" },
];

function groupOf(product: Product): GroupKey {
  const name = `${product.name} ${product.provider ?? ""} ${product.ls_kind ?? ""}`.toLowerCase();
  if (product.provider === "leakstudio" && (product.ls_kind === "likes" || product.ls_kind === "auto_likes")) return "likes";
  if (name.includes("лайк") || /\blikes?\b/i.test(name)) return "likes";
  if (name.includes("diamond") || name.includes("алмос") || name.includes("алмаз")) return "diamonds";
  if (name.includes("cash") || name.includes("м-кеш") || name.includes("мкеш") || Number(product.amount) > 0) return "currency";
  if (name.includes("voucher") || name.includes("ваучер")) return "vouchers";
  if (name.includes("pass") || name.includes("пропуск") || name.includes("level")) return "passes";
  return "packs";
}

function money(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return formatMoney(Number(value));
}

function readChanged(slug: string): Set<number> {
  try {
    const raw = JSON.parse(sessionStorage.getItem(`admin-game-changed:${slug}`) || "[]");
    return new Set(Array.isArray(raw) ? raw.map(Number).filter(Number.isFinite) : []);
  } catch {
    return new Set();
  }
}

function writeChanged(slug: string, ids: Set<number>): void {
  try {
    sessionStorage.setItem(`admin-game-changed:${slug}`, JSON.stringify([...ids]));
  } catch {
    /* storage unavailable */
  }
}

function bannerBackground(slug: string): string {
  if (slug === "free-fire") return "linear-gradient(115deg,#b91c1c 0%,#ea580c 42%,#f59e0b 100%)";
  if (slug.includes("arena-breakout")) return "linear-gradient(115deg,#0f172a 0%,#334155 52%,#64748b 100%)";
  if (slug.includes("pubg")) return "linear-gradient(115deg,#2a1a05 0%,#78350f 48%,#d97706 100%)";
  return "linear-gradient(115deg,#1e3a8a 0%,#2563eb 52%,#6366f1 100%)";
}

export default function AdminGameDetail() {
  return (
    <AdminLanguage>
      <GameAdminContent />
    </AdminLanguage>
  );
}

function GameAdminContent() {
  const { slug = "" } = useParams();
  const { isAdmin } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [game, setGame] = useState<Game | null>(null);
  const [regions, setRegions] = useState<RegionRow[]>([]);
  const [rule, setRule] = useState<PricingRule | null>(null);
  const [pricingProducts, setPricingProducts] = useState<PricingProduct[]>([]);
  const [changed, setChanged] = useState<Set<number>>(() => readChanged(slug));
  const [region, setRegion] = useState(() => params.get("region") || "");
  const [tab, setTab] = useState(() => params.get("tab") || "all");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const [editor, setEditor] = useState<Product | null>(null);
  const [showRegions, setShowRegions] = useState(false);
  const [newRegion, setNewRegion] = useState("");
  const [renameFrom, setRenameFrom] = useState("");
  const [renameTo, setRenameTo] = useState("");
  const [ruleDraft, setRuleDraft] = useState<PricingRule>({});

  const flash = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }, []);

  const load = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError("");
    try {
      const [full, regionData] = await Promise.all([api.adminGameFull(slug), api.adminRegions(slug)]);
      const [rulesResult, productsResult] = await Promise.all([
        api.pricingRules().catch(() => ({ items: [] })),
        api.markupProducts(full.id).catch(() => ({ items: [] })),
      ]);
      const rows = Array.isArray(regionData.regions) ? regionData.regions : [];
      const productRegions = (full.products || []).map((p) => p.region || "").filter(Boolean);
      const mergedRegions: RegionRow[] = [...rows];
      for (const item of productRegions) {
        if (!mergedRegions.some((row) => row.name === item)) mergedRegions.push({ name: item, enabled: true });
      }
      setGame(full);
      setRegions(mergedRegions);
      setPricingProducts(Array.isArray(productsResult.items) ? productsResult.items : []);
      const items = Array.isArray(rulesResult.items) ? rulesResult.items : [];
      const gameRule = items.find((item: PricingRule) => Number(item.game_id) === Number(full.id) && !item.product_id) || null;
      setRule(gameRule);
      setRuleDraft(gameRule || { game_id: full.id, markup_percent: 0, markup_fixed_tjs: 0, rounding_step: "0.01", rounding_mode: "nearest", auto_mode: "off", schedule_minutes: 60, change_threshold_percent: 20, daily_apply_limit: 1 });
      setRegion((current) => {
        const enabled = mergedRegions.filter((row) => row.enabled).map((row) => row.name);
        return current && enabled.includes(current) ? current : (enabled[0] || "");
      });
    } catch (exception) {
      setError((exception as Error).message || "Маълумоти бозӣ бор нашуд");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    if (!isAdmin) {
      nav(`/login?next=/admin/games/${encodeURIComponent(slug)}`, { replace: true });
      return;
    }
    void load();
  }, [isAdmin, load, nav, slug]);

  useEffect(() => {
    const next = new URLSearchParams(params);
    if (region) next.set("region", region); else next.delete("region");
    if (tab && tab !== "all") next.set("tab", tab); else next.delete("tab");
    setParams(next, { replace: true });
  }, [region, tab]);

  const mergedProducts = useMemo(() => {
    if (!game) return [];
    const meta = new Map(pricingProducts.map((row) => [Number(row.id), row]));
    return (game.products || []).map((product) => ({ ...product, pricing: meta.get(product.id) }));
  }, [game, pricingProducts]);

  const regionProducts = useMemo(
    () => mergedProducts.filter((product) => !region || !product.region || product.region === region),
    [mergedProducts, region],
  );

  const counts = useMemo(() => {
    const result: Record<GroupKey, number> = { likes: 0, diamonds: 0, currency: 0, vouchers: 0, passes: 0, packs: 0 };
    for (const product of regionProducts) result[groupOf(product)] += 1;
    return result;
  }, [regionProducts]);

  const visibleProducts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return regionProducts.filter((product) => {
      const hasIcon = Boolean(game && productArt(game, product));
      if (tab !== "all" && tab !== "rules" && groupOf(product) !== tab) return false;
      if (filter === "active" && product.is_active === false) return false;
      if (filter === "inactive" && product.is_active !== false) return false;
      if (filter === "no-icon" && hasIcon) return false;
      if (filter === "changed" && !changed.has(product.id)) return false;
      if (!needle) return true;
      return `${product.name} ${product.sku || ""}`.toLowerCase().includes(needle);
    }).sort((a, b) => {
      const amount = (product: Product) => {
        const match = product.name.match(/\d[\d\s,\u00a0]*/);
        const value = match ? Number(match[0].replace(/\D/g, "")) : Number.POSITIVE_INFINITY;
        return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
      };
      return amount(a) - amount(b) || Number(a.price_tjs) - Number(b.price_tjs) || a.id - b.id;
    });
  }, [changed, filter, game, query, regionProducts, tab]);

  const updateGameState = async (next: boolean) => {
    if (!game) return;
    setBusy("game");
    try {
      const updated = await api.updateGame(game.slug, { is_active: next });
      setGame((current) => current ? { ...current, is_active: updated.is_active } : current);
      flash(next ? "Бозӣ фаъол шуд" : "Бозӣ пинҳон шуд; маҳсулот ва нархҳо нигоҳ дошта шуданд");
    } catch (exception) {
      setError((exception as Error).message || "Ҳолати бозӣ сабт нашуд");
    } finally {
      setBusy("");
    }
  };

  const updateProductState = async (product: Product, next: boolean) => {
    setBusy(`product-${product.id}`);
    try {
      await api.updateProduct(product.id, { is_active: next });
      setGame((current) => current ? { ...current, products: current.products?.map((item) => item.id === product.id ? { ...item, is_active: next } : item) } : current);
      flash(next ? "Маҳсулот фаъол шуд" : "Маҳсулот барои муштарӣ пинҳон шуд");
    } catch (exception) {
      setError((exception as Error).message || "Ҳолати маҳсулот сабт нашуд");
    } finally {
      setBusy("");
    }
  };

  const savePrice = async (product: Product, nextPrice: number, confirmLarge: boolean) => {
    setBusy(`price-${product.id}`);
    try {
      const response = await api.pricingSetManualPrice(product.id, nextPrice, confirmLarge);
      setGame((current) => current ? { ...current, products: current.products?.map((item) => item.id === product.id ? { ...item, price_tjs: Number(response.price_tjs ?? nextPrice) } : item) } : current);
      const nextChanged = new Set(changed);
      nextChanged.add(product.id);
      setChanged(nextChanged);
      writeChanged(slug, nextChanged);
      setEditor(null);
      flash("Нарх сабт шуд; муштарӣ нархи навро мебинад");
    } catch (exception) {
      throw exception;
    } finally {
      setBusy("");
    }
  };

  const toggleRegion = async (row: RegionRow) => {
    setBusy(`region-${row.name}`);
    try {
      await api.setAdminRegion({ game: slug, region: row.name, enabled: !row.enabled });
      setRegions((current) => current.map((item) => item.name === row.name ? { ...item, enabled: !row.enabled } : item));
      if (row.enabled && region === row.name) setRegion("");
      flash(!row.enabled ? "Минтақа фаъол шуд" : "Минтақа хомӯш шуд");
    } catch (exception) {
      setError((exception as Error).message || "Минтақа сабт нашуд");
    } finally {
      setBusy("");
    }
  };

  const manageRegion = async (action: "add" | "rename") => {
    const source = action === "add" ? newRegion.trim() : renameFrom.trim();
    const target = action === "add" ? undefined : renameTo.trim();
    if (!source || (action === "rename" && !target)) return;
    setBusy(`region-${action}`);
    try {
      await api.adminManageRegion({ game: slug, action, region: source, ...(target ? { new_region: target } : {}) });
      setNewRegion(""); setRenameFrom(""); setRenameTo("");
      await load();
      flash(action === "add" ? "Минтақа илова шуд" : "Номи минтақа иваз шуд");
    } catch (exception) {
      setError((exception as Error).message || "Тағйири минтақа сабт нашуд");
    } finally {
      setBusy("");
    }
  };

  const saveRule = async () => {
    if (!game) return;
    setBusy("rule");
    try {
      const payload: PricingRule = {
        provider: null,
        game_id: game.id,
        product_id: null,
        purchase_currency: "TJS",
        exchange_rate: ruleDraft.exchange_rate ?? null,
        exchange_rate_source: ruleDraft.exchange_rate_source || "manual",
        markup_percent: Number(ruleDraft.markup_percent || 0),
        markup_fixed_tjs: Number(ruleDraft.markup_fixed_tjs || 0),
        rounding_step: ruleDraft.rounding_step || "0.01",
        rounding_mode: ruleDraft.rounding_mode || "nearest",
        min_price_tjs: ruleDraft.min_price_tjs ?? null,
        min_margin_percent: ruleDraft.min_margin_percent ?? null,
        manual_price_tjs: ruleDraft.manual_price_tjs ?? null,
        manual_override: Boolean(ruleDraft.manual_override),
        auto_mode: ruleDraft.auto_mode || "off",
        schedule_minutes: Number(ruleDraft.schedule_minutes || 60),
        change_threshold_percent: Number(ruleDraft.change_threshold_percent || 20),
        daily_apply_limit: Number(ruleDraft.daily_apply_limit || 1),
      };
      const result = await api.pricingUpsertRule(payload);
      setRule(result.rule || payload);
      setRuleDraft(result.rule || payload);
      flash("Қоидаҳои нарх сабт шуданд");
    } catch (exception) {
      setError((exception as Error).message || "Қоидаи нарх сабт нашуд");
    } finally {
      setBusy("");
    }
  };

  if (loading) return <GameDetailSkeleton />;
  if (error && !game) return <GameDetailError message={error} onRetry={() => void load()} />;
  if (!game) return <GameDetailError message="Бозӣ ёфт нашуд" onRetry={() => void load()} />;

  const enabledRegions = regions.filter((item) => item.enabled);
  const activeGroup = tab === "rules" ? "rules" : tab;
  const sourceLabel = game.catalog_sources?.filter(Boolean).map((source) => /product\.provider/i.test(source) ? "Манбаи таъминкунанда" : source).join(", ");

  return (
    <div className="admin-game-detail">
      <div className="admin-game-detail__topbar">
        <button type="button" className="btn-ghost admin-game-detail__back" onClick={() => nav("/admin")}><ArrowLeft size={18} /> Бозиҳо</button>
        <div className="admin-game-detail__title"><GameIcon game={game} size={38} /><div><h1>{game.name}</h1><span>/{game.slug}{sourceLabel ? ` | ${sourceLabel}` : ""}</span></div></div>
        <div className="admin-game-detail__game-toggle">
          <span>Бозӣ фаъол аст</span>
          <Toggle checked={game.is_active !== false} onChange={() => void updateGameState(game.is_active === false)} disabled={busy === "game"} label={`${game.name}: ${game.is_active === false ? "хомӯш" : "фаъол"}`} />
        </div>
      </div>

      <section className="admin-game-detail__hero" style={{ background: bannerBackground(game.slug) }}>
        <div className="admin-game-detail__hero-art" aria-hidden="true">{game.image_url ? <img src={game.image_url} alt="" /> : null}</div>
        <div className="admin-game-detail__hero-copy"><GameIcon game={game} size={76} /><div><h2>{game.name}</h2><p>Каталоги бозӣ · {game.products?.length || 0} маҳсулот{sourceLabel ? ` · ${sourceLabel}` : ""}</p></div></div>
      </section>

      <SupplierSourcePanel game={game} />

      {error && <div className="admin-game-detail__alert" role="alert"><AlertTriangle size={17} /> <span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Пӯшидан"><X size={16} /></button></div>}
      {toast && <div className="admin-game-detail__toast" role="status">{toast}</div>}

      <section className="admin-game-detail__controls">
        <div className="admin-game-detail__region-select">
          <label htmlFor="admin-game-region"><Globe2 size={17} /> Минтақа</label>
          <select id="admin-game-region" value={region} onChange={(event) => setRegion(event.target.value)}>
            <option value="">Ҳамаи минтақаҳо</option>
            {enabledRegions.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
        </div>
        <button type="button" className="btn-ghost admin-game-detail__region-button" onClick={() => setShowRegions((value) => !value)}><Settings2 size={17} /><span>Идора кардани минтақаҳо</span></button>
      </section>

      {showRegions && <RegionManager regions={regions} busy={busy} newRegion={newRegion} renameFrom={renameFrom} renameTo={renameTo} setNewRegion={setNewRegion} setRenameFrom={setRenameFrom} setRenameTo={setRenameTo} onToggle={(row) => void toggleRegion(row)} onAdd={() => void manageRegion("add")} onRename={() => void manageRegion("rename")} />}

      <div className="admin-game-detail__tabs" role="tablist" aria-label="Категорияҳои маҳсулот">
        <button type="button" role="tab" aria-selected={activeGroup === "all"} onClick={() => setTab("all")}>Ҳама <b>{regionProducts.length}</b></button>
        {GROUPS.filter((item) => counts[item.key] > 0).map((item) => <button key={item.key} type="button" role="tab" aria-selected={activeGroup === item.key} onClick={() => setTab(item.key)}>{item.label} <b>{counts[item.key]}</b></button>)}
        <button type="button" role="tab" aria-selected={activeGroup === "rules"} onClick={() => setTab("rules")}><Settings2 size={15} /> Қоидаҳои нарх</button>
      </div>

      {tab === "rules" ? <PricingRulesPanel draft={ruleDraft} rule={rule} busy={busy === "rule"} onChange={setRuleDraft} onSave={() => void saveRule()} /> : <>
        <section className="admin-game-detail__toolbar">
          <div className="admin-game-detail__search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ҷустуҷӯ бо ном ё SKU" aria-label="Ҷустуҷӯи маҳсулот" />{query && <button type="button" onClick={() => setQuery("")} aria-label="Тоза кардан"><X size={16} /></button>}</div>
          <div className="admin-game-detail__filters" role="group" aria-label="Филтри маҳсулот">
            {([['all', 'Ҳама'], ['active', 'Фаъол'], ['inactive', 'Хомӯш'], ['no-icon', 'Бе нишона'], ['changed', 'Тағйирёфта']] as [FilterKey, string][]).map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
          </div>
        </section>
        {visibleProducts.length === 0 ? <div className="admin-game-detail__empty"><Gamepad2 size={30} /><p>Маҳсулот ёфт нашуд.</p><span>Филтр ё минтақаи интихобшударо тағйир диҳед.</span></div> : <div className="admin-game-detail__products">{visibleProducts.map((product) => <AdminGameProductCard key={product.id} game={game} product={product} changed={changed.has(product.id)} busy={busy} onEdit={() => setEditor(product)} onToggle={() => void updateProductState(product, product.is_active === false)} />)}</div>}
      </>}

      {editor && <PriceEditor game={game} product={editor} busy={busy === `price-${editor.id}`} onClose={() => setEditor(null)} onSave={(next, confirmLarge) => savePrice(editor, next, confirmLarge)} />}
    </div>
  );
}

function AdminGameProductCard({ game, product, changed, busy, onEdit, onToggle }: { game: Game; product: Product & { pricing?: PricingProduct }; changed: boolean; busy: string; onEdit: () => void; onToggle: () => void }) {
  const art = productArt(game, product);
  const active = product.is_active !== false;
  const cost = Number(product.cost_tjs || 0);
  const margin = cost > 0 ? Number(product.price_tjs) - cost : null;
  const manual = Boolean(product.pricing?.manual_override);
  return <article className="admin-game-product-card" data-product-id={product.id}>
    <button type="button" className="admin-game-product-card__main" onClick={onEdit} aria-label={`Тағйири нархи ${product.name}`}>
      <span className="admin-product-client-icon">{art ? <img src={art} alt={product.name} loading="lazy" decoding="async" /> : <Gamepad2 size={25} aria-hidden="true" />}</span>
      <span className="admin-game-product-card__copy"><strong>{product.name}</strong><small>SKU: {product.sku || "—"}</small><span>{cost > 0 ? `Харид: ${money(cost)} сомонӣ` : "Нархи харид дастрас нест"}</span></span>
      <span className="admin-game-product-card__price">{money(product.price_tjs)}<small> сомонӣ</small></span>
    </button>
    <div className="admin-game-product-card__meta"><span className={active ? "is-on" : "is-off"}>{active ? "Фаъол" : "Хомӯш"}</span>{!art && <span className="is-warn">Бе нишона</span>}{manual && <span className="is-warn">Нархи дастӣ</span>}{changed && <span className="is-warn">Нарх тағйир ёфт</span>}{margin !== null && <span>Маржа: {money(margin)} сомонӣ</span>}</div>
    <div className="admin-game-product-card__actions"><button type="button" className="btn-primary" onClick={onEdit}><Pencil size={15} /> Нарх</button><span className="admin-game-product-card__visibility" onClick={(event) => event.stopPropagation()}><Toggle checked={active} onChange={onToggle} disabled={busy === `product-${product.id}`} label={`${product.name}: ${active ? "фаъол" : "хомӯш"}`} /></span><ChevronRight size={18} aria-hidden="true" /></div>
  </article>;
}

function PriceEditor({ game, product, busy, onClose, onSave }: { game: Game; product: Product; busy: boolean; onClose: () => void; onSave: (next: number, confirmLarge: boolean) => Promise<void> }) {
  const [value, setValue] = useState(String(product.price_tjs));
  const [confirmLarge, setConfirmLarge] = useState(false);
  const [error, setError] = useState("");
  const parsed = Number(value.replace(",", "."));
  const valid = Number.isFinite(parsed) && parsed > 0 && /^\d+(?:[.,]\d{1,2})?$/.test(value.trim());
  const large = valid && product.price_tjs > 0 && Math.abs(parsed - Number(product.price_tjs)) / Number(product.price_tjs) > 0.3;
  const art = productArt(game, product);
  const save = async () => {
    if (!valid) { setError("Нарх бояд аз 0 зиёд ва бо ҳадди 2 рақам пас аз вергул бошад."); return; }
    if (large && !confirmLarge) { setError("Тағйирот аз 30% зиёд аст; тасдиқро фаъол кунед."); return; }
    setError("");
    try { await onSave(Math.round(parsed * 100) / 100, confirmLarge); } catch (exception) { setError((exception as Error).message || "Нарх сабт нашуд"); }
  };
  return <div className="admin-product-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className="admin-product-modal admin-game-price-sheet" role="dialog" aria-modal="true" aria-labelledby="admin-game-price-title"><div className="flex items-center justify-between"><h2 id="admin-game-price-title">Тағйири нарх</h2><button type="button" className="btn-ghost" onClick={onClose} aria-label="Пӯшидан"><X size={18} /></button></div><p className="text-sm text-slate-600 mt-2">{product.name} · SKU: {product.sku || "—"}</p><label className="admin-product-field" htmlFor="admin-game-new-price"><span>Нархи ҷорӣ: <b>{money(product.price_tjs)} сомонӣ</b></span><input id="admin-game-new-price" value={value} onChange={(event) => setValue(event.target.value)} inputMode="decimal" autoFocus /></label>{large && <label className="admin-game-price-confirm"><input type="checkbox" checked={confirmLarge} onChange={(event) => setConfirmLarge(event.target.checked)} /> Ман тағйири зиёда аз 30%-ро тасдиқ мекунам.</label>}<div className="admin-product-preview"><div className="text-xs text-slate-500 mb-2">Пешнамоиш барои муштарӣ</div><div className="admin-product-client-card"><span className="admin-product-client-icon">{art ? <img src={art} alt="" /> : <Gamepad2 size={25} />}</span><strong className="admin-product-client-name">{product.name}</strong><span className="admin-product-client-price">{valid ? money(parsed) : "—"}<small> сомонӣ</small></span></div></div>{error && <p className="admin-game-detail__alert" role="alert">{error}</p>}<div className="admin-product-modal-actions"><button type="button" className="btn-ghost" onClick={onClose}>Бекор кардан</button><button type="button" className="btn-primary" disabled={busy} onClick={() => void save()}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Сабт кардан</button></div></div></div>;
}

function RegionManager({ regions, busy, newRegion, renameFrom, renameTo, setNewRegion, setRenameFrom, setRenameTo, onToggle, onAdd, onRename }: { regions: RegionRow[]; busy: string; newRegion: string; renameFrom: string; renameTo: string; setNewRegion: (value: string) => void; setRenameFrom: (value: string) => void; setRenameTo: (value: string) => void; onToggle: (row: RegionRow) => void; onAdd: () => void; onRename: () => void }) {
  const customRegions = regions.filter((row) => row.custom);
  return <section className="admin-game-detail__region-manager"><div className="admin-game-detail__region-manager-head"><div><h2>Минтақаҳо</h2><p>Минтақаҳои провайдерӣ нигоҳ дошта мешаванд; қиматҳои дастӣ бозгаштпазиранд.</p></div><Globe2 size={20} /></div><div className="admin-game-detail__region-list">{regions.map((row) => <div className="admin-game-detail__region-row" key={row.name}><span><b>{row.name}</b>{row.custom && <small>дастӣ</small>}</span><Toggle checked={row.enabled} onChange={() => onToggle(row)} disabled={busy === `region-${row.name}`} label={`${row.name}: ${row.enabled ? "фаъол" : "хомӯш"}`} /></div>)}</div><div className="admin-game-detail__region-forms"><label>Иловаи минтақа<input value={newRegion} onChange={(event) => setNewRegion(event.target.value)} placeholder="масалан CIS" /></label><button type="button" className="btn-ghost" disabled={!newRegion.trim() || busy === "region-add"} onClick={onAdd}><Plus size={16} /> Илова</button><label>Минтақаи дастӣ барои иваз<input value={renameFrom} onChange={(event) => setRenameFrom(event.target.value)} list="admin-custom-regions" placeholder="Минтақаи дастӣ" /><datalist id="admin-custom-regions">{customRegions.map((row) => <option key={row.name} value={row.name} />)}</datalist></label><label>Номи нав<input value={renameTo} onChange={(event) => setRenameTo(event.target.value)} placeholder="Номи нав" /></label><button type="button" className="btn-ghost" disabled={!renameFrom.trim() || !renameTo.trim() || busy === "region-rename"} onClick={onRename}>Иваз кардан</button></div></section>;
}

function PricingRulesPanel({ draft, rule, busy, onChange, onSave }: { draft: PricingRule; rule: PricingRule | null; busy: boolean; onChange: (value: PricingRule) => void; onSave: () => void }) {
  const change = (key: keyof PricingRule, value: string | number | null) => onChange({ ...draft, [key]: value });
  return <section className="admin-game-detail__rules"><div className="admin-game-detail__rules-head"><div><h2>Қоидаҳои нарх</h2><p>Ҳамон қоидаҳои мавҷудаи «Нархгузорӣ» барои ҳамин бозӣ истифода мешаванд.</p></div><span className="admin-product-badge">{rule ? "Сабтшуда" : "Қоидаи нав"}</span></div><div className="admin-game-detail__rule-grid"><label>Наценка (%)<input type="number" step="0.01" value={draft.markup_percent ?? 0} onChange={(event) => change("markup_percent", Number(event.target.value))} /></label><label>Иловаи собит (сомонӣ)<input type="number" step="0.01" value={draft.markup_fixed_tjs ?? 0} onChange={(event) => change("markup_fixed_tjs", Number(event.target.value))} /></label><label>Қадами гирдкунӣ<select value={draft.rounding_step || "0.01"} onChange={(event) => change("rounding_step", event.target.value)}><option value="0.01">0.01</option><option value="0.10">0.10</option><option value="0.50">0.50</option><option value="1">1</option></select></label><label>Тарзи гирдкунӣ<select value={draft.rounding_mode || "nearest"} onChange={(event) => change("rounding_mode", event.target.value)}><option value="nearest">Наздиктарин</option><option value="up">Ба боло</option><option value="down">Ба поён</option></select></label><label>Нархи ҳадди ақал<input type="number" min="0" step="0.01" value={draft.min_price_tjs ?? ""} onChange={(event) => change("min_price_tjs", event.target.value === "" ? null : Number(event.target.value))} /></label><label>Маржаи ҳадди ақал (%)<input type="number" step="0.01" value={draft.min_margin_percent ?? ""} onChange={(event) => change("min_margin_percent", event.target.value === "" ? null : Number(event.target.value))} /></label><label>Ҳолати автонавсозӣ<select value={draft.auto_mode || "off"} onChange={(event) => change("auto_mode", event.target.value)}><option value="off">Хомӯш</option><option value="notify">Огоҳӣ</option><option value="auto">Автоматӣ</option></select></label><label>Ҷадвал (дақиқа)<input type="number" min="5" value={draft.schedule_minutes ?? 60} onChange={(event) => change("schedule_minutes", Number(event.target.value))} /></label><label>Ҳадди тағйир (%)<input type="number" min="0" value={draft.change_threshold_percent ?? 20} onChange={(event) => change("change_threshold_percent", Number(event.target.value))} /></label><label>Лимити рӯзона<input type="number" min="0" value={draft.daily_apply_limit ?? 1} onChange={(event) => change("daily_apply_limit", Number(event.target.value))} /></label></div><div className="admin-game-detail__rule-actions"><button type="button" className="btn-primary" disabled={busy} onClick={onSave}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Сабт кардани қоида</button></div></section>;
}

function GameDetailSkeleton() {
  return (
    <div className="admin-game-detail admin-game-detail--loading" aria-label="Бозӣ бор шуда истодааст" aria-busy="true">
      <div className="admin-game-detail__skeleton admin-game-detail__skeleton--top" />
      <div className="admin-game-detail__skeleton admin-game-detail__skeleton--hero" />
      <div className="admin-game-detail__skeleton admin-game-detail__skeleton--controls" />
      <div className="admin-game-detail__skeleton-grid">
        {[1, 2, 3, 4].map((item) => <div className="admin-game-detail__skeleton admin-game-detail__skeleton--card" key={item} />)}
      </div>
    </div>
  );
}

function GameDetailError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="admin-game-detail__error"><AlertTriangle size={28} /><h1>Маълумот бор нашуд</h1><p>{message}</p><button type="button" className="btn-primary" onClick={onRetry}><RotateCcw size={16} /> Такрор кардан</button></div>;
}
