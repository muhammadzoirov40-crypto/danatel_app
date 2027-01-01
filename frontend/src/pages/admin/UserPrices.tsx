import { useEffect, useMemo, useRef, useState } from "react";
import { CircleCheck, Gamepad2, Loader2, RotateCcw, Save, Search, Tag } from "lucide-react";
import { api } from "../../api/client";
import type { AdminUser, Game, Product, UserPriceItem } from "../../types";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import GameIcon from "../../components/admin/GameIcon";
import { productArt } from "../../utils/productArt";
import { formatSmNumber } from "../../utils/money";
import "../../styles/admin-products.css";
import "../../styles/admin-active-game.css";

type GroupKey = "likes" | "diamonds" | "currency" | "vouchers" | "passes" | "packs";
type FilterKey = "all" | "changed";

const GROUPS: { key: GroupKey; label: string }[] = [
  { key: "likes", label: "Лайкҳо" }, { key: "diamonds", label: "Алмосҳо" },
  { key: "currency", label: "Асъори бозӣ" }, { key: "vouchers", label: "Ваучерҳо" },
  { key: "passes", label: "Пропускҳо" }, { key: "packs", label: "Маҷмӯаҳо" },
];

function groupOf(product: Product, gameSlug: string): GroupKey {
  const text = `${product.name} ${product.provider ?? ""} ${product.ls_kind ?? ""}`.toLowerCase();
  if (product.provider === "leakstudio" || product.ls_kind === "likes" || product.ls_kind === "auto_likes" || text.includes("like") || text.includes("лайк")) return "likes";
  if (gameSlug === "free-fire-b2b" && Number(product.amount) > 0) return "diamonds";
  if (text.includes("diamond") || text.includes("алмос") || text.includes("алмаз")) return "diamonds";
  if (text.includes("cash") || text.includes("м-каш") || text.includes("мкаш") || Number(product.amount) > 0) return "currency";
  if (text.includes("voucher") || text.includes("ваучер")) return "vouchers";
  if (text.includes("pass") || text.includes("пропуск") || text.includes("level")) return "passes";
  return "packs";
}

function readPreference(userId: number): { game: string; region: string; group: GroupKey | "all"; filter: FilterKey } {
  const params = new URLSearchParams(window.location.search);
  try {
    const stored = JSON.parse(sessionStorage.getItem(`admin-user-prices:${userId}`) || "{}");
    return {
      game: params.get("userGame") || String(stored.game || ""),
      region: params.get("userRegion") || String(stored.region || ""),
      group: (params.get("userGroup") || stored.group || "all") as GroupKey | "all",
      filter: (params.get("userFilter") || stored.filter || "all") as FilterKey,
    };
  } catch {
    return { game: params.get("userGame") || "", region: params.get("userRegion") || "", group: "all", filter: "all" };
  }
}

function syncPreference(userId: number, values: { game: string; region: string; group: string; filter: string }): void {
  try { sessionStorage.setItem(`admin-user-prices:${userId}`, JSON.stringify(values)); } catch { /* storage unavailable */ }
  const url = new URL(window.location.href);
  const pairs: [string, string][] = [["userGame", values.game], ["userRegion", values.region], ["userGroup", values.group === "all" ? "" : values.group], ["userFilter", values.filter === "all" ? "" : values.filter]];
  for (const [key, value] of pairs) { if (value) url.searchParams.set(key, value); else url.searchParams.delete(key); }
  window.history.replaceState(window.history.state, "", url);
}

