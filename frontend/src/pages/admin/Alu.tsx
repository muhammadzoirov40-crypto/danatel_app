import { useEffect, useState, type CSSProperties } from "react";
import {
  ChevronRight,
  CircleCheck,
  DollarSign,
  TriangleAlert,
} from "lucide-react";
import { api, ApiError } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import type { AluBalance, AluPrices, AluSummary } from "../../types";
import { ADMIN_ICONS } from "../../components/admin/icons";
import {
  Button,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  OkNote,
  SectionCard,
  Select,
  Skeleton,
  SkeletonCards,
} from "../../components/admin/Primitives";

/**
 * ALU (aluu.in) — баланс + ФОИДА/ЗАРАР + Нархи зинда ($) + курси доллар
 *
 *  A) «Пур аз ALU $» → cost_tjs = ALU $ × курс → баъдан Dashboard/Products/
 *     stats/profit ХУДКОР фоидаи бозиҳои ALU-ро нишон медиҳанд.
 *  B) Ҷадвали зинда: бозӣ интихоб → нархи ALU ($) vs мо (TJS) = фоида/зарар.
 *
 *  Мувофиқат: `sku` (мо) == `providerDenom` (ALU) — санҷиш: 100%.
 *  Нархи ALU = USD (таҳқик: шумо нархро rate≈11 × ~13% гузоштаед).
 *  /api/store/* РОЙГОН аст (танҳо game-check quota дорад).
 */
const RATE_KEY = "alu_usd_rate";

function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** Фоида (+) = сабз · Зарар (−) = сурх — ранг ТАНҲО бо CSS-токенҳо */
function profitStyle(v: number | null | undefined): CSSProperties {
  if (v !== null && v !== undefined && Number.isFinite(v)) {
    if (v > 0) return { color: "var(--ad-success)" };
    if (v < 0) return { color: "var(--ad-danger)" };
  }
  return { color: "var(--ad-muted)" };
}

/** Рақам бо аломати +/− — ранг ҳеҷ гоҳ танҳо ранг набошад (дастрасӣ) */
function signed(n: number | null | undefined): string {
  const s = fmt(n);
  if (n === null || n === undefined || !Number.isFinite(n)) return s;
  if (n > 0) return `+${s}`;
  if (n < 0) return `−${s.replace("-", "")}`;
  return s;
}

function Stat({
  label,
  value,
  style,
}: {
  label: string;
  value: string;
  style?: CSSProperties;
}) {
  return (
    <div className="ad-stat">
      <div className="ad-stat__label">{label}</div>
      <div className="ad-stat__value tabular-nums" style={style}>
        {value}
      </div>
    </div>
  );
}

