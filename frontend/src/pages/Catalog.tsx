import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Lock, ShieldCheck } from "lucide-react";

import { useApp } from "../context/AppContext";
import StickyHeader from "../components/StickyHeader";
import { Copy } from "../components/ui/micro";

import rawCatalog from "../catalog/catalog.json";

/**
 * 📚 Саҳифаи `/catalog` — «Каталоги бозиҳо / Dev Docs».
 *
 * · Маълумот ТАНҲО аз як файл меояд: `src/catalog/catalog.json`
 *   (ҳамон маълумоте, ки `docs/GAME_CATALOG.md`-ро низ месозад).
 * · Lazy-loaded (дар `App.tsx` бо `React.lazy`) → ба бандли асосӣ ворид
 *   намешавад.
 * · Mobile-first: табҳои уфуқӣ + кортҳои стекшуда (ҷадвал дар 320px
 *   намебурад → ҳар сатр = як корт).
 * · 📋 Тугмаи нусхабардорӣ дар канори ҲАР як ID, CSS-класс ва мисол.
 * · 🔒 Дар production танҳо барои админ (пешфарз); дар `vite dev` кушода
 *   ё бо `VITE_CATALOG_ACCESS=public`.
 *
 * Public info only — no secrets/tokens/admin internals in `catalog.json`.
 */

type Mark = { n: number; name: string; cls: string; source: string; api: string };

type Shot = {
  state: string;
  title: string;
  titleEn: string;
  file: string;
  stateKey: string;
  marks: Mark[];
};

type Game = {
  id: string;
  name: string;
  nameEn: string;
  route: string;
  routeNote: string;
  files: string[];
  screenshots: Shot[];
  endpoints: string[];
  rules: string[];
};

/** 🛒 Бозии мағоза барои донат — саҳифаи харид `/game/<slug>` (на мини-бозӣ). */
type ShopGame = {
  id: number;
  slug: string;
  name: string;
  emoji: string;
  route: string;
  currency: string;
  currencyEn: string;
  requiresPlayerId: boolean;
  playerIdLabel: string;
  minPriceTjs: string;
  productsCount: number;
  image: string;
  imagePad: number;
};

type IdGroup = { code: string; name: string; nameEn: string; count: number };
type IdRow = { code: string; group: string; name: string; example: string; source: string };

type Endpoint = {
  method: string;
  path: string;
  game: string;
  auth: boolean;
  limit?: string | null;
  summary: string;
  summaryEn: string;
  requests?: Record<string, unknown>;
  pathParams?: Record<string, unknown>;
  response?: unknown;
  errors?: string[];
};

type CatalogData = {
  meta: {
    title: string;
    titleTj: string;
    generated: string;
    branch: string;
    totals: {
      games: number;
      shopGames: number;
      idKinds: number;
      idGroups: number;
      screenshots: number;
      endpoints: number;
    };
    note: string;
    idKindsNote: string;
    shopNote: string;
    shopNoteEn: string;
    shopEndpoint: string;
  };
  access: { default: string; env: string; note: string };
  games: Game[];
  shopGames: ShopGame[];
  idGroups: IdGroup[];
  idKinds: IdRow[];
  endpoints: Endpoint[];
};

const CATALOG = rawCatalog as unknown as CatalogData;

type Tab = "games" | "shots" | "api" | "ids";

/* ─────────────────────────── micro-widgets ─────────────────────────── */

/** 📋 Тугмаи нусхабардорӣ — дар канори ҳар ID / класс / мисол. */
function Clip({ text, long = false }: { text: string; long?: boolean }) {
  return (
    <Copy
      text={text}
      label="⧉ Copy"
      copiedLabel="✓ Copied"
      className={long ? "cat-copy cat-copy-lg" : "cat-copy"}
    />
  );
}

/** 🧾 Блоки JSON бо тугмаи нусхабардорӣ (миёна + пурра). */
function JsonBlock({ label, value }: { label: string; value: unknown }) {
  const text = JSON.stringify(value, null, 2);
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
          {label}
        </span>
        <Clip text={text} long />
      </div>
      <pre className="mt-1.5 max-h-56 overflow-auto rounded-xl border border-slate-200 bg-slate-100 p-3 font-mono text-[11px] leading-relaxed text-slate-800">
        {text}
      </pre>
    </div>
  );
}

