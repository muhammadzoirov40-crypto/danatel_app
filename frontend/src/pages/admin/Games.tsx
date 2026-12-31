import { useEffect, useMemo, useState } from "react";
import { Gamepad2, Power } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import type { Game } from "../../types";
import {
  EmptyState,
  SectionCard,
  SkeletonRows,
  SwitchRow,
} from "../../components/admin/Primitives";
import SearchInput from "../../components/admin/SearchInput";
import GameListItem from "../../components/admin/GameListItem";
import { ADMIN_ICONS } from "../../components/admin/icons";

/**
 * 🎮 БОЗИҲО — соҳиб 03.12.2026
 *
 * Ҳадаф: як тугма барои ҲАР бозӣ → «фаъол / хомӯш».
 *
 *   ХОМӮШ (is_active=false)
 *     · аз рӯйхати кушодаи `/api/games` меафтад  (сеткаи саҳифаи асосӣ)
 *     · саҳифаи худаш `/game/<slug>` → 404 мешавад
 *     · **маълумот, нархҳо ва маҳсулот ҷойгаҳ мемонад** → бозгаштан = як тугма
 *
 *   ФАЪОЛ (is_active=true) → бозӣ бармегардад, бе боргузории нав.
 *
 * Ин ҷо танҳо `is_active` иваз мешавад. Ҳеҷ `DELETE` нест — хатогӣ
 * баргардонидан осон аст.
 *
 * 🎨 ТАНҲО UI-и диданшаванда — мантиқ/API/state тағир наёфт.
 *    Ҳеҷ emoji — логотипи даврашудаи бозӣ ё геймпади нейтрал.
 */
export default function Games() {
  const { t } = useApp();
  const nav = useNavigate();
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  /** false = ҳама, true = танҳо пинҳоншудаҳо */
  const [onlyHidden, setOnlyHidden] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .adminGames()
      .then((d) => {
        if (alive) setGames(d);
      })
      .catch(() => {
        if (alive) setError(t("gamesLoadError"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return games.filter((g) => {
      if (onlyHidden && g.is_active !== false) return false;
      if (!needle) return true;
      return (
        g.name.toLowerCase().includes(needle) ||
        g.slug.toLowerCase().includes(needle) ||
        g.emoji.includes(needle)
      );
    });
  }, [games, q, onlyHidden]);

  const activeCount = games.filter((g) => g.is_active !== false).length;
  const hiddenCount = games.length - activeCount;

  /** 🔴 Хомӯш ↔ фаъол — оптимистӣ + бозгашт агар хатогӣ шуд. */
  const toggle = async (g: Game) => {
    if (saving) return;
    const next = g.is_active === false; // хомӯшбуда → фаъол, фаъол → хомӯш
    const prev = g.is_active !== false;
    setSaving(g.slug);
    setError("");
    // пеш аз ҷавоб иваз мекунем → посухи фаврӣ барои соҳиб
    setGames((v) => v.map((x) => (x.slug === g.slug ? { ...x, is_active: next } : x)));
    try {
      await api.updateGame(g.slug, { is_active: next });
    } catch {
      // баргардонидан
      setGames((v) => v.map((x) => (x.slug === g.slug ? { ...x, is_active: prev } : x)));
      setError(t("gamesSaveError").replace("{name}", g.name));
    } finally {
      setSaving("");
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard icon={ADMIN_ICONS.games} title={t("games")} count={loading ? undefined : games.length}>
        <p className="admin-simple-copy mb-3 text-xs" style={{ color: "var(--ad-muted)" }}>{t("gamesHint")}</p>

        {error && (
          <p
            className="mb-3 rounded-xl px-3 py-2 text-sm font-medium"
            style={{ background: "var(--ad-danger-soft)", color: "var(--ad-danger)" }}
            role="alert"
          >
            {error}
          </p>
        )}

        {/* 📊 Хулоса */}
        <div className="mb-3 flex flex-wrap items-center gap-2" aria-live="polite">
          {loading ? (
            <>
              <span className="ad-skel h-7 w-24" aria-label={t("loading")} />
              <span className="ad-skel h-7 w-24" aria-hidden="true" />
              <span className="ad-skel h-7 w-24" aria-hidden="true" />
            </>
          ) : (
            <>
              <span className="ad-pill ad-pill--green">{t("gamesActive")}: {activeCount}</span>
              <span className="ad-pill">{t("gamesHidden")}: {hiddenCount}</span>
              <span className="ad-pill ad-pill--blue">{t("gamesAll")}: {games.length}</span>
            </>
          )}
        </div>

        {/* 🔍 ҿӯҷӯ + филтри пинҳоншудаҳо — лабел ҲЕҶ ГОҲ ба икона намерасад */}
        <div className="sticky top-0 z-10 -mx-1 mb-3 space-y-2 bg-[var(--ad-surface)] px-1 pb-2">
          <SearchInput
            value={q}
            onChange={setQ}
            placeholder={t("gamesSearchPlaceholder")}
            ariaLabel={t("gamesSearchPlaceholder")}
            clearLabel={t("clear")}
          />
          <SwitchRow
            label={t("gamesOnlyHidden")}
            checked={onlyHidden}
            onChange={setOnlyHidden}
          />
        </div>

        {loading ? (
          <SkeletonRows count={4} />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={Gamepad2}
            title={t("gamesEmpty")}
            hint={t("gamesEmptyHint")}
          />
        ) : (
          <div className="ad-section">
            {visible.map((g) => (
              <GameListItem
                key={g.slug}
                game={g}
                busy={saving === g.slug}
                disabled={!!saving}
                onToggle={() => void toggle(g)}
                onOpen={() => nav(`/admin/games/${encodeURIComponent(g.slug)}`)}
                regionCount={g.regions_count ?? 0}
                activeLabel={t("flTgActive")}
                inactiveLabel={t("flTgInactive")}
              />
            ))}
          </div>
        )}
      </SectionCard>

      {hiddenCount > 0 && (
        <SectionCard icon={Power} title={t("gamesHiddenTitle").replace("{n}", String(hiddenCount))}>
          <p className="admin-simple-copy mb-3 text-xs" style={{ color: "var(--ad-muted)" }}>
            {t("gamesHiddenHint")}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {games
              .filter((g) => g.is_active === false)
              .map((g) => (
                <span key={g.slug} className="ad-pill">
                  {g.name}
                </span>
              ))}
          </div>
        </SectionCard>
      )}
    </div>
  );
}
