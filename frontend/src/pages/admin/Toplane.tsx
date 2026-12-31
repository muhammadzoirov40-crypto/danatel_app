import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, RefreshCw, Store } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../../api/client";
import type { ToplaneCatalogItem, ToplaneCategory, ToplaneOffer } from "../../types";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import { ADMIN_ICONS } from "../../components/admin/icons";
import {
  EmptyState,
  ErrorState,
  MoreMenu,
  OkNote,
  PrimaryButton,
  SearchInput,
  SectionCard,
  Skeleton,
  StatusBadge,
} from "../../components/admin/Primitives";
import { formatSmNumber } from "../../utils/money";

type ToplaneBalance = { availableTjs?: number; availableUsd?: number; currency?: string };
type ToplaneMe = { balance?: ToplaneBalance; account?: { email?: string; status?: string } };

// Категорияҳои Toplane ба slug-и бозии аллакай мавҷуда пайваст мешаванд.
// Агар категория дар ин харита набошад, бозии нав сохта намешавад.
const TOPLANE_GAME_SLUGS: Record<string, string> = {
  "free-fire": "free-fire",
  "mobile-legends": "mobile-legends",
  "pubg-uc": "pubg-mobile",
  "topup_blood_strike": "blood-strike",
  "topup_arena_breakout": "arena-breakout",
  "topup_arena_breakout_infinite": "arena-breakout-infinite",
  "topup_honor_of_kings": "honor-of-kings",
  roblox: "roblox",
  "roblox-username": "roblox",
};

function tjs(value: number | null | undefined): string {
  return value == null ? "—" : `${formatSmNumber(value)} сомонӣ`;
}