/** 🏷️ Бейҷи умумӣ (rang аз берун дода мешавад). */
function Tag({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`badge ${className}`}>{children}</span>;
}

function SectionTitle({ tj, en, n }: { tj: string; en: string; n?: number }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <h2 className="text-lg font-black text-slate-900 sm:text-xl">{tj}</h2>
      <span className="text-xs font-semibold text-slate-400">{en}</span>
      {typeof n === "number" && (
        <span className="ml-auto text-xs font-bold text-slate-400">{n}</span>
      )}
    </div>
  );
}

/* ─────────────────────────── locked screen ─────────────────────────── */

function Locked({ needLogin }: { needLogin: boolean }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
        <Lock size={24} aria-hidden />
      </div>
      <h1 className="text-lg font-black text-slate-900">
        Дастрасӣ маҳдуд / Access restricted
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Ин саҳифаи ҳуҷҷатӣ дар <b>production</b> танҳо барои ҳисоби{" "}
        <b>админ</b> аст (пешфарз: <code className="font-mono">admin</code>).
      </p>
      <p className="mt-1 text-xs text-slate-500">
        Admin-only in production · open in dev or with{" "}
        <code className="font-mono">VITE_CATALOG_ACCESS=public</code>
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link to="/home" className="btn btn-primary text-sm">
          Ба саҳифаи асосӣ
        </Link>
        {needLogin && (
          <Link to="/login" className="btn btn-ghost text-sm">
            Вуруд / Login
          </Link>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────── the page ───────────────────────────── */

export default function Catalog() {
  const { user, authReady } = useApp();
  const [tab, setTab] = useState<Tab>("games");
  const [group, setGroup] = useState<string>("ALL");

  const shotCount = CATALOG.meta.totals.screenshots;

  const rows = useMemo(
    () =>
      group === "ALL"
        ? CATALOG.idKinds
        : CATALOG.idKinds.filter((r) => r.group === group),
    [group],
  );

  useEffect(() => {
    const prev = document.title;
    document.title = "Каталоги бозиҳо — donatshop";
    return () => {
      document.title = prev;
    };
  }, []);

  /* 🔒 Access: config flag / dev / admin — default = admin only. */
  const publicAccess = import.meta.env.VITE_CATALOG_ACCESS === "public";
  const devAccess = !import.meta.env.PROD;
  const adminOk = user?.is_admin === true;
  if (!publicAccess && !devAccess && !adminOk) {
    // Ҳанӯз /me накомада → интизор, то админ «қулф»-и бардурӯг набинад.
    if (!authReady) {
      return (
        <div className="pb-24 pt-28 text-center text-sm text-slate-500">
          …
        </div>
      );
    }
    return <Locked needLogin={!user} />;
  }

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "games", label: "Бозиҳо", count: CATALOG.meta.totals.games },
    { id: "shots", label: "Скриншотҳо", count: shotCount },
    { id: "api", label: "API", count: CATALOG.meta.totals.endpoints },
    { id: "ids", label: "IDҳо", count: CATALOG.meta.totals.idKinds },
  ];

  return (
    <div className="pb-[calc(84px+env(safe-area-inset-bottom))] md:pb-16">
      <StickyHeader title="Каталоги бозиҳо" />

      <div className="mx-auto max-w-6xl px-4 pt-[calc(64px_+_env(safe-area-inset-top,0px))] pb-5 sm:pb-8 md:pt-8">
        {/* ── Сарлавҳа ── */}
        <div className="mb-4 hidden items-center gap-2.5 md:flex">
          <ShieldCheck size={22} className="text-brand-600" aria-hidden />
          <h1 className="text-xl font-black sm:text-2xl">
            Каталоги бозиҳо / Game Catalog
          </h1>
        </div>

        <div className="card mb-4 p-4 sm:p-5">
          <div className="flex flex-wrap gap-1.5">
            <Tag className="bg-brand-50 text-brand-700">
              🎮 {CATALOG.meta.totals.games} бозӣ
            </Tag>
            <Tag className="bg-amber-50 text-amber-700">
              🛒 {CATALOG.meta.totals.shopGames} бозии мағоза
            </Tag>
            <Tag className="bg-emerald-50 text-emerald-700">
              📸 {shotCount} скриншот
            </Tag>
            <Tag className="bg-sky-50 text-sky-700">🔌 {CATALOG.meta.totals.endpoints} endpoint</Tag>
            <Tag className="bg-indigo-50 text-indigo-700">
              🏷️ {CATALOG.meta.totals.idKinds} ID ({CATALOG.meta.totals.idGroups} гурӯҳ)
            </Tag>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            {CATALOG.meta.note}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Generated {CATALOG.meta.generated} · branch{" "}
            <code className="font-mono">{CATALOG.meta.branch}</code> · source{" "}
            <code className="font-mono">src/catalog/catalog.json</code>
          </p>
        </div>

        {/* ── Табҳо ── */}
        <nav className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
          {tabs.map((tb) => (
            <button
              key={tb.id}
              type="button"
              onClick={() => setTab(tb.id)}
              aria-pressed={tab === tb.id}
              className={
                tab === tb.id
                  ? "btn btn-primary shrink-0 text-sm"
                  : "btn btn-ghost shrink-0 text-sm"
              }
            >
              {tb.label}
              <span className="text-[11px] opacity-70">{tb.count}</span>
            </button>
          ))}
        </nav>

        {/* ── 1️⃣ Бозиҳо ── */}
        {tab === "games" && (
          <div className="space-y-4">
            {CATALOG.games.map((g) => (
              <section key={g.id} className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-black text-slate-900">{g.name}</h2>
                  <span className="text-xs font-semibold text-slate-400">{g.nameEn}</span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <code className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-[13px] font-bold text-slate-800">
                    {g.route}
                  </code>
                  <Clip text={g.route} />
                </div>
                <p className="mt-1.5 text-xs text-slate-500">{g.routeNote}</p>

                <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Endpointҳо
                </p>
                <ul className="mt-1.5 space-y-1.5">
                  {g.endpoints.map((e) => (
                    <li key={e} className="flex flex-wrap items-center gap-2">
                      <code className="font-mono text-[12px] text-slate-700">{e}</code>
                      <Clip text={e} />
                    </li>
                  ))}
                </ul>

                <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Файлҳо
                </p>
                <ul className="mt-1.5 space-y-1.5">
                  {g.files.map((f) => (
                    <li key={f} className="flex flex-wrap items-center gap-2">
                      <code className="min-w-0 break-all font-mono text-[12px] text-slate-600">
                        {f}
                      </code>
                      <Clip text={f} />
                    </li>
                  ))}
                </ul>

                <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Қоидаҳо
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {g.rules.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </section>
            ))}

            {/* ── 🛒 Бозиҳои мағоза (донат) ── */}
            <section className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-black text-slate-900">
                  Бозиҳои мағоза (донат)
                </h2>
                <span className="text-xs font-semibold text-slate-400">
                  Shop games (donation)
                </span>
                <Tag className="bg-amber-50 text-amber-700">
                  🛒 {CATALOG.shopGames.length}
                </Tag>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                {CATALOG.meta.shopNote}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                {CATALOG.meta.shopNoteEn}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <code className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-[13px] font-bold text-slate-800">
                  {CATALOG.meta.shopEndpoint}
                </code>
                <Clip text={CATALOG.meta.shopEndpoint} />
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {CATALOG.shopGames.map((s) => (
                  <article
                    key={s.slug}
                    className="rounded-2xl border border-slate-200 bg-white p-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <img
                        src={s.image}
                        alt=""
                        loading="lazy"
                        width={44}
                        height={44}
                        className="h-11 w-11 shrink-0 rounded-xl object-cover"
                        style={
                          s.imagePad
                            ? { padding: `${s.imagePad / 4}px` }
                            : undefined
                        }
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-black text-slate-900">
                          {s.emoji} {s.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {s.currency}
                          {s.currencyEn !== s.currency
                            ? ` · ${s.currencyEn}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <code className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-[12px] font-bold text-slate-800">
                        {s.route}
                      </code>
                      <Clip text={s.route} />
                    </div>

                    <dl className="mt-2.5 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                      <dt className="text-slate-400">min (TJS)</dt>
                      <dd className="text-right font-mono font-bold text-slate-700">
                        {s.minPriceTjs}
                      </dd>
                      <dt className="text-slate-400">products</dt>
                      <dd className="text-right font-mono font-bold text-slate-700">
                        {s.productsCount}
                      </dd>
                      <dt className="text-slate-400">player id</dt>
                      <dd className="text-right font-bold text-slate-700">
                        {s.requiresPlayerId ? s.playerIdLabel : "—"}
                      </dd>
                      <dt className="text-slate-400">slug</dt>
                      <dd className="flex justify-end gap-1">
                        <code className="font-mono text-slate-700">
                          {s.slug}
                        </code>
                        <Clip text={s.slug} />
                      </dd>
                    </dl>
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ── 2️⃣ Скриншотҳо ── */}
        {tab === "shots" && (
          <div className="space-y-6">
            {CATALOG.games.map((g) => (
              <section key={g.id}>
                <SectionTitle tj={g.name} en={g.nameEn} n={g.screenshots.length} />
                <div className="space-y-4">
                  {g.screenshots.map((s) => (
                    <article key={s.stateKey} className="card p-3 sm:p-4">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-black text-slate-900">{s.title}</h3>
                        <span className="text-[11px] font-semibold text-slate-400">
                          {s.titleEn}
                        </span>
                        <code className="ml-auto font-mono text-[11px] text-slate-500">
                          {s.stateKey}
                        </code>
                      </div>

                      <img
                        src={s.file}
                        alt={`${g.name} — ${s.title}`}
                        loading="lazy"
                        decoding="async"
                        className="w-full rounded-xl border border-slate-200"
                      />

                      <p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Легенда / Legend ({s.marks.length})
                      </p>
                      <ul className="mt-2 space-y-2">
                        {s.marks.map((m) => (
                          <li
                            key={`${s.stateKey}-${m.n}`}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                          >
                            <div className="flex items-start gap-2">
                              <span className="badge mt-0.5 shrink-0 bg-brand-600 text-white">
                                {m.n}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[13px] font-bold leading-snug text-slate-900">
                                  {m.name}
                                </p>
                                {m.cls && (
                                  <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                    <code className="break-all font-mono text-[11px] text-slate-600">
                                      {m.cls}
                                    </code>
                                    <Clip text={m.cls} />
                                  </p>
                                )}
                                {m.source && (
                                  <p className="mt-1 flex flex-wrap items-center gap-1.5">
                                    <span className="text-[11px] text-slate-400">source:</span>
                                    <code className="break-all font-mono text-[11px] text-slate-600">
                                      {m.source}
                                    </code>
                                    <Clip text={m.source} />
                                  </p>
                                )}
                                {m.api && m.api !== "—" && (
                                  <p className="mt-1 flex flex-wrap items-center gap-1.5">
                                    <span className="text-[11px] text-slate-400">api:</span>
                                    <code className="break-all font-mono text-[11px] text-slate-600">
                                      {m.api}
                                    </code>
                                    <Clip text={m.api} />
                                  </p>
                                )}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {/* ── 3️⃣ API ── */}
        {tab === "api" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-amber-50 p-3 text-[12px] leading-relaxed text-amber-900">
              Swagger: <code className="font-mono">/api/docs</code> · OpenAPI:{" "}
              <code className="font-mono">/api/openapi.json</code> — маҳфуз бо{" "}
              <code className="font-mono">DOCS_ACCESS=admin</code> (пешфарз): бо{" "}
              <code className="font-mono">{"?docs_token=<DOCS_TOKEN>"}</code> ё
              Bearer-и админ кушода мешавад.
            </div>

            {CATALOG.endpoints.map((ep) => (
              <section key={`${ep.method} ${ep.path}`} className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={
                      ep.method === "GET"
                        ? "badge bg-emerald-100 text-emerald-800"
                        : "badge bg-brand-100 text-brand-800"
                    }
                  >
                    {ep.method}
                  </span>
                  <code className="min-w-0 break-all font-mono text-[13px] font-bold text-slate-900">
                    {ep.path}
                  </code>
                  <span className="ml-auto">
                    <Clip text={`${ep.method} ${ep.path}`} />
                  </span>
                </div>

                <p className="mt-2 text-sm font-semibold text-slate-800">{ep.summary}</p>
                <p className="text-xs text-slate-500">{ep.summaryEn}</p>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Tag className={ep.auth ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-700"}>
                    {ep.auth ? "🔒 Bearer-токен" : "🌐 оммавӣ"}
                  </Tag>
                  {ep.limit && <Tag className="bg-amber-50 text-amber-700">⏱ {ep.limit}</Tag>}
                  {ep.game !== "shared" && (
                    <Tag className="bg-sky-50 text-sky-700">{ep.game}</Tag>
                  )}
                </div>

                {ep.pathParams && <JsonBlock label="Path params" value={ep.pathParams} />}

                {ep.requests &&
                  Object.entries(ep.requests).map(([label, val]) => (
                    <JsonBlock key={label} label={`Request — ${label}`} value={val} />
                  ))}

                {ep.response !== undefined && ep.response !== null && (
                  <JsonBlock label="Response" value={ep.response} />
                )}

                {ep.errors && ep.errors.length > 0 && (
                  <p className="mt-3 text-[12px] text-slate-500">
                    Хатогиҳо:{" "}
                    {ep.errors.map((e, i) => (
                      <span key={e}>
                        <code className="font-mono">{e}</code>
                        {i < ep.errors!.length - 1 ? " · " : ""}
                      </span>
                    ))}
                  </p>
                )}
              </section>
            ))}
          </div>
        )}

        {/* ── 4️⃣ IDҳо ── */}
        {tab === "ids" && (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {CATALOG.meta.idKindsNote}
            </p>

            <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
              <button
                type="button"
                onClick={() => setGroup("ALL")}
                aria-pressed={group === "ALL"}
                className={
                  group === "ALL"
                    ? "btn btn-primary shrink-0 px-3 py-1.5 text-xs"
                    : "btn btn-ghost shrink-0 px-3 py-1.5 text-xs"
                }
              >
                Ҳама <span className="opacity-70">{CATALOG.idKinds.length}</span>
              </button>
              {CATALOG.idGroups.map((g) => (
                <button
                  key={g.code}
                  type="button"
                  onClick={() => setGroup(g.code)}
                  aria-pressed={group === g.code}
                  title={`${g.name} / ${g.nameEn}`}
                  className={
                    group === g.code
                      ? "btn btn-primary shrink-0 px-3 py-1.5 text-xs"
                      : "btn btn-ghost shrink-0 px-3 py-1.5 text-xs"
                  }
                >
                  {g.code} <span className="opacity-70">{g.count}</span>
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {rows.map((r, i) => {
                const head =
                  group === "ALL" && (i === 0 || rows[i - 1].group !== r.group);
                const grp = CATALOG.idGroups.find((x) => x.code === r.group);
                return (
                  <div key={r.code}>
                    {head && grp && (
                      <p
                        className={`mb-2 text-[12px] font-black text-slate-500 ${
                          i === 0 ? "mt-0" : "mt-5"
                        }`}
                      >
                        {grp.code} — {grp.name}{" "}
                        <span className="font-semibold text-slate-400">({grp.count})</span>
                      </p>
                    )}
                    <div className="card p-3">
                      <div className="flex items-start gap-2">
                        <span className="badge mt-0.5 shrink-0 bg-indigo-50 text-indigo-800">
                          {r.code}
                        </span>
                        <p className="min-w-0 flex-1 text-[13px] font-semibold leading-snug text-slate-800">
                          {r.name}
                        </p>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <code className="break-all rounded-lg bg-slate-100 px-2 py-1 font-mono text-[12px] font-bold text-slate-800">
                          {r.example}
                        </code>
                        <Clip text={r.example} />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <code className="min-w-0 break-all font-mono text-[11px] text-slate-400">
                          {r.source}
                        </code>
                        <Clip text={r.source} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
