import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, Gamepad2, History, Package, Percent, Search } from "lucide-react";
import { api } from "../../api/client";
import type { Game, Product } from "../../types";
import GameIcon from "../../components/admin/GameIcon";
import { productArt } from "../../utils/productArt";
import {
  Button,
  EmptyState,
  Field,
  Input,
  MoreMenu,
  SectionCard,
  SkeletonRows,
} from "../../components/admin/Primitives";
import "../../styles/admin-products.css";
import "../../styles/admin-active-game.css";

type GameRow = {
  id: number;
  slug: string;
  name: string;
  is_active: boolean;
  markup_percent: number | null;
  products_count: number;
  with_cost: number;
  product_overrides: number;
  below_cost: number;
  profit_sum: number;
  image_url?: string | null;
};
type ProductRow = {
  id: number;
  name: string;
  sku: string;
  provider: string;
  is_active: boolean;
  amount: number;
  cost_tjs: number;
  price_tjs: number;
  effective_markup_percent: number;
  markup_source: string;
  product_markup_percent: number | null;
  manual_price_tjs: number | null;
  manual_override: boolean;
  profit_tjs: number | null;
  below_cost: boolean;
  region?: string;
  ls_kind?: string;
};

const TH = "text-left px-3 py-2.5";
const TH_R = "text-right px-3 py-2.5";
const TD = "px-3 py-2.5";
type GroupKey = "likes" | "diamonds" | "currency" | "vouchers" | "passes" | "packs";
const GROUPS: { key: GroupKey; label: string }[] = [
  { key: "likes", label: "Лайкҳо" }, { key: "diamonds", label: "Алмосҳо" },
  { key: "currency", label: "Асъори бозӣ" }, { key: "vouchers", label: "Ваучерҳо" },
  { key: "passes", label: "Пропускҳо" }, { key: "packs", label: "Маҷмӯаҳо" },
];

function pricingGroup(product: ProductRow): GroupKey {
  const text = `${product.name} ${product.provider || ""} ${product.ls_kind || ""}`.toLowerCase();
  if (product.provider === "leakstudio" || product.ls_kind === "likes" || product.ls_kind === "auto_likes" || text.includes("like") || text.includes("лайк")) return "likes";
  if (text.includes("diamond") || text.includes("алмос") || text.includes("алмаз")) return "diamonds";
  if (text.includes("cash") || text.includes("м-каш") || text.includes("мкаш") || Number(product.amount) > 0) return "currency";
  if (text.includes("voucher") || text.includes("ваучер")) return "vouchers";
  if (text.includes("pass") || text.includes("пропуск") || text.includes("level")) return "passes";
  return "packs";
}

function readPricingPreference(): { game: number | null; region: string; group: GroupKey | "all" } {
  const params = new URLSearchParams(window.location.search);
  try {
    const stored = JSON.parse(sessionStorage.getItem("admin-pricing-selection") || "{}");
    const gid = Number(params.get("priceGame") || stored.game || 0);
    return { game: Number.isFinite(gid) && gid > 0 ? gid : null, region: params.get("priceRegion") || String(stored.region || ""), group: (params.get("priceGroup") || stored.group || "all") as GroupKey | "all" };
  } catch {
    const gid = Number(params.get("priceGame") || 0);
    return { game: Number.isFinite(gid) && gid > 0 ? gid : null, region: params.get("priceRegion") || "", group: (params.get("priceGroup") || "all") as GroupKey | "all" };
  }
}

function syncPricingPreference(values: { game: number | null; region: string; group: string }): void {
  try { sessionStorage.setItem("admin-pricing-selection", JSON.stringify(values)); } catch { /* storage unavailable */ }
  const url = new URL(window.location.href);
  if (values.game) url.searchParams.set("priceGame", String(values.game)); else url.searchParams.delete("priceGame");
  if (values.region) url.searchParams.set("priceRegion", values.region); else url.searchParams.delete("priceRegion");
  if (values.group && values.group !== "all") url.searchParams.set("priceGroup", values.group); else url.searchParams.delete("priceGroup");
  window.history.replaceState(window.history.state, "", url);
}

/**
 * 💲 НАЦЕНКА (%) — танзими нархи фурӯш.
 * Формула: розница = харид(TJS) × (1 + % / 100).
 * Муқаддама: ТОВАР → БОЗӢ → УМУМӢ (ҲЕҶ ГОҲ ҷамъ намешаванд).
 * Соҳиб: 14.12.2026 — ягона стили панели идора + тугмаи навсозӣ аз ALU.
 */