/** Нархи шахсии як корбар: endpoint-ҳои сабт ва validation бетағйир мемонанд. */
export default function UserPrices({ user, flash }: { user: AdminUser; flash: (m: string) => void }) {
  const { t, lang } = useApp();
  const preference = useMemo(() => readPreference(user.id), [user.id]);
  const [items, setItems] = useState<UserPriceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [err, setErr] = useState("");
  const [active, setActive] = useState(preference.game);
  const [region, setRegion] = useState(preference.region);
  const [group, setGroup] = useState<GroupKey | "all">(preference.group);
  const [filter, setFilter] = useState<FilterKey>(preference.filter);
  const [query, setQuery] = useState("");
  const [catalog, setCatalog] = useState<Game | null>(null);
  const [vals, setVals] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<number, string>>({});
  const [saved, setSaved] = useState<Set<number>>(() => new Set());
  const chipRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.userPrices(user.id, lang).then((list) => {
      if (!alive) return;
      setItems(list);
      const v: Record<number, string> = {};
      for (const it of list) if (it.custom_price_tjs != null) v[it.product_id] = String(it.custom_price_tjs);
      setVals(v);
      const slugs = new Set(list.map((item) => item.game_slug));
      setActive((current) => current && slugs.has(current) ? current : preference.game && slugs.has(preference.game) ? preference.game : list[0]?.game_slug || "");
      setErr(""); setLoading(false);
    }).catch((e) => { if (alive) { setErr((e as Error)?.message ?? t("error")); setLoading(false); } });
    return () => { alive = false; };
  }, [user.id, lang, t, preference.game]);

  const games = useMemo(() => {
    const seen = new Map<string, { slug: string; name: string; image?: string | null; count: number; changed: number }>();
    for (const it of items) {
      const row = seen.get(it.game_slug) || { slug: it.game_slug, name: it.game_name, image: it.game_image_url, count: 0, changed: 0 };
      row.count += 1; if (it.custom_price_tjs != null) row.changed += 1; seen.set(it.game_slug, row);
    }
    return [...seen.values()];
  }, [items]);

  useEffect(() => {
    if (!active) { setCatalog(null); return; }
    let alive = true;
    setCatalogLoading(true); setCatalogError("");
    api.adminGameFull(active).then(async (data) => {
      if (!alive) return;
      try {
        const settings = await api.adminRegions(active);
        const enabled = settings.regions.filter((item) => item.enabled).map((item) => item.name).filter(Boolean);
        setCatalog(enabled.length ? { ...data, regions: enabled } : data);
      } catch {
        setCatalog(data);
      }
    }).catch((e) => {
      if (alive) { setCatalog(null); setCatalogError((e as Error)?.message || "Иконка ва минтақа дастрас нашуд"); }
    }).finally(() => { if (alive) setCatalogLoading(false); });
    return () => { alive = false; };
  }, [active]);

  const metadata = useMemo(() => new Map((catalog?.products || []).map((product) => [product.id, product])), [catalog]);
  const activeItems = useMemo(() => items.filter((item) => item.game_slug === active), [items, active]);
  const regionOptions = useMemo(() => {
    const fromGame = (catalog?.regions || []).filter(Boolean);
    if (fromGame.length) return [...new Set(fromGame)];
    return [...new Set(activeItems.map((item) => metadata.get(item.product_id)?.region || "").filter(Boolean))];
  }, [activeItems, catalog, metadata]);

  useEffect(() => {
    if (!regionOptions.length) { if (region) setRegion(""); return; }
    if (!regionOptions.includes(region)) setRegion(regionOptions[0]);
  }, [region, regionOptions]);
  useEffect(() => { syncPreference(user.id, { game: active, region, group, filter }); }, [active, filter, group, region, user.id]);
  useEffect(() => { requestAnimationFrame(() => chipRefs.current[active]?.scrollIntoView({ inline: "center", block: "nearest" })); }, [active]);

  const activeGame = catalog || (() => {
    const found = games.find((game) => game.slug === active);
    return found ? ({ id: 0, slug: found.slug, name: found.name, image_url: found.image || null, emoji: "", currency: "сомонӣ", requires_player_id: true, player_id_label: "Player ID" } as Game) : null;
  })();
  const toProduct = (item: UserPriceItem): Product => {
    const meta = metadata.get(item.product_id);
    return { id: item.product_id, name: item.name, price_tjs: item.base_price_tjs, amount: item.amount, sku: meta?.sku || null, region: meta?.region || "", provider: meta?.provider || "", ls_kind: meta?.ls_kind || "", is_active: true };
  };
  const regionItems = useMemo(() => activeItems.filter((item) => { const itemRegion = metadata.get(item.product_id)?.region || ""; return !region || !itemRegion || itemRegion === region; }), [activeItems, metadata, region]);
  const groupCounts = useMemo(() => Object.fromEntries(GROUPS.map((item) => [item.key, regionItems.filter((row) => groupOf(toProduct(row), active) === item.key).length])) as Record<GroupKey, number>, [active, metadata, regionItems]);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return regionItems.filter((item) => {
      if (group !== "all" && groupOf(toProduct(item), active) !== group) return false;
      if (filter === "changed" && item.custom_price_tjs == null) return false;
      return !needle || `${item.name} ${item.amount} ${metadata.get(item.product_id)?.sku || ""}`.toLowerCase().includes(needle);
    });
  }, [active, filter, group, metadata, query, regionItems]);

  const patch = (upd: UserPriceItem) => setItems((list) => list.map((x) => x.product_id === upd.product_id ? upd : x));
  const dropVal = (productId: number) => setVals((current) => { const next = { ...current }; delete next[productId]; return next; });
  const save = async (it: UserPriceItem) => {
    const raw = (vals[it.product_id] ?? "").trim().replace(",", ".");
    if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) { setFieldErrors((current) => ({ ...current, [it.product_id]: "Нарх: рақами мусбат, ҳадди 2 рақам пас аз вергул." })); return; }
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) { setFieldErrors((current) => ({ ...current, [it.product_id]: "Нарх бояд аз 0 зиёд бошад." })); return; }
    if (Number(it.base_price_tjs) > 0 && Math.abs(value - Number(it.base_price_tjs)) / Number(it.base_price_tjs) > 0.3 && !window.confirm("Тағйироти нарх аз 30% зиёд аст. Идома медиҳед?")) return;
    if (busy != null) return;
    setBusy(it.product_id); setFieldErrors((current) => { const next = { ...current }; delete next[it.product_id]; return next; });
    try { const upd = await api.setUserPrice(user.id, it.product_id, value); patch(upd); if (upd.custom_price_tjs == null) dropVal(it.product_id); setSaved((current) => new Set(current).add(it.product_id)); flash(t("userPriceSaved")); }
    catch (e) { setFieldErrors((current) => ({ ...current, [it.product_id]: (e as Error)?.message || t("error") })); }
    finally { setBusy(null); }
  };
  const reset = async (it: UserPriceItem) => {
    if (busy != null) return;
    setBusy(it.product_id);
    try { const upd = await api.resetUserPrice(user.id, it.product_id); patch(upd); dropVal(it.product_id); setSaved((current) => new Set(current).add(it.product_id)); flash(t("priceResetDone")); }
    catch (e) { setFieldErrors((current) => ({ ...current, [it.product_id]: (e as Error)?.message || t("error") })); }
    finally { setBusy(null); }
  };

  return <div className="admin-user-prices rounded-xl border border-slate-200 bg-white overflow-hidden">
    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-semibold text-sm inline-flex items-center gap-2"><Ic icon={Tag} className="text-brand-600" />{t("userPricesTitle")} — {user.full_name || user.phone || `#${user.id}`}</div>
    {err && <div role="alert" className="px-4 py-2 text-rose-600 text-sm">{err}</div>}
    {loading ? <div className="p-4"><div className="h-24 animate-pulse rounded-lg bg-slate-100" /></div> : <>
      <div className="admin-user-prices__game-strip" role="group" aria-label="Интихоби бозӣ">{games.map((game) => <button key={game.slug} ref={(node) => { chipRefs.current[game.slug] = node; }} type="button" onClick={() => { setActive(game.slug); setGroup("all"); setQuery(""); }} aria-pressed={active === game.slug} className={`admin-user-prices__game-chip ${active === game.slug ? "is-active" : ""}`}><GameIcon game={{ slug: game.slug, name: game.name, image_url: game.image }} size={34} /><span><b>{game.name}</b><small>{game.count} маҳсулот{game.changed ? ` · ${game.changed} тағйирёфта` : ""}</small></span>{game.changed > 0 && <CircleCheck size={14} aria-label="Нархи тағйирёфта" />}</button>)}</div>
      {activeGame && <div className="admin-active-game" aria-live="polite"><GameIcon game={activeGame} size={48} /><div className="min-w-0"><span className="admin-active-game__label">Фаъол</span><strong>{activeGame.name}</strong><small>{region || "Ҳамаи минтақаҳо"} · {regionItems.length} маҳсулот</small></div>{regionOptions.length > 0 && <label className="admin-active-game__region"><span>Минтақа</span><select value={region} onChange={(event) => setRegion(event.target.value)} aria-label="Минтақаи фаъол"><option value="">Ҳама</option>{regionOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>}</div>}
      {catalogError && <div className="px-4 pt-3 text-xs text-amber-700">Маълумоти иконка/минтақа бор нашуд; рӯйхат бо маълумоти сабтшуда нишон дода мешавад.</div>}
      <div className="admin-user-prices__toolbar"><label className="admin-user-prices__search"><Search size={16} aria-hidden="true" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ҷустуҷӯ бо ном ё ID" aria-label="Ҷустуҷӯи маҳсулот" /></label><div className="admin-user-prices__filters" role="group" aria-label="Филтри маҳсулот"><button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>Ҳама</button><button type="button" aria-pressed={filter === "changed"} onClick={() => setFilter("changed")}>Тағйирёфта</button></div></div>
      <div className="admin-user-prices__tabs" role="tablist" aria-label="Категорияҳои маҳсулот"><button type="button" role="tab" aria-selected={group === "all"} onClick={() => setGroup("all")}>Ҳама <b>{regionItems.length}</b></button>{GROUPS.filter((item) => groupCounts[item.key] > 0).map((item) => <button key={item.key} type="button" role="tab" aria-selected={group === item.key} onClick={() => setGroup(item.key)}>{item.label} <b>{groupCounts[item.key]}</b></button>)}</div>
      {catalogLoading && <div className="px-4 pb-3 text-xs text-slate-500">Иконкаҳо ва гурӯҳбандии клиентӣ бор шуда истодаанд…</div>}
      {!visible.length ? <div className="p-6 text-center text-slate-500 text-sm">Барои {activeGame?.name || "ин бозӣ"}{region ? ` (${region})` : ""} маҳсулот нест.</div> : <div className="admin-user-prices__products">{visible.map((it) => { const product = toProduct(it); const art = activeGame ? productArt(activeGame, product) : null; const hasCustom = it.custom_price_tjs != null; const error = fieldErrors[it.product_id]; return <article className="admin-user-price-card" key={it.product_id}><div className="admin-product-client-card"><span className="admin-product-client-icon">{art ? <img src={art} alt={it.name} loading="lazy" decoding="async" /> : <Gamepad2 size={25} className="text-slate-400" aria-hidden="true" />}</span><span className="min-w-0"><strong className="admin-product-client-name">{it.name}</strong><small className="admin-product-client-sub">ID: {it.amount}{product.sku ? ` · SKU: ${product.sku}` : ""}</small></span></div><div className="admin-user-price-card__meta"><span><small>Нархи кӯҳна</small><b className={hasCustom ? "is-old" : ""}>{formatSmNumber(it.base_price_tjs)} сомонӣ</b></span>{hasCustom && <span className="admin-product-badge warn">Нархи шахсӣ</span>}{saved.has(it.product_id) && <span className="admin-product-badge active"><CircleCheck size={13} /> Сабт шуд</span>}</div><div className="admin-user-price-card__edit"><label htmlFor={`up-${user.id}-${it.product_id}`}>Нархи нав</label><div><input id={`up-${user.id}-${it.product_id}`} type="text" inputMode="decimal" value={vals[it.product_id] ?? ""} placeholder={Number(it.base_price_tjs).toFixed(2)} onChange={(event) => { setVals((current) => ({ ...current, [it.product_id]: event.target.value })); setFieldErrors((current) => { const next = { ...current }; delete next[it.product_id]; return next; }); }} onKeyDown={(event) => { if (event.key === "Enter") void save(it); }} aria-invalid={Boolean(error)} aria-describedby={error ? `up-error-${it.product_id}` : undefined} /><button type="button" className="btn-primary" disabled={busy != null || !(vals[it.product_id] ?? "").trim()} onClick={() => void save(it)} aria-label={`Сабт — ${it.name}`}>{busy === it.product_id ? <Loader2 size={16} className="animate-spin" /> : <Ic icon={Save} size="xs" />}</button>{hasCustom && <button type="button" className="btn-ghost" disabled={busy != null} onClick={() => void reset(it)} aria-label={`Барқарор кардан — ${it.name}`}><Ic icon={RotateCcw} size="xs" /></button>}</div>{error && <small id={`up-error-${it.product_id}`} className="admin-user-price-card__error" role="alert">{error}</small>}</div></article>; })}</div>}
      <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50 text-[11px] text-slate-500 inline-flex items-center gap-1.5"><Ic icon={CircleCheck} size="xs" className="text-emerald-600" />{t("userPricesHint")}</div>
    </>}
  </div>;
}