/** Каталог ва ҳолати Toplane B2B барои админ. Калиди API ҳеҷ гоҳ ба ин компонент намеояд. */
export default function Toplane() {
  const { t } = useApp();
  const navigate = useNavigate();
  const [me, setMe] = useState<ToplaneMe | null>(null);
  const [categories, setCategories] = useState<ToplaneCatalogItem[]>([]);
  const [offers, setOffers] = useState<{ category: ToplaneCatalogItem; offer: ToplaneOffer }[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [account, catalog] = await Promise.all([api.toplaneMe(), api.toplaneCatalog({ limit: 100 })]);
      const items = catalog.items || [];
      setMe((account.me && typeof account.me === "object" ? account.me : {}) as ToplaneMe);
      setCategories(items);
      const details = await Promise.allSettled(items.map((item) => api.toplaneCategory(item.id)));
      const rows: { category: ToplaneCatalogItem; offer: ToplaneOffer }[] = [];
      details.forEach((result, index) => {
        if (result.status !== "fulfilled") return;
        const category: ToplaneCategory | undefined = result.value.category;
        (category?.offers || []).forEach((offer) => rows.push({ category: items[index], offer }));
      });
      setOffers(rows);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("error"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const onSync = () => void load();
    window.addEventListener("toplane-sync-complete", onSync);
    return () => window.removeEventListener("toplane-sync-complete", onSync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sync = async () => {
    setSyncing(true);
    setMessage("");
    setError("");
    try {
      const result = await api.toplaneSync();
      setMessage(`Синхронсозӣ шуд: ${result.created ?? 0} нав, ${result.unchanged ?? 0} бетағйир.`);
      window.dispatchEvent(new Event("toplane-sync-complete"));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("error"));
    } finally {
      setSyncing(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return offers;
    return offers.filter(({ category, offer }) =>
      `${category.title} ${category.id} ${offer.title} ${offer.offerId}`.toLowerCase().includes(q),
    );
  }, [offers, query]);
  const balance = me?.balance;
  const configured = Boolean(me);
  const categoryOfferCounts = useMemo(() => {
    const counts = new Map<string, number>();
    offers.forEach(({ category }) => counts.set(category.id, (counts.get(category.id) || 0) + 1));
    return counts;
  }, [offers]);

  return (
    <div className="space-y-4">
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {message && <OkNote><Ic icon={CheckCircle2} size="sm" className="mr-1 inline-block" />{message}</OkNote>}

      <SectionCard
        icon={ADMIN_ICONS.toplane}
        title="Toplane B2B"
        action={
          <div className="flex items-center gap-2">
            <PrimaryButton icon={RefreshCw} loading={loading} onClick={() => void load()}>
              Нав кардан
            </PrimaryButton>
            <MoreMenu
              label="Амалҳои Toplane"
              items={[{ label: "Синхронсозӣ", disabled: syncing || loading, onSelect: () => void sync() }]}
            />
          </div>
        }
      >
        {loading && !me ? <Skeleton className="h-24" /> : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="ad-stat">
              <div className="ad-stat__label">Ҳолати пайвастшавӣ</div>
              <div className="mt-2"><StatusBadge tone={configured ? "success" : "danger"} label={configured ? "Пайваст" : "Нопайваст"} /></div>
              <div className="ad-stat__sub">API key танҳо дар backend нигоҳ дошта мешавад</div>
            </div>
            <div className="ad-stat">
              <div className="ad-stat__label">Баланс</div>
              <div className="ad-stat__value">{tjs(balance?.availableTjs)}</div>
              <div className="ad-stat__sub">{balance?.availableUsd != null ? `$${Number(balance.availableUsd).toFixed(2)} USD` : balance?.currency || ""}</div>
            </div>
            <div className="ad-stat">
              <div className="ad-stat__label">Категорияҳо ва пешниҳодҳо</div>
              <div className="ad-stat__value">{categories.length} · {offers.length}</div>
              <div className="ad-stat__sub">Маълумоти воқеӣ аз каталоги Toplane</div>
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard icon={Store} title="Каталоги Toplane" count={offers.length}>
        <SearchInput value={query} onChange={setQuery} placeholder="Ҷустуҷӯи бозӣ ё маҳсулот..." ariaLabel="Ҷустуҷӯи каталоги Toplane" />
        {!loading && categories.length > 0 && (
          <div className="toplane-category-grid" aria-label="Бозиҳои Toplane">
            {categories.map((category) => {
              const slug = TOPLANE_GAME_SLUGS[category.id];
              const count = categoryOfferCounts.get(category.id) || 0;
              return (
                <article className="toplane-category-card" key={category.id}>
                  <div className="toplane-category-card__copy">
                    <strong>{category.title}</strong>
                    <small>{category.id} · {count} маҳсулот</small>
                  </div>
                  {slug ? (
                    <button type="button" className="btn-primary" onClick={() => navigate(`/admin/games/${encodeURIComponent(slug)}?provider=toplane`)}>
                      Кушодани бозӣ
                    </button>
                  ) : (
                    <span className="toplane-category-card__unmapped">Ба бозии маҳаллӣ пайваст нест</span>
                  )}
                </article>
              );
            })}
          </div>
        )}
        {loading ? <div className="mt-4"><Skeleton className="h-48" /></div> : filtered.length === 0 ? (
          <div className="mt-4"><EmptyState title={query ? "Натиҷа ёфт нашуд" : "Каталог холӣ аст"} /></div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left" style={{ borderColor: "var(--ad-border)", color: "var(--ad-muted)" }}>
                <th className="px-3 py-2 text-xs font-semibold">Бозӣ</th>
                <th className="px-3 py-2 text-xs font-semibold">Маҳсулот</th>
                <th className="px-3 py-2 text-right text-xs font-semibold">Нархи Toplane</th>
              </tr></thead>
              <tbody>{filtered.map(({ category, offer }) => <tr key={`${category.id}:${offer.offerId}`} className="border-b" style={{ borderColor: "var(--ad-border)" }}>
                <td className="px-3 py-2 align-top"><div className="font-medium" style={{ color: "var(--ad-text)" }}>{category.title}</div><div className="text-xs" style={{ color: "var(--ad-muted)" }}>{category.id}</div></td>
                <td className="px-3 py-2 align-top"><div className="font-medium" style={{ color: "var(--ad-text)" }}>{offer.title}</div><div className="text-xs" style={{ color: "var(--ad-muted)" }}>{offer.offerId}</div></td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{tjs(offer.priceTjs)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
