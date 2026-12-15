import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { Game } from "../../types";
import { translate } from "../../i18n";
import { GameIcon } from "./GameIcon";
import { SkeletonRows } from "./Primitives";

const t = (key: string) => translate("tj", key);
export default function DashboardDetails({ refreshKey }: { refreshKey?: number }) {
  const [balances, setBalances] = useState<{ name: string; value: string }[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    void Promise.allSettled([api.aluBalance(), api.flBalance(), api.games("tj")]).then(([alu, fireloot, catalog]) => {
      if (!alive) return;
      setBalances([alu, fireloot].map((result, i) => ({
        name: i === 0 ? "ALU" : "FireLoot",
        value: result.status === "fulfilled" && result.value.balance != null
          ? String(result.value.balance) + " " + result.value.currency : t("supplierUnavailable"),
      })));
      setError(catalog.status === "rejected");
      if (catalog.status === "fulfilled") setGames(catalog.value.filter(g => (g.delivered_count ?? 0) > 0).sort((a, b) => (b.delivered_count ?? 0) - (a.delivered_count ?? 0)).slice(0, 10));
      setLoading(false);
    });
    return () => { alive = false; };
  }, [refreshKey, retry]);
  return <div className="ad-dashboard-details">
    <section className="card p-4">
      <h2>{t("supplierBalances")}</h2>
      {loading ? <SkeletonRows count={2} /> : balances.map(b => <div className="ad-balance-row" key={b.name}><span>{b.name}</span><strong>{b.value}</strong></div>)}
    </section>
    <section className="card p-4">
      <h2>{t("gameRanking")}</h2>
      <p className="ad-caption">{t("gameRankingHint")}</p>
      {loading ? <SkeletonRows count={3} /> : error ? <p role="alert">{t("error")} <button className="btn" onClick={() => setRetry(n => n + 1)}>{t("retry")}</button></p> : games.length === 0 ? <p className="ad-caption">{t("rankingEmpty")}</p> : <ol>
        {games.map((game, index) => <li className="ad-ranking-row" key={game.id}><span>{index + 1}</span><GameIcon game={game} size={32} /><span className="ad-ranking-name">{game.name}</span><strong>{game.delivered_count}</strong></li>)}
      </ol>}
    </section>
  </div>;
}
