import { useEffect, useMemo, useState } from "react";
import { Search, Star } from "lucide-react";
import { api, ApiError } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import type { FirelootBalance, FirelootItem } from "../../types";
import { formatSmNumber } from "../../utils/money";
import { ADMIN_ICONS } from "../../components/admin/icons";
import {
  EmptyState,
  ErrorState,
  IconButton,
  OkNote,
  SearchInput,
  SectionCard,
  Skeleton,
  SkeletonRows,
  StatusBadge,
} from "../../components/admin/Primitives";

/**
 * FireLoot — ҳамон чизе, ки дар шарикии FireLoot мебинед:
 *   • Баланси ҳисоб ($) — воқеӣ аз API
 *   • Каталоги воқеӣ: ҳамаи бозиҳо/минтақаҳо бо нархи $
 *   • Нархи шумо (sm) + таъинот «sm / $» — аз рӯи sku пайваст
 *   • Ҳамоҳангсозӣ: минтақаи нав дар каталог → бо тугма сохта мешавад
 */
export default function Fireloot() {
  const { t } = useApp();
  const [bal, setBal] = useState<FirelootBalance | null>(null);
  const [items, setItems] = useState<FirelootItem[]>([]);
  const [manual, setManual] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [synced, setSynced] = useState<string | null>(null);
  // Филтрҳо
  const [game, setGame] = useState("");
  const [region, setRegion] = useState("");
  const [q, setQ] = useState("");

  const load = async () => {
    setLoading(true);
    setErr("");
    try {
      const [b, c] = await Promise.all([api.flBalance(), api.flCatalog()]);
      setBal(b);
      setItems(c.items);
      setManual(c.manual);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t("error"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Бозиҳои каталог (аз худи маълумот) */
  const games = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of items) m.set(it.game, (m.get(it.game) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);

  /** Минтақаҳои бозии интихобшуда */
  const regions = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of items) {
      if (game && it.game !== game) continue;
      m.set(it.region, (m.get(it.region) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [items, game]);

  /** Сатрҳои нишондодашуда */
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter(
      (it) =>
        (!game || it.game === game) &&
        (!region || it.region === region) &&
        (!s || it.name.toLowerCase().includes(s) || it.sku.toLowerCase().includes(s)),
    );
  }, [items, game, region, q]);

  /** Ҳамоҳангсозии фаврӣ (минтақаҳои нав аз каталог) */
  const sync = async () => {
    setSyncing(true);
    setSynced(null);
    try {
      const r = await api.flSync();
      setSynced(
        `+${r.created} ${t("flNew")} · ${r.adopted} ${t("region")} · ${r.attached} SKU`,
      );
      await load();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t("error"));
    } finally {
      setSyncing(false);
    }
  };

  const matched = items.filter((i) => i.tjs != null).length;

  return (
    <div className="space-y-4">
      {err && <ErrorState message={err} onRetry={() => void load()} />}

      {/* Баланси FireLoot — воқеӣ аз API */}
      <SectionCard
        icon={ADMIN_ICONS.balance}
        title={t("flBalance")}
        action={
          <IconButton
            icon={ADMIN_ICONS.sync}
            label={t("flSync")}
            onClick={sync}
            disabled={syncing || loading}
          />
        }
      >
        {loading && !bal ? (
          <Skeleton className="h-24" />
        ) : bal ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="ad-stat">
                <div className="ad-stat__label">{t("flBalance")}</div>
                <div
                  className="ad-stat__value text-xl font-bold tabular-nums"
                  style={{ color: "var(--ad-success)" }}
                >
                  ${Number(bal.balance ?? 0).toLocaleString("en-US")}
                </div>
                <div className="ad-stat__sub">{bal.currency}</div>
              </div>
              <div className="ad-stat">
                <div className="ad-stat__value text-xl font-bold tabular-nums">
                  <Ic
                    icon={Star}
                    size="sm"
                    className="mr-1.5 inline-block align-middle text-amber-500"
                  />
                  {Number(bal.stars_balance ?? 0).toLocaleString("en-US")}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <StatusBadge
                tone={bal.telegram_active ? "success" : "neutral"}
                label={`Telegram: ${
                  bal.telegram_active ? t("flTgActive") : t("flTgInactive")
                }`}
              />
            </div>
          </div>
        ) : null}

        {synced && (
          <div className="mt-3">
            <OkNote>
              {t("flSynced")} {synced}
            </OkNote>
          </div>
        )}
      </SectionCard>

      {/* Каталоги воқеӣ + нархи шумо */}
      <SectionCard icon={ADMIN_ICONS.fireloot} title={t("flCatalog")}>
        <div className="mb-4 flex flex-wrap gap-2">
          <span className="ad-pill">
            {items.length} {t("statProducts")}
          </span>
          <span className="ad-pill ad-pill--green">
            {matched} {t("flYours")}
          </span>
          <span className="ad-pill ad-pill--amber">
            {manual} {t("flManual")}
          </span>
        </div>

        {/* Филтрҳо */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select
            className="input"
            value={game}
            onChange={(e) => {
              setGame(e.target.value);
              setRegion("");
            }}
            aria-label={t("game")}
          >
            <option value="">{t("game")}</option>
            {games.map(([slug, n]) => (
              <option key={slug} value={slug}>
                {slug} ({n})
              </option>
            ))}
          </select>
          <select
            className="input"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            aria-label={t("region")}
          >
            <option value="">{t("region")}</option>
            {regions.map(([reg, n]) => (
              <option key={reg} value={reg}>
                {reg} ({n})
              </option>
            ))}
          </select>
          <SearchInput
            value={q}
            onChange={setQ}
            placeholder={t("search")}
            ariaLabel={t("search")}
          />
        </div>

        {loading ? (
          <div className="mt-4">
            <SkeletonRows count={6} />
          </div>
        ) : rows.length === 0 ? (
          <div className="mt-4">
            <EmptyState title={t("notFound")} />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr
                  className="border-b text-left"
                  style={{ borderColor: "var(--ad-border)", color: "var(--ad-muted)" }}
                >
                  <th className="px-3 py-2 text-xs font-semibold">{t("product")}</th>
                  <th className="px-3 py-2 text-xs font-semibold">{t("region")}</th>
                  <th className="px-3 py-2 text-right text-xs font-semibold">$</th>
                  <th className="px-3 py-2 text-right text-xs font-semibold">
                    сомонӣ · {t("flYours")}
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-semibold">
                    {t("flRate")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((it) => (
                  <tr
                    key={it.sku}
                    className="border-b"
                    style={{
                      borderColor: "var(--ad-border)",
                      color: it.tjs == null ? "var(--ad-muted)" : undefined,
                    }}
                  >
                    <td className="px-3 py-2 align-top">
                      <div
                        className="break-words font-medium"
                        style={{ color: "var(--ad-text)" }}
                      >
                        {it.name}
                      </div>
                      <div
                        className="break-words text-xs"
                        style={{ color: "var(--ad-muted)" }}
                      >
                        {it.game} · {it.category} · {it.sku}
                      </div>
                    </td>
                    <td className="px-3 py-2 align-top text-xs">{it.region}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      ${it.usd.toFixed(3)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {it.tjs != null ? (
                        `${formatSmNumber(it.tjs)} сомонӣ`
                      ) : (
                        <span className="text-xs font-normal">{t("flNoMatch")}</span>
                      )}
                    </td>
                    <td
                      className="px-3 py-2 text-right tabular-nums"
                      style={{ color: "var(--ad-muted)" }}
                    >
                      {it.rate != null ? it.rate.toFixed(2) : "—"}
                    </td>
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