export default function Markup() {
  const preference = useMemo(readPricingPreference, []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [globalPercent, setGlobalPercent] = useState<number>(0);
  const [globalInput, setGlobalInput] = useState("0");
  const [pricingMode, setPricingMode] = useState("");
  const [games, setGames] = useState<GameRow[]>([]);
  const [selectedGame, setSelectedGame] = useState<number | null>(preference.game);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [gameName, setGameName] = useState("");
  const [gameMeta, setGameMeta] = useState<Game | null>(null);
  const [regionOptions, setRegionOptions] = useState<string[]>([]);
  const [region, setRegion] = useState(preference.region);
  const [group, setGroup] = useState<GroupKey | "all">(preference.group);
  const [productQuery, setProductQuery] = useState("");
  const [productMeta, setProductMeta] = useState<Map<number, Product>>(new Map());
  const [gameMarkup, setGameMarkup] = useState<string>("");
  const [preview, setPreview] = useState<any>(null);
  const [selectedPreviewIds, setSelectedPreviewIds] = useState<number[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [manualDrafts, setManualDrafts] = useState<Record<number, string>>({});
  const productLoadRef = useRef(0);

  const showMsg = (m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg(""), 5000);
  };

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const r: any = await api.markupOverview();
      setGlobalPercent(Number(r.global_percent || 0));
      setGlobalInput(String(r.global_percent ?? 0));
      setPricingMode(String(r.pricing_mode || ""));
      const nextGames: GameRow[] = r.games || [];
      setGames(nextGames);
      setSelectedGame((current) => current && nextGames.some((game) => game.id === current)
        ? current
        : preference.game && nextGames.some((game) => game.id === preference.game)
          ? preference.game
          : nextGames[0]?.id ?? null);
    } catch (e: any) {
      setError(e?.message || "Хатогӣ рух дод");
    } finally {
      setLoading(false);
    }
  };

  const loadProducts = async (gid: number) => {
    const requestId = ++productLoadRef.current;
    setProductsLoading(true);
    setProducts([]);
    setGameMeta(null);
    setProductMeta(new Map());
    setRegionOptions([]);
    try {
      const r: any = await api.markupProducts(gid);
      if (requestId !== productLoadRef.current) return;
      const items: ProductRow[] = r.items || [];
      setProducts(items);
      const gameRow = games.find((game) => game.id === gid);
      let full: Game | null = null;
      if (gameRow?.slug) {
        try { full = await api.adminGameFull(gameRow.slug); } catch { /* metadata is optional */ }
      }
      if (requestId !== productLoadRef.current) return;
      setGameMeta(full);
      const meta = new Map((full?.products || []).map((product) => [product.id, product]));
      setProductMeta(meta);
      let regions = [...new Set((full?.regions || []).filter(Boolean))];
      if (gameRow?.slug) {
        try {
          const settings = await api.adminRegions(gameRow.slug);
          const enabled = settings.regions.filter((item) => item.enabled).map((item) => item.name).filter(Boolean);
          if (enabled.length) regions = [...new Set(enabled)];
        } catch { /* минтақаҳои products ҳамчун fallback */ }
      }
      if (requestId !== productLoadRef.current) return;
      setRegionOptions(regions);
      if (!regions.length) setRegion("");
      else if (!regions.includes(region)) setRegion(regions[0]);
      setManualDrafts(
        Object.fromEntries(
          items.map((item) => [
            Number(item.id),
            item.manual_override && item.manual_price_tjs !== null
              ? String(item.manual_price_tjs)
              : "",
          ]),
        ),
      );
      setGameName(r.game?.name || "");
      setGameMarkup(
        r.game?.markup_percent === null || r.game?.markup_percent === undefined
          ? ""
          : String(r.game.markup_percent),
      );
      setProductQuery("");
    } catch (e: any) {
      if (requestId === productLoadRef.current) setError(e?.message || "Хатогӣ рух дод");
    } finally {
      if (requestId === productLoadRef.current) setProductsLoading(false);
    }
  };

  const loadHistory = async () => {
    try {
      const r: any = await api.markupHistory();
      setHistory(r.items || []);
    } catch {
      /* таърих ихтиёрӣ — хатогиро саҳифа вайрон намекунад */
    }
  };

  useEffect(() => {
    void load();
    void loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (selectedGame && games.length) void loadProducts(selectedGame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGame, games]);

  useEffect(() => {
    syncPricingPreference({ game: selectedGame, region, group });
  }, [group, region, selectedGame]);

  const applyGlobal = async () => {
    const percent = Number(globalInput);
    if (!Number.isFinite(percent) || percent < -95 || percent > 1000) {
      setError("Фоиз бояд аз -95 то 1000 бошад.");
      return;
    }
    if (!window.confirm("Наценкаи умумӣ сабт шуда, нархи маҳсулот аз нав ҳисоб карда шавад? Фармоишҳои қаблӣ тағйир намеёбанд.")) return;
    setBusy("global");
    setError("");
    try {
      const result: any = await api.markupSetGlobal({ percent, apply: true });
      showMsg(`Наценкаи умумии ${percent}% сабт шуд. ${result?.recalc?.changed ?? 0} нарх нав карда шуд.`);
      await load();
      if (selectedGame) await loadProducts(selectedGame);
      await loadHistory();
    } catch (e: any) {
      setError(e?.message || "Хатогӣ рух дод");
    } finally {
      setBusy("");
    }
  };

  const previewGlobal = async () => {
    setBusy("preview-g");
    try {
      const r: any = await api.markupPreview({
        scope: "global",
        percent: Number(globalInput),
      });
      setPreview(r);
      setSelectedPreviewIds((r.items || []).map((item: any) => Number(item.id)));
    } catch (e: any) {
      setError(e?.message || "Хатогӣ рух дод");
    } finally {
      setBusy("");
    }
  };

  const applyGame = async () => {
    if (!selectedGame) return;
    const percent = gameMarkup === "" ? null : Number(gameMarkup);
    if (percent !== null && (!Number.isFinite(percent) || percent < -95 || percent > 1000)) {
      setError("Фоизи бозӣ бояд аз -95 то 1000 бошад.");
      return;
    }
    if (!window.confirm("Қоидаи ин бозӣ сабт шуда, нархҳои он аз нав ҳисоб карда шаванд? Фармоишҳои қаблӣ тағйир намеёбанд.")) return;
    setBusy("game");
    setError("");
    try {
      await api.markupSetGame(selectedGame, {
        percent,
        apply: true,
      });
      showMsg("Қоидаи бозӣ сабт шуд ва нархҳои он аз нав ҳисоб шуданд.");
      await load();
      await loadProducts(selectedGame);
      await loadHistory();
    } catch (e: any) {
      setError(e?.message || "Хатогӣ рух дод");
    } finally {
      setBusy("");
    }
  };

  const previewGame = async () => {
    if (!selectedGame) return;
    setBusy("preview-game");
    try {
      const percent = gameMarkup === "" ? null : Number(gameMarkup);
      const r: any = await api.markupPreview({
        scope: "game",
        scope_id: selectedGame,
        percent,
      });
      setPreview(r);
      setSelectedPreviewIds((r.items || []).map((item: any) => Number(item.id)));
    } catch (e: any) {
      setError(e?.message || "Хатогӣ рух дод");
    } finally {
      setBusy("");
    }
  };

  const resetGame = async () => {
    if (!selectedGame) return;
    setBusy("reset-game");
    try {
      await api.markupSetGame(selectedGame, {
        percent: null,
        apply: false,
      });
      showMsg(`Қоидаи бозӣ ба фоизи умумӣ баргашт. Нархи фурӯш тағйир наёфт.`);
      await load();
      await loadProducts(selectedGame);
      await loadHistory();
    } catch (e: any) {
      setError(e?.message || "Хатогӣ рух дод");
    } finally {
      setBusy("");
    }
  };

  const setProduct = async (pid: number, val: string) => {
    setError("");
    try {
      const percent = val === "" ? null : Number(val);
      await api.markupSetProduct(pid, { percent, apply: false });
      if (selectedGame) await loadProducts(selectedGame);
      await load();
      await loadHistory();
    } catch (e: any) {
      setError(e?.message || "Хатогӣ рух дод");
    }
  };

  const setManualPrice = async (pid: number) => {
    const raw = (manualDrafts[pid] ?? "").trim().replace(",", ".");
    const price = raw === "" ? null : Number(raw);
    if (price !== null && (!Number.isFinite(price) || price <= 0)) {
      setError("Нархи дастӣ бояд аз 0 калон бошад.");
      return;
    }
      const current = products.find((item) => Number(item.id) === pid);
      const largeChange = Boolean(
        current && price !== null && Number(current.price_tjs) > 0
          && Math.abs(price - Number(current.price_tjs)) / Number(current.price_tjs) > 0.3,
      );
      const question = price === null
      ? "Нархи дастӣ хомӯш шуда, нархи аз рӯи наценка ҳисобшуда барқарор шавад?"
      : `Нархи дастии ${price.toFixed(2)} сомонӣ сабт шавад?`;
    if (!window.confirm(question)) return;
      if (largeChange && !window.confirm("Тағйирёбии нарх зиёда аз 30% аст. Идома медиҳед?")) return;

    setBusy(`manual-${pid}`);
    setError("");
    try {
        await api.pricingSetManualPrice(pid, price, largeChange);
      showMsg(price === null ? "Нархи дастӣ хомӯш шуд." : "Нархи дастӣ сабт шуд.");
      if (selectedGame) await loadProducts(selectedGame);
      await load();
      await loadHistory();
    } catch (e: any) {
      setError(e?.message || "Нархи дастӣ сабт нашуд");
    } finally {
      setBusy("");
    }
  };

  /** 💠 Навсозии нархҳо АЗ ALU API (синхрони пасзамина — бе пардохт). */
  const syncAlu = async () => {
    setBusy("alu");
    setError("");
    try {
      await api.aluSyncNow();
      showMsg("Ҳамоҳангсозии ALU оғоз ёфт — нархҳо дар чанд дақиқа нав мешаванд");
    } catch (e: any) {
      setError(e?.message || "Хатогӣ рух дод");
    } finally {
      setBusy("");
    }
  };

  /** ♻️ Аз нав ҳисоб кардани ҳамаи нархҳо аз рӯи фоизи иловагӣи кунунӣ. */
  const recalcAll = async () => {
    if (!window.confirm("Нархҳои ҳамаи маҳсулоти дорои нархи харид аз нав ҳисоб шаванд? Фармоишҳои қаблӣ тағйир намеёбанд.")) return;
    setBusy("recalc");
    setError("");
    try {
      const r: any = await api.markupRecalc();
      showMsg(`Нархҳо аз нав ҳисоб шуданд: ${r?.changed ?? 0}`);
      await load();
      if (selectedGame) await loadProducts(selectedGame);
    } catch (e: any) {
      setError(e?.message || "Хатогӣ рух дод");
    } finally {
      setBusy("");
    }
  };

  const applyPreview = async () => {
    if (!selectedPreviewIds.length) return;
    if (!window.confirm(`Нархҳои ${selectedPreviewIds.length} маҳсулот татбиқ шаванд? Фармоишҳои қаблӣ тағйир намеёбанд.`)) return;
    setBusy("apply-preview");
    setError("");
    try {
      const r: any = await api.pricingApplySelected({ product_ids: selectedPreviewIds, confirm: true, reason: "preview" });
      showMsg(`Нархҳо татбиқ шуданд: ${r?.changed ?? 0}`);
      setPreview(null);
      setSelectedPreviewIds([]);
      await load();
      if (selectedGame) await loadProducts(selectedGame);
      await loadHistory();
    } catch (e: any) {
      setError(e?.message || "Татбиқи нарх ноком шуд");
    } finally {
      setBusy("");
    }
  };

  const rollbackLast = async () => {
    if (!window.confirm("Татбиқи охирини нархҳо баргардонда шавад?")) return;
    setBusy("rollback");
    try {
      const r: any = await api.pricingRollbackLast();
      showMsg(`Охирин татбиқ баргардонда шуд: ${r?.restored ?? 0}`);
      await load();
      if (selectedGame) await loadProducts(selectedGame);
      await loadHistory();
    } catch (e: any) {
      setError(e?.message || "Rollback ноком шуд");
    } finally {
      setBusy("");
    }
  };

  const money = (v: number | null | undefined) =>
    v === null || v === undefined ? "—" : Number(v).toFixed(2);
  const sourceLabel = (source: string) =>
    ({ product: "Маҳсулот", game: "Бозӣ", global: "Умумӣ", manual: "Дастӣ" }[source] ?? source);

  const mergedProducts = products.map((product) => {
    const meta = productMeta.get(product.id);
    return { ...product, region: product.region || meta?.region || "", sku: product.sku || meta?.sku || "", provider: product.provider || meta?.provider || "", ls_kind: product.ls_kind || meta?.ls_kind || "" };
  });
  const productCounts = Object.fromEntries(GROUPS.map((item) => [item.key, mergedProducts.filter((product) => (!region || !product.region || product.region === region) && pricingGroup(product) === item.key).length])) as Record<GroupKey, number>;
  const regionProducts = mergedProducts.filter((product) => !region || !product.region || product.region === region);
  const visibleProducts = regionProducts.filter((product) => {
    if (region && product.region && product.region !== region) return false;
    if (group !== "all" && pricingGroup(product) !== group) return false;
    const needle = productQuery.trim().toLowerCase();
    return !needle || `${product.name} ${product.sku} ${product.id}`.toLowerCase().includes(needle);
  });
  const activeGame = gameMeta || (() => {
    const row = games.find((game) => game.id === selectedGame);
    return row ? ({ id: row.id, slug: row.slug, name: row.name, image_url: row.image_url || null, emoji: "", currency: "сомонӣ", requires_player_id: true, player_id_label: "Player ID" } as Game) : null;
  })();

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-xl px-3 py-2 text-sm font-medium"
          style={{ background: "var(--ad-danger-soft)", color: "var(--ad-danger)" }}
        >
          {error}
        </div>
      )}
      {msg && (
        <div
          role="status"
          className="rounded-xl px-3 py-2 text-sm font-medium"
          style={{ background: "var(--ad-success-soft)", color: "var(--ad-success)" }}
        >
          {msg}
        </div>
      )}

      <div
        role="note"
        className="admin-simple-copy rounded-2xl border px-4 py-4 text-sm"
        style={{
          background: "var(--ad-card)",
          borderColor: "var(--ad-border)",
          color: "var(--ad-text)",
        }}
      >
        <h2 className="mb-2 text-base font-semibold">Чӣ тавр нарх ҳисоб мешавад?</h2>
        <ol className="list-decimal space-y-1 pl-5" style={{ color: "var(--ad-muted)" }}>
          <li><b style={{ color: "var(--ad-text)" }}>Нархи харид</b> — нархи таъминкунанда дар майдони «Харид».</li>
          <li><b style={{ color: "var(--ad-text)" }}>Наценка</b> — аввал барои маҳсулот, баъд барои бозӣ, баъд қоидаи умумӣ.</li>
          <li><b style={{ color: "var(--ad-text)" }}>Нархи фурӯш</b> — нархи харид × (1 + наценка / 100).</li>
        </ol>
        <p className="admin-simple-copy mt-2 text-xs" style={{ color: "var(--ad-muted)" }}>
          «Пешнамоиш» танҳо натиҷаро нишон медиҳад. «Сабт ва татбиқ» нархро барои маҳсулоти фаъол иваз мекунад.
          Фармоишҳои қаблӣ тағйир намеёбанд.
        </p>
      </div>

      {/* ── 1. УМУМӢ + тугмаҳои асосӣ ───────────────────────── */}
      <SectionCard
        icon={Percent}
        title="Нархгузории умумӣ"
        action={
          <span className="ad-pill ad-pill--blue">{globalPercent}%</span>
        }
      >
        <p className="admin-simple-copy mb-3 text-xs" style={{ color: "var(--ad-muted)" }}>
          Фурӯш = харид (TJS) × (1 + % / 100). Афзалият: <b>маҳсулот</b> →{" "}
          <b>бозӣ</b> → <b>умумӣ</b>. Фоизҳо <b>ҷамъ намешаванд</b>.
          {pricingMode && (
            <>
              {" "}
              Реҷаи нарх: <b>{pricingMode}</b>.
            </>
          )}
        </p>

        <div className="flex flex-wrap items-end gap-2">
          <Field label="%" htmlFor="markup-global" hint="0–1000">
            <Input
              id="markup-global"
              type="number"
              step="0.01"
              min={-95}
              max={1000}
              value={globalInput}
              onChange={(e) => setGlobalInput(e.target.value)}
              className="w-32"
            />
          </Field>
          <Button variant="primary" loading={busy === "global"} onClick={() => void applyGlobal()}>
            Сабт
          </Button>
          <MoreMenu
            label="Амалҳои нархгузорӣ"
            items={[
              { label: "Пешнамоиш", disabled: busy === "preview-g", onSelect: () => void previewGlobal() },
              { label: "0% гузоштан", onSelect: () => setGlobalInput("0") },
              { label: "Нархҳоро нав кардан", disabled: !!busy, onSelect: () => void syncAlu() },
              { label: "Аз нав ҳисоб кардан", disabled: !!busy, onSelect: () => void recalcAll() },
              { label: "Охирин татбиқро баргардондан", disabled: !!busy, onSelect: () => void rollbackLast(), danger: true },
            ]}
          />
        </div>
      </SectionCard>

      {/* ── 2. ПЕРВОСМОТР ────────────────────────────────────── */}
      {preview && (
        <SectionCard
          icon={Eye}
          title={`Пешнамоиш (${preview.scope})`}
          count={preview.changed ?? 0}
          action={
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" loading={busy === "apply-preview"} disabled={!selectedPreviewIds.length} onClick={() => void applyPreview()}>
                Татбиқи интихобшуда ({selectedPreviewIds.length})
              </Button>
              <Button variant="ghost" onClick={() => { setPreview(null); setSelectedPreviewIds([]); }}>
                Пӯшидан
              </Button>
            </div>
          }
        >
          <div
            className="mb-2 rounded-xl px-3 py-2 text-xs font-medium"
            style={{
              background:
                Number(preview.below_cost) > 0
                  ? "var(--ad-danger-soft)"
                  : "var(--ad-canvas)",
              color:
                Number(preview.below_cost) > 0
                  ? "var(--ad-danger)"
                  : "var(--ad-muted)",
            }}
          >
            Тағйир меёбад: {preview.changed ?? 0} · камтар аз арзиши харид:{" "}
            {preview.below_cost ?? 0}
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead
                className="text-xs"
                style={{ background: "var(--ad-canvas)", color: "var(--ad-muted)" }}
              >
                <tr>
                  <th className={TH}></th>
                  <th className={TH}>ID</th>
                  <th className={TH}>Маҳсулот</th>
                  <th className={TH_R}>Харид</th>
                  <th className={TH_R}>Қаблӣ</th>
                  <th className={TH_R}>Нав</th>
                  <th className={TH_R}>%</th>
                  <th className={TH_R}>Фоида</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ad-border)]">
                {(preview.items || []).map((it: any) => (
                  <tr
                    key={it.id}
                    className="transition-colors duration-150 hover:bg-[var(--ad-press)]"
                    style={
                      it.below_cost ? { color: "var(--ad-danger)" } : undefined
                    }
                  >
                    <td className={TD}>
                      <input
                        type="checkbox"
                        aria-label={`Интихоби ${it.name}`}
                        checked={selectedPreviewIds.includes(Number(it.id))}
                        onChange={() => setSelectedPreviewIds((ids) => ids.includes(Number(it.id))
                          ? ids.filter((id) => id !== Number(it.id))
                          : [...ids, Number(it.id)])}
                      />
                    </td>
                    <td className={`${TD} font-mono`}>{it.id}</td>
                    <td className={TD}>{it.name}</td>
                    <td className={`${TD} text-right tabular-nums`}>{money(it.cost_tjs)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{money(it.old_price_tjs)}</td>
                    <td className={`${TD} text-right font-semibold tabular-nums`}>
                      {money(it.new_price_tjs)}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{it.markup_percent}</td>
                    <td className={`${TD} text-right tabular-nums`}>{money(it.profit_tjs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* ── 3. НАЦЕНКА ПО ИГРАМ ──────────────────────────────── */}
      <SectionCard
        icon={Gamepad2}
        title="Нархгузории бозиҳо"
        count={games.length}
      >
        {loading ? (
          <SkeletonRows count={4} />
        ) : games.length === 0 ? (
          <EmptyState icon={Gamepad2} title="Бозӣ ёфт нашуд." />
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead
                className="text-xs"
                style={{ background: "var(--ad-canvas)", color: "var(--ad-muted)" }}
              >
                <tr>
                  <th className={TH}>Бозӣ</th>
                  <th className={TH_R}>Фоизи иловагӣ</th>
                  <th className={TH_R}>Маҳсулот</th>
                  <th className={TH_R}>С cost</th>
                  <th className={TH_R}>Фоизи махсус</th>
                  <th className={TH_R}>Камтар аз харид</th>
                  <th className={TH_R}>Фоида</th>
                  <th className={TH_R}></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ad-border)]">
                {games.map((g) => (
                  <tr
                    key={g.id}
                    className="transition-colors duration-150 hover:bg-[var(--ad-press)]"
                  >
                    <td className={TD}>
                      <span className="font-medium">{g.name}</span>
                      <span
                        className="ml-1.5 text-xs"
                        style={{ color: "var(--ad-muted)" }}
                      >
                        /{g.slug}
                      </span>
                      {!g.is_active && (
                        <span className="ad-pill ml-1.5">пинҳон</span>
                      )}
                    </td>
                    <td className={`${TD} text-right`}>
                      {g.markup_percent === null ? (
                        <span style={{ color: "var(--ad-muted)" }}>умумӣ</span>
                      ) : (
                        <b>{g.markup_percent}%</b>
                      )}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{g.products_count}</td>
                    <td className={`${TD} text-right tabular-nums`}>{g.with_cost}</td>
                    <td className={`${TD} text-right tabular-nums`}>{g.product_overrides}</td>
                    <td
                      className={`${TD} text-right tabular-nums`}
                      style={
                        g.below_cost > 0 ? { color: "var(--ad-danger)" } : undefined
                      }
                    >
                      {g.below_cost}
                    </td>
                    <td className={`${TD} text-right font-semibold tabular-nums`}>
                      {money(g.profit_sum)}
                    </td>
                    <td className={`${TD} text-right`}>
                      <Button
                        variant={selectedGame === g.id ? "primary" : "secondary"}
                        onClick={() => setSelectedGame(g.id)}
                      >
                        Кушодан
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* ── 4. ИГРА: фоизи иловагӣ игры + фоизи иловагӣ каждого маҳсулота ───── */}
      {selectedGame && (
        <SectionCard
          icon={Package}
          title={`Бозӣ: ${gameName}`}
          action={
            <Button
              variant="ghost"
              loading={busy === "reset-game"}
              onClick={() => void resetGame()}
            >
              Барқарор кардани фоизи умумӣ
            </Button>
          }
        >
          <p className="mb-3 text-xs" style={{ color: "var(--ad-muted)" }}>
            Нархи дастӣ аз фоизи наценка болотар меистад. Барои баргаштан ба ҳисобкунии автоматӣ майдонро холӣ карда, «Сабт»-ро пахш кунед.
          </p>
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <Field
              label="Фоизи иловагии бозӣ, %"
              htmlFor="markup-game"
              hint="Холӣ = фоизи умумӣ"
            >
              <Input
                id="markup-game"
                type="number"
                step="0.01"
                min={-95}
                max={1000}
                value={gameMarkup}
                onChange={(e) => setGameMarkup(e.target.value)}
                placeholder="умумӣ"
                className="w-40"
              />
            </Field>
            <Button
              variant="primary"
              loading={busy === "game"}
              onClick={() => void applyGame()}
            >
              Сабт кардан
            </Button>
            <Button
              icon={Eye}
              loading={busy === "preview-game"}
              onClick={() => void previewGame()}
            >
              Танҳо пешнамоиш
            </Button>
          </div>

          {activeGame && <div className="admin-active-game admin-pricing-active-game" aria-live="polite">
            <GameIcon game={activeGame} size={48} />
            <div className="min-w-0"><span className="admin-active-game__label">Фаъол</span><strong>{gameName || activeGame.name}</strong><small>{region || "Ҳамаи минтақаҳо"} · {visibleProducts.length} маҳсулот</small></div>
            {regionOptions.length > 0 && <label className="admin-active-game__region"><span>Минтақа</span><select value={region} onChange={(event) => setRegion(event.target.value)} aria-label="Минтақаи фаъол"><option value="">Ҳама</option>{regionOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>}
          </div>}
          <div className="admin-pricing-toolbar"><label className="admin-user-prices__search"><Search size={16} aria-hidden="true" /><input value={productQuery} onChange={(event) => setProductQuery(event.target.value)} placeholder="Ҷустуҷӯ бо ном ё SKU" aria-label="Ҷустуҷӯи маҳсулот" /></label></div>
          <div className="admin-user-prices__tabs" role="tablist" aria-label="Категорияҳои маҳсулот"><button type="button" role="tab" aria-selected={group === "all"} onClick={() => setGroup("all")}>Ҳама <b>{regionProducts.length}</b></button>{GROUPS.filter((item) => productCounts[item.key] > 0).map((item) => <button key={item.key} type="button" role="tab" aria-selected={group === item.key} onClick={() => setGroup(item.key)}>{item.label} <b>{productCounts[item.key]}</b></button>)}</div>
          {productsLoading ? <div className="admin-pricing-products" aria-label="Маҳсулотҳо бор шуда истодаанд"><div className="admin-pricing-card admin-pricing-card--skeleton" /><div className="admin-pricing-card admin-pricing-card--skeleton" /><div className="admin-pricing-card admin-pricing-card--skeleton" /></div> : !visibleProducts.length ? <div className="admin-product-empty">Барои {gameName || "ин бозӣ"}{region ? ` (${region})` : ""} маҳсулот нест.</div> : <div className="admin-pricing-products">{visibleProducts.map((product) => <PricingProductCard key={product.id} game={activeGame} product={product} sourceLabel={sourceLabel} money={money} manualDraft={manualDrafts[product.id] ?? ""} busy={busy} onMarkupBlur={(value) => { const current = product.product_markup_percent === null ? "" : String(product.product_markup_percent); if (value !== current) void setProduct(product.id, value); }} onManualChange={(value) => setManualDrafts((drafts) => ({ ...drafts, [product.id]: value }))} onManualSave={() => void setManualPrice(product.id)} onResetMarkup={() => void setProduct(product.id, "")} />)}</div>}
        </SectionCard>
      )}

      {/* ── 5. ТАЪРИХ ────────────────────────────────────────── */}
      <SectionCard icon={History} title="Таърихи тағйирот" count={history.length}>
        {history.length === 0 ? (
          <EmptyState
            icon={History}
            title="Ҳанӯз тағйирот нест."
            hint="Ҳар гуна тағйири фоизи иловагӣ дар ин ҷо сабт мешавад."
          />
        ) : (
          <div className="card overflow-x-auto max-h-72">
            <table className="w-full text-sm">
              <thead
                className="text-xs"
                style={{ background: "var(--ad-canvas)", color: "var(--ad-muted)" }}
              >
                <tr>
                  <th className={TH}>Вақт</th>
                  <th className={TH}>Бахш</th>
                  <th className={TH_R}>ID</th>
                  <th className={TH_R}>Қаблӣ</th>
                  <th className={TH_R}>Нав</th>
                  <th className={TH_R}>Мудир</th>
                  <th className={TH}>Тавзеҳ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ad-border)]">
                {history.map((h: any) => (
                  <tr key={h.id}>
                    <td className={`${TD} whitespace-nowrap`}>
                      {(h.created_at || "").replace("T", " ").slice(0, 19)}
                    </td>
                    <td className={TD}>{h.scope}</td>
                    <td className={`${TD} text-right font-mono`}>{h.scope_id ?? "—"}</td>
                    <td className={`${TD} text-right tabular-nums`}>
                      {h.old_percent ?? "—"}
                    </td>
                    <td className={`${TD} text-right font-semibold tabular-nums`}>
                      {h.new_percent ?? "—"}
                    </td>
                    <td className={`${TD} text-right`}>{h.admin_id ?? "—"}</td>
                    <td className={TD}>{h.note ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}

function PricingProductCard({
  game,
  product,
  sourceLabel,
  money,
  manualDraft,
  busy,
  onMarkupBlur,
  onManualChange,
  onManualSave,
  onResetMarkup,
}: {
  game: Game | null;
  product: ProductRow;
  sourceLabel: (source: string) => string;
  money: (value: number | null | undefined) => string;
  manualDraft: string;
  busy: string;
  onMarkupBlur: (value: string) => void;
  onManualChange: (value: string) => void;
  onManualSave: () => void;
  onResetMarkup: () => void;
}) {
  const artProduct: Product = {
    id: product.id,
    name: product.name,
    price_tjs: product.price_tjs,
    amount: product.amount,
    sku: product.sku || null,
    region: product.region || "",
    provider: product.provider || "",
    ls_kind: product.ls_kind || "",
  };
  const art = game ? productArt(game, artProduct) : null;
  return <article className="admin-pricing-card" data-product-id={product.id}>
    <div className="admin-product-client-card">
      <span className="admin-product-client-icon">{art ? <img src={art} alt={product.name} loading="lazy" decoding="async" /> : <Gamepad2 size={25} className="text-slate-400" aria-hidden="true" />}</span>
      <span className="min-w-0"><strong className="admin-product-client-name">{product.name}</strong><small className="admin-product-client-sub">ID: {product.amount}{product.sku ? ` · SKU: ${product.sku}` : ""}</small></span>
      <span className="admin-product-client-price">{money(product.price_tjs)}<small> сомонӣ</small></span>
    </div>
    <div className="admin-pricing-card__meta"><span><small>Харид</small><b>{money(product.cost_tjs)} сомонӣ</b></span><span><small>Маржа</small><b className={product.below_cost ? "is-danger" : ""}>{money(product.profit_tjs)} сомонӣ</b></span><span className="ad-pill">{sourceLabel(product.markup_source)}</span>{product.manual_override && <span className="admin-product-badge warn">Нархи дастӣ</span>}</div>
    <div className="admin-pricing-card__fields">
      <label><span>Фоизи махсус</span><input type="number" step="0.01" defaultValue={product.product_markup_percent ?? ""} placeholder="умумӣ" aria-label={`Фоизи иловагӣ — ${product.name}`} onBlur={(event) => onMarkupBlur(event.target.value)} /></label>
      <label><span>Нархи дастӣ (сомонӣ)</span><div className="admin-pricing-card__manual"><input type="number" min="0.01" step="0.01" value={manualDraft} placeholder="—" aria-label={`Нархи дастӣ — ${product.name}`} onChange={(event) => onManualChange(event.target.value)} /><Button variant="secondary" loading={busy === `manual-${product.id}`} onClick={onManualSave}>Сабт</Button></div></label>
    </div>
    <div className="admin-pricing-card__actions">{product.product_markup_percent !== null && <Button variant="ghost" onClick={onResetMarkup}>Барқарор кардани фоиз</Button>}<span className="admin-product-badge">Фурӯш: {money(product.price_tjs)} сомонӣ</span></div>
  </article>;
}
