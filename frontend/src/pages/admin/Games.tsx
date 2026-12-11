import { useEffect, useMemo, useState } from "react";
import { EyeOff, Gamepad2, Loader2, Power } from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import type { Game } from "../../types";
import {
  EmptyState,
  SearchInput,
  SectionCard,
  SkeletonRows,
  Toggle,
} from "../../components/admin/Primitives";
import { ADMIN_ICONS } from "../../components/admin/icons";
import { GameIcon } from "../../components/admin/GameIcon";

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
        if (alive) setError("Рӯйхати бозиҳо бор нашудааст");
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
      setError(`«${g.name}» наҷот дода нашуд — такрор кунед`);
    } finally {
      setSaving("");
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard icon={ADMIN_ICONS.games} title="Бозиҳо" count={games.length}>
        <p className="mb-3 text-xs" style={{ color: "var(--ad-muted)" }}>
          Ҳар бозӣ як тугма дорад. <b>Хомӯш</b> → аз саҳифаи асосӣ ва рӯйхати
          харидор <b>пинҳон</b> мешавад, вале нархҳо ва маҳсулоташ мемонад →
          бозгаштан танҳо як тугма.
        </p>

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
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="ad-pill ad-pill--green">Фаъол: {activeCount}</span>
          <span className="ad-pill">Пинҳон: {hiddenCount}</span>
          <span className="ad-pill ad-pill--blue">Ҳама: {games.length}</span>
        </div>

        {/* 🔍 ҿӯҷӯ + филтри пинҳоншудаҳо — лабел ҲЕҶ ГОҲ ба икона намерасад */}
        <div className="sticky top-0 z-10 -mx-1 mb-3 space-y-2 bg-[var(--ad-surface)] px-1 pb-2">
          <SearchInput
            value={q}
            onChange={setQ}
            placeholder="ҿӯҷӯ бо ном ё slug…"
            ariaLabel="ҿӯҷӯ бо ном ё slug"
          />
          <button
            type="button"
            onClick={() => setOnlyHidden((v) => !v)}
            aria-pressed={onlyHidden}
            className="ad-chip"
          >
            <EyeOff size={16} aria-hidden /> Танҳо пинҳоншудаҳо
          </button>
        </div>

        {loading ? (
          <SkeletonRows count={4} />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={Gamepad2}
            title="Бозӣ ёфт нашуд."
            hint="Ҷустуҷӯро тағир диҳед ё филтрро пак кунед."
          />
        ) : (
          <div className="ad-section">
            {visible.map((g) => {
              const on = g.is_active !== false;
              const busy = saving === g.slug;
              return (
                <div
                  key={g.slug}
                  className="ad-row"
                  onClick={() => void toggle(g)}
                  role="button"
                  tabIndex={0}
                  aria-label={`${g.name}: ${on ? "фаъол" : "хомӯш"}`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void toggle(g);
                    }
                  }}
                  style={{ opacity: saving && !busy ? 0.6 : 1 }}
                >
                  {/* 🖼️ <GameIcon>: логотипи воқеӣ → фолбэки ҳарф; ҲЕҶ emoji */}
                  <GameIcon game={g} size={40} />

                  <span className="ad-row__main">
                    <span
                      className="ad-row__title"
                      style={{
                        color: on ? "var(--ad-text)" : "var(--ad-muted)",
                        textDecoration: on ? "none" : "line-through",
                      }}
                    >
                      {g.name}
                    </span>
                    <span className="ad-row__sub block">/{g.slug}</span>
                  </span>

                  <span className="ad-row__trail">
                    {busy && <Loader2 size={14} className="animate-spin" aria-hidden />}
                    {/* 🎚️ Оф/ON як хел дар ҳама экранҳо; клик рости сатр баъд мерасад */}
                    <span
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <Toggle
                        checked={on}
                        onChange={() => void toggle(g)}
                        disabled={!!saving}
                        label={`${g.name}: ${on ? "фаъол" : "хомӯш"}`}
                      />
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {hiddenCount > 0 && (
        <SectionCard icon={Power} title={`Пинҳоншудаҳо (${hiddenCount})`}>
          <p className="mb-3 text-xs" style={{ color: "var(--ad-muted)" }}>
            Инҳо ҳоло дар сайт нестанд. Баргардонидан = тугмаи ҳамон сатрро
            боз фаъол кунед.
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
