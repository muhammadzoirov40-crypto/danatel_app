import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, RefreshCw, Search, Server, Unplug } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../../api/client";
import type { ProviderHealth, SupplierGameSummary, SupplierOverview as SupplierOverviewData } from "../../types";
import GameIcon from "../../components/admin/GameIcon";
import { ADMIN_ICONS } from "../../components/admin/icons";
import { Ic } from "../../components/Icons";
import { MoreMenu, PrimaryButton } from "../../components/admin/Primitives";
import "../../styles/admin-suppliers.css";

type SupplierId = "fireloot" | "alu" | "leakstudio" | "toplane";
type SupplierOverviewProps = { provider?: SupplierId };

const SUPPLIERS: Record<SupplierId, { name: string; short: string; tone: string }> = {
  fireloot: { name: "FireLoot", short: "FL", tone: "fireloot" },
  alu: { name: "ALU", short: "ALU", tone: "alu" },
  leakstudio: { name: "Leak Studio", short: "LS", tone: "leakstudio" },
  toplane: { name: "Toplane B2B", short: "TL", tone: "toplane" },
};
const SUPPLIER_ORDER: SupplierId[] = ["fireloot", "alu", "leakstudio", "toplane"];

const supplierName = (id: string) => SUPPLIERS[id as SupplierId]?.name || id;

function uniqueGames(rows: SupplierGameSummary[]): SupplierGameSummary[] {
  const map = new Map<string, SupplierGameSummary>();
  for (const row of rows) {
    const previous = map.get(row.slug);
    if (!previous) {
      map.set(row.slug, { ...row, provider_counts: { ...row.provider_counts }, active_provider_counts: { ...row.active_provider_counts }, providers: [...row.providers] });
      continue;
    }
    for (const [id, count] of Object.entries(row.provider_counts)) previous.provider_counts[id] = (previous.provider_counts[id] || 0) + count;
    for (const [id, count] of Object.entries(row.active_provider_counts)) previous.active_provider_counts[id] = (previous.active_provider_counts[id] || 0) + count;
    previous.products_count = Object.values(previous.provider_counts).reduce((sum, count) => sum + count, 0);
    previous.providers = Object.keys(previous.provider_counts).sort((a, b) => {
      const countDiff = (previous.provider_counts[b] || 0) - (previous.provider_counts[a] || 0);
      if (countDiff) return countDiff;
      return SUPPLIER_ORDER.indexOf(a as SupplierId) - SUPPLIER_ORDER.indexOf(b as SupplierId);
    });
  }
  return [...map.values()];
}

