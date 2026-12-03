import { useEffect, useMemo, useState } from "react";
import { Gamepad2, Loader2, Search, EyeOff, Power } from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import type { Game } from "../../types";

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
      <section className="card p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-1">
          <Gamepad2 className="w-5 h-5 text-brand-600" aria-hidden />
          <h2 className="text-lg font-extrabold text-slate-800">Бозиҳо</h2>
        </div>
        <p className="text-xs text-slate-500 mb-3">
          Ҳар бозӣ як тугма дорад. <b>Хомӯш</b> → аз саҳифаи асосӣ ва рӯйхати
          харидор <b>пинҳон</b> мешавад, вале нархҳо ва маҳсулоташ мемонад →
          бозгаштан танҳо як тугма.
        </p>

        {error && (
          <p className="text-sm font-bold text-rose-600 mb-3" role="alert">
            {error}
          </p>
        )}

        {/* 📊 Хулоса */}
        <div className="flex flex-wrap items-center gap-2 mb-3 text-xs font-bold">
          <span className="rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-1">
            Фаъол: {activeCount}
          </span>
          <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-1">
            Пинҳон: {hiddenCount}
          </span>
          <span className="rounded-full bg-slate-100 text-slate-500 px-2.5 py-1">
            Ҳама: {games.length}
          </span>
        </div>

        {/* 🔍 ҿӯҷӯ + филтри пинҳоншудаҳо */}
        <div className="flex flex-col sm:flex-row gap-2 mb-4">
          <label className="relative flex-1" htmlFor="games-q">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <input
              id="games-q"
              type="search"
              className="input w-full pl-9"
              placeholder="ҿӯҷӯ бо ном ё slug…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <button
            type="button"
            onClick={() => setOnlyHidden((v) => !v)}
            aria-pressed={onlyHidden}
            className={`inline-flex items-center justify-center gap-1.5 rounded-2xl border-2 px-3 py-2
                        text-xs font-extrabold transition ${
                          onlyHidden
                            ? "border-slate-800 bg-slate-800 text-white"
                            : "border-slate-200 bg-white text-slate-600"
                        }`}
          >
            <EyeOff className="w-4 h-4" aria-hidden /> Танҳо пинҳоншудаҳо
          </button>
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Боркунӣ…
          </div>
        )}

        {!loading && visible.length === 0 && (
          <p className="text-sm text-slate-500">Бозӣ ёфт нашуд.</p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {visible.map((g) => {
            const on = g.is_active !== false;
            const busy = saving === g.slug;
            return (
              <button
                key={g.slug}
                type="button"
                onClick={() => void toggle(g)}
                disabled={!!saving}
                role="switch"
                aria-checked={on}
                aria-label={`${g.name}: ${on ? "фаъол" : "хомӯш"}`}
                className={`flex items-center justify-between gap-3 rounded-2xl border-2 px-3 py-2.5
                            text-left transition active:scale-[0.99]
                            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400
                            disabled:opacity-60 ${
                              on
                                ? "border-emerald-300 bg-emerald-50"
                                : "border-slate-200 bg-slate-50"
                            }`}
              >
                <span className="min-w-0 flex items-center gap-2">
                  <span aria-hidden className="shrink-0 text-lg">
                    {g.emoji || "🎮"}
                  </span>
                  <span className="min-w-0">
                    <span
                      className={`block truncate text-sm font-extrabold ${
                        on ? "text-slate-800" : "text-slate-400 line-through"
                      }`}
                    >
                      {g.name}
                    </span>
                    <span className="block truncate text-[11px] text-slate-400">
                      /{g.slug}
                    </span>
                  </span>
                </span>

                {/* 🎚️ چап = ХОМӮШ, рост = ФАЪОЛ */}
                <span
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                    on ? "bg-emerald-600" : "bg-slate-300"
                  }`}
                  aria-hidden
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                      on ? "left-[22px]" : "left-0.5"
                    }`}
                  >
                    {busy && (
                      <Loader2 className="absolute inset-0 m-auto w-3 h-3 animate-spin text-emerald-600" />
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {hiddenCount > 0 && (
        <section className="card p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-2">
            <Power className="w-5 h-5 text-slate-500" aria-hidden />
            <h3 className="text-sm font-extrabold text-slate-700">
              Пинҳоншудаҳо ({hiddenCount})
            </h3>
          </div>
          <p className="text-xs text-slate-500 mb-3">
            Инҳо ҳоло дар сайт нестанд. Баргардонидан = тугмаи ҳамон сатрро
            боз фаъол кунед.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {games
              .filter((g) => g.is_active === false)
              .map((g) => (
                <span
                  key={g.slug}
                  className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-500"
                >
                  {g.emoji} {g.name}
                </span>
              ))}
          </div>
        </section>
      )}
    </div>
  );
}