export default function Alu() {
  const { t } = useApp();
  const [bal, setBal] = useState<AluBalance | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  // курси доллар (пешфарз 11 — ҳамон шумо истифода мебаред)
  const [rate, setRate] = useState(() => localStorage.getItem(RATE_KEY) || "11");
  const [syncBusy, setSyncBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // ҳисоби фоида/зарари бозиҳои ALU
  const [sum, setSum] = useState<AluSummary | null>(null);
  const [sumBusy, setSumBusy] = useState(false);

  // нархи зинда барои як бозӣ
  const [selGame, setSelGame] = useState("");
  const [prices, setPrices] = useState<AluPrices | null>(null);
  const [priceBusy, setPriceBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setErr("");
    try {
      setBal(await api.aluBalance());
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t("error"));
    } finally {
      setLoading(false);
    }
  };

  const loadSummary = async () => {
    setSumBusy(true);
    try {
      setSum(await api.aluSummary());
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t("error"));
    } finally {
      setSumBusy(false);
    }
  };

  useEffect(() => {
    void load();
    void loadSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** A) синхрон: ALU $ × курс → cost_tjs */
  const doSync = async () => {
    const r = parseFloat(rate.replace(",", "."));
    if (!Number.isFinite(r) || r <= 0 || r > 10000 || syncBusy) return;
    setSyncBusy(true);
    setMsg("");
    setErr("");
    try {
      localStorage.setItem(RATE_KEY, String(r));
      const res = await api.fillAluCosts(r);
      setMsg(t("fillCostsDone").replace("{n}", String(res.updated)));
      await loadSummary();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t("error"));
    } finally {
      setSyncBusy(false);
    }
  };

  /** B) нархи зиндаи як бозӣ */
  const pickGame = (slug: string) => {
    setSelGame(slug);
    setPrices(null);
    setErr("");
    if (!slug) return;
    const r = parseFloat(rate.replace(",", ".")) || 11;
    setPriceBusy(true);
    api
      .aluPrices(slug, r)
      .then(setPrices)
      .catch((e) => setErr(e instanceof ApiError ? e.message : t("error")))
      .finally(() => setPriceBusy(false));
  };

  const totals = sum?.totals;
  const notSynced = !!sum && sum.synced_games === 0;

  return (
    <div className="space-y-4">
      {err && (
        <ErrorState
          message={err}
          onRetry={() => {
            void load();
            void loadSummary();
          }}
        />
      )}

      {/* Баланси ALU + курс + пуркунии хариди ALU */}
      <SectionCard
        icon={ADMIN_ICONS.balance}
        title={t("aluBalance")}
        action={
          <IconButton
            icon={ADMIN_ICONS.sync}
            label={t("flSync")}
            onClick={() => void load()}
            disabled={loading}
          />
        }
      >
        {loading && !bal ? (
          <Skeleton className="h-24" />
        ) : bal ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="ad-stat">
              <div className="ad-stat__label">{t("aluBalance")}</div>
              <div
                className="ad-stat__value text-xl font-bold tabular-nums"
                style={{ color: "var(--ad-success)" }}
              >
                {Number(bal.balance ?? 0).toLocaleString("en-US")}
              </div>
              <div className="ad-stat__sub">{bal.currency}</div>
            </div>
            <div className="ad-stat">
              <div className="ad-stat__label">{t("fillRate")}</div>
              <div className="ad-stat__value text-xl font-bold tabular-nums">
                {rate}
              </div>
              <div className="ad-stat__sub">USD → TJS</div>
            </div>
          </div>
        ) : null}

        {/* Курси доллар + «Пур аз ALU $» */}
        <div className="mt-4 space-y-3 border-t pt-4" style={{ borderColor: "var(--ad-border)" }}>
          <Field
            label={`${t("fillRate")} (TJS)`}
            hint={`${t("costLabel")} = ALU $ × ${t("fillRate").toLowerCase()}`}
          >
            <Input
              id="alu-rate"
              type="number"
              inputMode="decimal"
              step="0.01"
              min={0.01}
              max={10000}
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              placeholder="11"
            />
          </Field>
          <Button
            type="button"
            variant="primary"
            icon={DollarSign}
            loading={syncBusy}
            disabled={rate === ""}
            onClick={() => void doSync()}
            className="w-full"
          >
            {t("fillAluCosts")}
          </Button>
        </div>

        {msg && (
          <div className="mt-3">
            <OkNote>
              <span className="inline-flex items-center gap-2">
                <Ic icon={CircleCheck} />
                {msg}
              </span>
            </OkNote>
          </div>
        )}
      </SectionCard>

      {/* Фоида/зарари бозиҳои ALU */}
      <SectionCard
        icon={ADMIN_ICONS.profit}
        title={t("aluSummary")}
        action={
          <IconButton
            icon={ADMIN_ICONS.sync}
            label={t("flSync")}
            onClick={() => void loadSummary()}
            disabled={sumBusy}
          />
        }
      >
        {notSynced && (
          <div
            className="mb-3 flex items-center gap-2 rounded-[14px] px-3 py-2 text-sm"
            style={{ background: "var(--ad-warning-soft)", color: "var(--ad-text)" }}
          >
            <Ic icon={TriangleAlert} /> {t("aluNotSynced")}
          </div>
        )}

        {totals ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label={t("sellLabel")} value={fmt(totals.sell_tjs)} />
            <Stat label={t("costLabel")} value={fmt(totals.cost_tjs)} />
            <Stat
              label={t("aluProfit")}
              value={signed(totals.profit_tjs)}
              style={profitStyle(totals.profit_tjs)}
            />
            <Stat
              label={t("aluMargin")}
              value={`${signed(totals.margin)}%`}
              style={profitStyle(totals.profit_tjs)}
            />
          </div>
        ) : sumBusy ? (
          <SkeletonCards count={4} />
        ) : null}

        {/* Ҷадвали бозӣ: зарардор (сурх) → фоидакун (сабз); клик = зинда */}
        {sum && sum.games.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr
                  className="border-b text-left"
                  style={{
                    borderColor: "var(--ad-border)",
                    color: "var(--ad-muted)",
                  }}
                >
                  <th className="py-2 pr-3 text-xs font-semibold">{t("game")}</th>
                  <th className="py-2 pr-3 text-right text-xs font-semibold">
                    {t("product")}
                  </th>
                  <th className="py-2 pr-3 text-right text-xs font-semibold">
                    {t("sellLabel")}
                  </th>
                  <th className="py-2 pr-3 text-right text-xs font-semibold">
                    {t("costLabel")}
                  </th>
                  <th className="py-2 pr-3 text-right text-xs font-semibold">
                    {t("aluProfit")}
                  </th>
                  <th className="py-2 text-right text-xs font-semibold">
                    {t("aluMargin")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {sum.games.map((g) => (
                  <tr
                    key={g.slug}
                    onClick={() => pickGame(g.slug)}
                    className="cursor-pointer border-b transition-colors hover:bg-slate-50"
                    style={{
                      borderColor: "var(--ad-border)",
                      background:
                        selGame === g.slug ? "var(--ad-press)" : undefined,
                    }}
                  >
                    <td className="py-2 pr-3">
                      <span
                        className="inline-flex items-center gap-1 font-medium"
                        style={{ color: "var(--ad-text)" }}
                      >
                        <Ic icon={ChevronRight} size="xs" />
                        {g.name}
                      </span>
                    </td>
                    <td
                      className="py-2 pr-3 text-right tabular-nums"
                      style={{ color: "var(--ad-muted)" }}
                    >
                      {g.products}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {fmt(g.sell_tjs)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {fmt(g.cost_tjs)}
                    </td>
                    <td
                      className="py-2 pr-3 text-right font-semibold tabular-nums"
                      style={profitStyle(g.profit_tjs)}
                    >
                      {signed(g.profit_tjs)}
                    </td>
                    <td
                      className="py-2 text-right tabular-nums"
                      style={profitStyle(g.profit_tjs)}
                    >
                      {signed(g.margin)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : sum ? (
          <div className="mt-4">
            <EmptyState title={t("notFound")} />
          </div>
        ) : null}
      </SectionCard>

      {/* Нархи зиндаи ALU ($) — як бозӣ */}
      <SectionCard icon={ADMIN_ICONS.alu} title={t("aluLive")}>
        <Select
          value={selGame}
          onChange={(e) => pickGame(e.target.value)}
          aria-label={t("aluPickGame")}
          className="mb-3 w-full"
        >
          <option value="">{t("aluPickGame")}</option>
          {sum?.games.map((g) => (
            <option key={g.slug} value={g.slug}>
              {g.name}
            </option>
          ))}
        </Select>

        {priceBusy ? (
          <SkeletonCards count={4} />
        ) : prices ? (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label={t("sellLabel")} value={fmt(prices.totals.sell_tjs)} />
              <Stat label={t("costLabel")} value={fmt(prices.totals.cost_tjs)} />
              <Stat
                label={t("aluProfit")}
                value={signed(prices.totals.profit_tjs)}
                style={profitStyle(prices.totals.profit_tjs)}
              />
              <Stat
                label={t("aluMargin")}
                value={`${signed(prices.totals.margin)}%`}
                style={profitStyle(prices.totals.profit_tjs)}
              />
            </div>

            {prices.rows.length === 0 ? (
              <div className="mt-4">
                <EmptyState title={t("notFound")} />
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr
                      className="border-b text-left"
                      style={{
                        borderColor: "var(--ad-border)",
                        color: "var(--ad-muted)",
                      }}
                    >
                      <th className="py-2 pr-3 text-xs font-semibold">
                        {t("product")}
                      </th>
                      <th className="py-2 pr-3 text-right text-xs font-semibold">
                        {t("aluOurPrice")}
                      </th>
                      <th className="py-2 pr-3 text-right text-xs font-semibold">
                        {t("aluAluPrice")}
                      </th>
                      <th className="py-2 pr-3 text-right text-xs font-semibold">
                        {t("costLabel")}
                      </th>
                      <th className="py-2 pr-3 text-right text-xs font-semibold">
                        {t("aluProfit")}
                      </th>
                      <th className="py-2 text-right text-xs font-semibold">
                        {t("aluMargin")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {prices.rows.map((r) => (
                      <tr
                        key={r.sku}
                        className="border-b"
                        style={{ borderColor: "var(--ad-border)" }}
                      >
                        <td className="py-2 pr-3">
                          <div
                            className="break-words font-medium"
                            style={{ color: "var(--ad-text)" }}
                          >
                            {r.name}
                          </div>
                          <div
                            className="break-words text-xs tabular-nums"
                            style={{ color: "var(--ad-muted)" }}
                          >
                            {r.sku}
                          </div>
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">
                          {fmt(r.price_tjs)}
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">
                          {r.alu_usd === null ? (
                            <span
                              className="text-xs"
                              style={{ color: "var(--ad-warning)" }}
                            >
                              {t("aluNotInAlu")}
                            </span>
                          ) : (
                            `$${fmt(r.alu_usd)}`
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">
                          {fmt(r.cost_tjs)}
                        </td>
                        <td
                          className="py-2 pr-3 text-right font-semibold tabular-nums"
                          style={profitStyle(r.profit_tjs)}
                        >
                          {signed(r.profit_tjs)}
                        </td>
                        <td
                          className="py-2 text-right tabular-nums"
                          style={profitStyle(r.profit_tjs)}
                        >
                          {r.margin === null ? "—" : `${signed(r.margin)}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          !priceBusy && (
            <div
              className="mt-3 text-sm"
              style={{ color: "var(--ad-muted)" }}
            >
              {t("aluPickGame")}
            </div>
          )
        )}
      </SectionCard>
    </div>
  );
}