export default function SupplierOverview({ provider }: SupplierOverviewProps) {
  const navigate = useNavigate();
  const [data, setData] = useState<SupplierOverviewData | null>(null);
  const [health, setHealth] = useState<ProviderHealth[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "empty" | "multiple">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [probing, setProbing] = useState<SupplierId | "">("");
  const [probeMessage, setProbeMessage] = useState("");
  const [toggling, setToggling] = useState<SupplierId | "">("");
  const [toggleMessage, setToggleMessage] = useState("");
  const [toggleError, setToggleError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [overview, status] = await Promise.all([api.supplierOverview(), api.providerHealth()]);
      setData(overview);
      setHealth(status.providers.filter((item) => item.id in SUPPLIERS));
    } catch (exception) {
      setError(exception instanceof ApiError ? exception.message : "Маълумоти таъминкунандагон бор нашуд");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const healthFor = (id: SupplierId) => health.find((item) => item.id === id);
  const supplierRows = useMemo(() => {
    if (!data) return [];
    return provider ? data.suppliers.filter((item) => item.id === provider) : data.suppliers;
  }, [data, provider]);
  const games = useMemo(() => {
    const rows = uniqueGames(supplierRows.flatMap((item) => item.games));
    const needle = query.trim().toLowerCase();
    return rows.filter((game) => {
      if (filter === "empty" && game.products_count > 0) return false;
      if (filter === "multiple" && game.providers.length < 2) return false;
      if (!needle) return true;
      return `${game.name} ${game.slug} ${game.providers.map(supplierName).join(" ")}`.toLowerCase().includes(needle);
    });
  }, [filter, provider, query, supplierRows]);

  const probe = async (id: SupplierId) => {
    setProbing(id);
    setProbeMessage("");
    try {
      // These calls already exist in the project and are read-only. The API key
      // remains on the backend; the response is reduced to a simple status here.
      if (id === "fireloot") await api.flBalance();
      if (id === "alu") await api.aluBalance();
      if (id === "leakstudio") await api.lsPackages();
      if (id === "toplane") await api.toplaneMe();
      setProbeMessage(`${SUPPLIERS[id].name}: пайвастшавӣ муваффақ`);
      setHealth((current) => current.map((item) => item.id === id ? { ...item, probe: "ok", reason: null } : item));
    } catch (exception) {
      const message = exception instanceof ApiError ? exception.message : "пайвастшавӣ санҷида нашуд";
      setProbeMessage(`${SUPPLIERS[id].name}: ${message}`);
      setHealth((current) => current.map((item) => item.id === id ? { ...item, probe: "error", reason: message } : item));
    } finally {
      setProbing("");
    }
  };

  const toggleProvider = async (id: SupplierId, enabled: boolean) => {
    setToggling(id);
    setToggleMessage("");
    setToggleError("");
    const nextEnabled = !enabled;
    try {
      const result = await api.setProviderEnabled(id, nextEnabled);
      // Endpoint танҳо баъди commit ҷавоб медиҳад. Санҷиши ҷавоб моро аз
      // нишон додани «муваффақ» ҳангоми response-и нодуруст/нимакор муҳофизат мекунад.
      if (
        !result.ok
        || result.provider.id !== id
        || result.provider.enabled !== nextEnabled
      ) {
        throw new Error("Ҳолати API дар сервер тасдиқ нашуд");
      }
      // Танҳо баъди ҷавоби муваффақи backend ҳолати экранро иваз мекунем.
      setHealth((current) => current.map((item) => item.id === id ? result.provider : item));
      setToggleMessage(`${SUPPLIERS[id].name}: ${nextEnabled ? "фаъол шуд" : "хомӯш шуд"}`);
    } catch (exception) {
      const message = exception instanceof ApiError ? exception.message : "Ҳолати API сабт нашуд";
      setToggleError(`${SUPPLIERS[id].name}: ${message}`);
    } finally {
      setToggling("");
    }
  };

  if (loading) {
    return <div className="admin-suppliers"><div className="admin-suppliers__loading"><Loader2 className="animate-spin" size={22} /> Боршавии таъминкунандагон...</div></div>;
  }
  if (error) {
    return <div className="admin-suppliers"><div className="admin-suppliers__error" role="alert"><AlertTriangle size={20} /><span>{error}</span><button type="button" className="btn-primary" onClick={() => void load()}><RefreshCw size={16} /> Такрор</button></div></div>;
  }

  return (
    <div className="admin-suppliers">
      <div className="admin-suppliers__heading">
        <div>
          <p className="admin-suppliers__eyebrow"><Server size={15} /> Манбаъҳои маҳсулот</p>
          <h2>{provider ? `Бозиҳои ${SUPPLIERS[provider].name}` : "Таъминкунандагон"}</h2>
          <p className="admin-simple-copy">Ҳар бозӣ як бор нишон дода мешавад. Манбаъ аз майдони <code>provider</code> хонда мешавад.</p>
        </div>
        <PrimaryButton icon={RefreshCw} loading={loading} className="admin-suppliers__refresh" onClick={() => void load()}>Нав кардан</PrimaryButton>
      </div>

      <div className="admin-suppliers__cards">
        {supplierRows.map((supplier) => {
          const status = healthFor(supplier.id as SupplierId);
          const id = supplier.id as SupplierId;
          const enabled = status?.enabled ?? supplier.enabled ?? true;
          const statusLabel = !enabled ? "Хомӯш" : status?.configured ? "Фаъол" : "Калид танзим нашудааст";
          return <article key={supplier.id} className={`admin-supplier-summary admin-supplier-summary--${SUPPLIERS[id]?.tone || "neutral"}`}>
            <div className="admin-supplier-summary__top"><span className="admin-supplier-summary__logo">{SUPPLIERS[id]?.short || supplier.id.slice(0, 3).toUpperCase()}</span><div><strong>{supplier.name}</strong><small>{supplier.game_count} бозӣ · {supplier.product_count} маҳсулот</small></div><span className={`admin-supplier-summary__status ${enabled && status?.configured ? "is-online" : enabled ? "is-warning" : "is-off"}`}><i />{statusLabel}</span></div>
            <button
              type="button"
              className={`admin-supplier-summary__toggle ${enabled ? "is-enabled" : "is-disabled"}`}
              aria-pressed={enabled}
              disabled={toggling === id}
              onClick={() => void toggleProvider(id, enabled)}
            >
              {toggling === id && <Loader2 size={15} className="animate-spin" />}
              {enabled ? "Хомӯш кардан" : "Фаъол кардан"}
            </button>
            <MoreMenu
              label={`Амалҳои ${SUPPLIERS[id]?.name || supplier.name}`}
              items={[{ label: "Санҷиши пайваст", disabled: probing === id, onSelect: () => void probe(id) }]}
            />
          </article>;
        })}
      </div>

      {probeMessage && <div className="admin-suppliers__note" role="status"><CheckCircle2 size={17} /> {probeMessage}</div>}
      {toggleMessage && <div className="admin-suppliers__note" role="status"><CheckCircle2 size={17} /> {toggleMessage}</div>}
      {toggleError && <div className="admin-suppliers__toggle-error" role="alert"><AlertTriangle size={17} /> {toggleError}</div>}

      <div className="admin-suppliers__toolbar">
        <label className="admin-suppliers__search"><Search size={17} aria-hidden="true" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ҷустуҷӯи бозӣ ё таъминкунанда..." aria-label="Ҷустуҷӯи бозӣ" /></label>
        <div className="admin-suppliers__filters" role="group" aria-label="Филтрҳо">
          <button type="button" className={filter === "all" ? "is-active" : ""} onClick={() => setFilter("all")}>Ҳама</button>
          <button type="button" className={filter === "empty" ? "is-active" : ""} onClick={() => setFilter("empty")}>Бе маҳсулот</button>
          <button type="button" className={filter === "multiple" ? "is-active" : ""} onClick={() => setFilter("multiple")}>Якчанд манбаъ</button>
        </div>
      </div>

      {games.length === 0 ? <div className="admin-suppliers__empty"><Unplug size={26} /><strong>Бозӣ ёфт нашуд</strong><span>Филтр ё ҷустуҷӯро дигар кунед.</span></div> : <div className="admin-suppliers__games">{games.map((game) => <SupplierGameCard key={game.slug} game={game} selectedProvider={provider} onOpen={() => navigate(`/admin/games/${encodeURIComponent(game.slug)}`)} />)}</div>}

      {!provider && Boolean(data?.games_without_supplier.length) && <section className="admin-suppliers__unassigned"><div><h3>Бозиҳои бе таъминкунанда</h3><p>Ин бозиҳо маҳсулоти пайвастшуда надоранд. Аз саҳифаи бозӣ манбаи API-ро интихоб кунед.</p></div><strong>{data?.games_without_supplier.length}</strong><div className="admin-suppliers__unassigned-list">{data?.games_without_supplier.map((game) => <button key={game.slug} type="button" className="btn-ghost" onClick={() => navigate(`/admin/games/${encodeURIComponent(game.slug)}`)}>Пайваст кардан: {game.name}</button>)}</div></section>}
    </div>
  );
}

function SupplierGameCard({ game, selectedProvider, onOpen }: { game: SupplierGameSummary; selectedProvider?: SupplierId; onOpen: () => void }) {
  const providerRows = (selectedProvider ? [selectedProvider] : game.providers).filter((id) => game.provider_counts[id] || game.providers.includes(id));
  const visibleCount = selectedProvider ? (game.provider_counts[selectedProvider] || 0) : game.products_count;
  const primary = game.primary_provider || game.providers[0];
  return <article className="admin-supplier-game-card">
    <div className="admin-supplier-game-card__head"><GameIcon game={game} size={52} /><div><h3>{game.name}</h3><small>/{game.slug} · {visibleCount} маҳсулот</small></div><span className={game.is_active ? "is-active" : "is-disabled"}>{game.is_active ? "Фаъол" : "Хомӯш"}</span></div>
    <div className="admin-supplier-game-card__sources">{providerRows.map((id) => { const total = game.provider_counts[id] || 0; const active = game.active_provider_counts[id] || 0; return <span key={id} className="admin-supplier-source-chip"><Ic icon={ADMIN_ICONS[id as keyof typeof ADMIN_ICONS]} size="xs" /> {supplierName(id)} <b>{total}</b>{active !== total && <em>{active} фаъол</em>}</span>; })}</div>
    <div className="admin-supplier-game-card__actions"><button type="button" className="btn-primary" onClick={onOpen}>Кушодани бозӣ <ExternalLink size={15} /></button>{game.providers.length > 1 && <span className="admin-supplier-game-card__reserve">Манбаи асосӣ: {supplierName(primary)}</span>}</div>
  </article>;
}
