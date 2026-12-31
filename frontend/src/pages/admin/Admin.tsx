import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Home, Menu, MoreHorizontal, X, type LucideIcon } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { AdminLanguage, useApp } from "../../context/AppContext";
import "../../styles/admin-refresh.css";
import "../../styles/admin-unified.css";
import { Ic } from "../../components/Icons";
import SegmentedTabs from "../../components/admin/SegmentedTabs";
import { ADMIN_ICONS } from "../../components/admin/icons";
// Экранҳои админ ҷудогона бор мешаванд, то бандҳои калон ҳангоми кушодани /admin
// якбора ба браузер наоянд. Ҳар компонент default export дорад.
const Dashboard = lazy(() => import("./Dashboard"));
const Orders = lazy(() => import("./Orders"));
const Products = lazy(() => import("./Products"));
const Users = lazy(() => import("./Users"));
const Reviews = lazy(() => import("./Reviews"));
const Topups = lazy(() => import("./Topups"));
const Fireloot = lazy(() => import("./Fireloot"));
const Alu = lazy(() => import("./Alu"));
const Markup = lazy(() => import("./Markup"));
const Leakstudio = lazy(() => import("./Leakstudio"));
const Toplane = lazy(() => import("./Toplane"));
const SupplierOverview = lazy(() => import("./SupplierOverview"));
const Regions = lazy(() => import("./Regions"));
const Games = lazy(() => import("./Games"));
const AdminGameDetail = lazy(() => import("./GameDetail"));
const PenaltyAdmin = lazy(() => import("./PenaltyAdmin"));
const Security = lazy(() => import("./Security"));
import { useAdminLive, type LiveEvent } from "../../hooks/useAdminLive";
import { formatSmNumber } from "../../utils/money";
const BonusTiers = lazy(() => import("../../components/BonusTiers"));
const TopupBonusAdmin = lazy(() => import("../../components/TopupBonusAdmin"));
const Winter = lazy(() => import("./Winter"));
import { hideLegacyCatalogMenu } from "../../config/admin";
import { PTR_REFRESH_EVENT, type PtrRefreshDetail } from "../../components/pull/ptr";
import { AdminSimpleModeProvider, useAdminSimpleMode } from "../../components/admin/AdminSimpleMode";
import { MoreMenu } from "../../components/admin/Primitives";
import "../../styles/admin-simplify.css";

/** 🌐 Намоиши версияи ҷорӣ дар поёни панели идора */
const ADMIN_VERSION = "v16.0";

type Tab =
  | "dashboard"
  | "orders"
  | "products"
  | "games"
  | "users"
  | "reviews"
  | "topups"
  | "fireloot"
  | "alu"
  | "markup"
  | "leakstudio"
  | "toplane"
  | "supplier-all"
  | "regions"
  | "penalty"
  | "security"
  | "bonus"
  | "topupbonus"
  | "winter";

/**
 * 🧭 САРБАХШҲОИ ПАНЕЛ (талаби соҳиб 14.12.2026): 8 бахш равшан.
 * Ҳар бахш як ё якчанд ЗЕРБАХШ дорад — ҳамаи 16 экран ҳанӯз ҳастанд,
 * танҳо навигатсия содда карда шуд (бе гум шудани ҳеҷ функсия).
 */
type SectionId =
  | "dashboard"
  | "games"
  | "products"
  | "markup"
  | "orders"
  | "users"
  | "topups"
  | "reviews"
  | "supplier"
  | "settings";

function AdminTabSkeleton() {
  return (
    <div className="min-h-[360px] space-y-4" role="status" aria-label="Loading admin section">
      <span className="sr-only">Loading admin section</span>
      <div className="h-12 w-2/3 animate-pulse rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
      <div className="h-24 w-full animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="h-28 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
        ))}
      </div>
    </div>
  );
}

interface SectionDef {
  id: SectionId;
  label: string;
  icon: LucideIcon;
  group: string;
  /** Аввалин экран, ки ҳангоми воридшавӣ кушода мешавад */
  subs: { id: Tab; label: string }[];
}

/** Панели идора — танҳо бо вуруди админ */
export default function Admin() {
  return <AdminLanguage><AdminSimpleModeProvider><AdminContent /></AdminSimpleModeProvider></AdminLanguage>;
}

function AdminContent() {
  const { t, isAdmin } = useApp();
  const { simpleMode, setSimpleMode } = useAdminSimpleMode();
  const { slug: gameSlug } = useParams();
  const legacyCatalogHidden = hideLegacyCatalogMenu();
  const [tab, setTab] = useState<Tab>(() => gameSlug ? "games" : "dashboard");
  const [pendingTopups, setPendingTopups] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const nav = useNavigate();
  const menuRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!sidebarOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSidebarOpen(false);
      if (event.key === "Tab") {
        const items = panelRef.current?.querySelectorAll<HTMLButtonElement>("button");
        if (!items?.length) return;
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    const media = window.matchMedia("(min-width: 768px)");
    const resize = () => { if (media.matches) setSidebarOpen(false); };
    media.addEventListener("change", resize);
    document.addEventListener("keydown", close);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", close);
      media.removeEventListener("change", resize);
      menuRef.current?.focus();
    };
  }, [sidebarOpen]);

  // 💳 Баджи зиндаи дархостҳои pending — ҳар 20 сония нав мешавад
  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    const tick = async () => {
      try {
        const rows = await api.adminTopups("pending");
        if (alive) setPendingTopups(rows.length);
      } catch {
        /* навсозӣ ноком шуд — дархостҳо дар таб худашон нав мешаванд */
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 20000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [isAdmin]);

  // ── 📡 Зинда: WebSocket + fallback polling + огоҳиномаҳо ──
  const [liveEvent, setLiveEvent] = useState<LiveEvent | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleRefresh = useCallback(() => {
    setRefreshKey((n) => n + 1);
    if (!isAdmin) return;
    void api
      .adminTopups("pending")
      .then((rows) => setPendingTopups(rows.length))
      .catch(() => undefined);
  }, [isAdmin]);

  useEffect(() => {
    const onRefresh = (event: Event) => {
      const detail = (event as CustomEvent<PtrRefreshDetail>).detail;
      if (!detail || !isAdmin) return;
      detail.handled = true;
      detail.waiters.push(Promise.resolve(handleRefresh()));
    };
    window.addEventListener(PTR_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(PTR_REFRESH_EVENT, onRefresh);
  }, [handleRefresh, isAdmin]);

  const fill = (key: string, vars: Record<string, string | number>): string => {
    let out = t(key);
    Object.entries(vars).forEach(([k, v]) => {
      out = out.replace(`{${k}}`, String(v));
    });
    return out;
  };

  const handleEvent = (
    msg: { type: string; [key: string]: unknown },
    flash: (text: string) => void,
  ) => {
    setLiveEvent({ id: Date.now() + Math.random(), msg });
    if (msg.type === "purchase_new") {
      flash(
        fill("livePurchase", {
          name: String(msg.buyer ?? "Меҳмон"),
          product: String(msg.product ?? ""),
          amount: `${formatSmNumber(Number(msg.amount))} сомонӣ`,
        }),
      );
      handleRefresh();
    } else if (msg.type === "user_registered") {
      flash(fill("liveRegister", { name: String(msg.name ?? "") }));
      handleRefresh();
    } else if (msg.type === "balance_changed") {
      flash(fill("liveBalance", { name: `#${String(msg.user_id ?? "")}` }));
      handleRefresh();
    } else if (msg.type === "login_blocked") {
      flash(
        fill("liveBlock", {
          phone: String(msg.phone ?? ""),
          ip: String(msg.ip ?? "—"),
        }),
      );
    } else if (msg.type === "topup_updated") {
      handleRefresh();
    }
  };

  const { connected, toast } = useAdminLive(handleEvent, handleRefresh, isAdmin);

  if (!isAdmin) return <LoginGate />;

  /* 🎯 Ягона манбаи расмҳо: `components/admin/icons.ts` (Lucide, бе emoji) */
  const sections: SectionDef[] = ([
    { id: "dashboard", group: "Кор", label: t("dashboard"), icon: ADMIN_ICONS.dashboard,
      subs: [{ id: "dashboard", label: t("dashboard") }] },
    { id: "games", group: t("adminSectionGoods"), label: t("games"), icon: ADMIN_ICONS.games,
      subs: [{ id: "games", label: t("games") }] },
    { id: "products", group: "Каталог", label: t("adminSectionGoods"), icon: ADMIN_ICONS.prices,
      subs: [
        { id: "products", label: t("products") },
        { id: "regions", label: t("regions") },
      ] },
    { id: "markup", group: "Каталог", label: t("adminMarkup"), icon: ADMIN_ICONS.prices,
      subs: [{ id: "markup", label: t("adminMarkup") }] },
    { id: "orders", group: "Кор", label: t("orders"), icon: ADMIN_ICONS.orders,
      subs: [
        { id: "orders", label: t("orders") },
      ] },
    { id: "topups", group: "Кор", label: t("adminTopupRequests"), icon: ADMIN_ICONS.requests,
      subs: [{ id: "topups", label: t("adminTopupRequests") }] },
    { id: "reviews", group: "Одамон", label: t("reviews"), icon: ADMIN_ICONS.reviews,
      subs: [{ id: "reviews", label: t("reviews") }] },
    { id: "users", group: "Одамон", label: t("users"), icon: ADMIN_ICONS.users,
      subs: [{ id: "users", label: t("users") }] },
    { id: "supplier", group: "Система", label: t("adminSuppliers"), icon: ADMIN_ICONS.alu,
      subs: [
        { id: "supplier-all", label: "Ҳама" },
        { id: "alu", label: "ALU" },
        { id: "fireloot", label: "FireLoot" },
        { id: "leakstudio", label: "Leak Studio" },
        { id: "toplane", label: "Toplane B2B" },
      ] },
    { id: "settings", group: "Система", label: t("adminSectionSettings"), icon: ADMIN_ICONS.security,
      subs: [
        { id: "bonus", label: t("adminBonusTiers") },
        { id: "topupbonus", label: t("adminTopupBonus") },
        { id: "penalty", label: t("adminPenalty") },
        { id: "winter", label: "Зимняя тема" },
        { id: "security", label: t("security") },
      ] },
  ] as SectionDef[]).filter((section) => !legacyCatalogHidden || !["products", "markup"].includes(section.id));

  const current =
    sections.find((s) => s.subs.some((x) => x.id === tab)) ?? sections[0];
  const drawerSections = sections.filter(
    (section) => !["dashboard", "orders", "topups", "users"].includes(section.id),
  );

  const gotoSection = (id: SectionId) => {
    const s = sections.find((x) => x.id === id);
    if (!s) return;
    // Агар дар ҳамин бахш бошем — зербахши ҷорӣ мемонад
    if (!s.subs.some((x) => x.id === tab)) setTab(s.subs[0].id);
    setSidebarOpen(false);
  };

  const selectTab = (next: Tab) => {
    setTab(next);
    setSidebarOpen(false);
  };

  /** 🏠 Ба менюи асосӣ — пӯшидани sidebar + навигатсия ба `/` */
  const goHome = () => {
    setSidebarOpen(false);
    nav("/");
  };

  return (
    /* 📱 `-mb-20 md:mb-0` → padding-и `pb-20`-и main (ҷои navbar-и поёнӣ,
       ки дар /admin ПИНҲОН аст) — барқарории 80px дар мобилӣ. */
    <div className={`admin-panel ${simpleMode ? "admin-simple-mode" : "admin-legacy-mode"} mx-auto max-w-6xl px-4 pt-[calc(12px_+_env(safe-area-inset-top,0px))] pb-[calc(92px_+_env(safe-area-inset-bottom,0px))] md:mb-0 md:pb-6`}>
      {/* 📌 Сари саҳифаи ҲАМЕШАГӢ (талаби соҳиб 23.11.2026: «hama vaqt») */}
      <header className="ad-admin-header">
        <button ref={menuRef} type="button" className="ad-mobile-menu-button" onClick={() => setSidebarOpen(true)}
          aria-label={t("adminOpenMenu")} aria-expanded={sidebarOpen} aria-controls="admin-mobile-menu">
          <Menu aria-hidden="true" size={22} />
        </button>
        <h1>{t("adminPanel")}</h1>
        <span className={`admin-live ${connected ? "" : "admin-live--off"}`} role="status">
          <i className="admin-live-dot" aria-hidden="true" />
          {connected ? t("adminOnline") : t("adminOffline")}
        </span>
        <MoreMenu
          label="Танзимоти интерфейс"
          items={[{
            label: simpleMode ? "Интерфейси кӯҳна" : "Интерфейси сода",
            onSelect: () => setSimpleMode(!simpleMode),
          }]}
        />
      </header>
      {/* Десктоп sidebar; дар мобилӣ sidebar бо тугмаи болоӣ кушода мешавад. */}
      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        {/* 📚 Сайдбар — танҳо дар десктоп (≥768px) */}
        <nav
          className="ad-nav hidden md:flex md:w-56 md:shrink-0 md:sticky md:top-20"
          aria-label="Менюи панел"
        >
          {sections.map((s, index) => {
            const active = s.id === current.id;
            const Icon = s.icon;
            return (
              <div key={s.id}>
                {(index === 0 || sections[index - 1].group !== s.group) && <div className="ad-nav__group-title">{s.group}</div>}
                <button
                  type="button"
                  className="ad-nav__item"
                  aria-pressed={active}
                  onClick={() => {
                    gotoSection(s.id);
                  }}
                >
                  <Ic icon={Icon} size="sm" strokeWidth={2} className="shrink-0" />
                  <span className="ad-nav__label">{s.label}</span>
                  {s.id === "topups" && pendingTopups > 0 && (
                    <span className="ad-nav__count">
                      {pendingTopups > 99 ? "99+" : pendingTopups}
                    </span>
                  )}
                </button>

              </div>
            );
          })}
          {/* 🏠 Ба менюи асосӣ — тугмаи нав пас аз «Танзимот» */}
          <button type="button" className="ad-nav__item" onClick={goHome}>
            <Ic icon={Home} size="sm" strokeWidth={2} className="shrink-0" />
            <span className="ad-nav__label">{t("goHome")}</span>
          </button>
        </nav>

        <div className="ad-main min-w-0 flex-1">
          {current.subs.length > 1 && <SegmentedTabs items={current.subs} value={tab} onChange={selectTab} ariaLabel={t("adminSubsections")} />}
          <Suspense fallback={<AdminTabSkeleton />}>
            {tab === "dashboard" && <Dashboard live={liveEvent} refreshKey={refreshKey} onNavigate={selectTab} />}
            {tab === "orders" && <Orders live={liveEvent} refreshKey={refreshKey} />}
            {tab === "products" && <Products live={liveEvent} refreshKey={refreshKey} />}
            {tab === "games" && (gameSlug ? <AdminGameDetail /> : <Games />)}
            {tab === "users" && <Users live={liveEvent} refreshKey={refreshKey} />}
            {tab === "reviews" && <Reviews />}
            {tab === "topups" && <Topups live={liveEvent} refreshKey={refreshKey} />}
            {tab === "alu" && <><SupplierOverview provider="alu" /><Alu /></>}
            {tab === "markup" && <Markup />}
            {tab === "fireloot" && <><SupplierOverview provider="fireloot" /><Fireloot /></>}
            {tab === "leakstudio" && <><SupplierOverview provider="leakstudio" /><Leakstudio /></>}
            {tab === "toplane" && <><SupplierOverview provider="toplane" /><Toplane /></>}
            {tab === "supplier-all" && <SupplierOverview />}
            {tab === "regions" && <Regions />}
            {tab === "penalty" && <PenaltyAdmin />}
            {tab === "winter" && <Winter />}
            {tab === "security" && <Security live={liveEvent} refreshKey={refreshKey} />}
            {tab === "bonus" && <BonusTiers live={liveEvent} refreshKey={refreshKey} />}
            {tab === "topupbonus" && <TopupBonusAdmin live={liveEvent} refreshKey={refreshKey} />}
          </Suspense>
        </div>
      </div>

      {/* 🌐 Версияи насбшуда — барои тафтиши зуд дар браузер */}
      <p className="mt-6 text-center text-[10px] font-medium text-slate-400 dark:text-slate-500">
        {t("adminPanel")} · {ADMIN_VERSION}
      </p>

      {/* 🍞 Хурди огоҳиномаи зинда (3.6 сония) */}
      {toast && (
        <div className="admin-live-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      {sidebarOpen && (
        <div className="ad-mobile-sidebar md:hidden" role="dialog" aria-modal="true" aria-label={t("adminNavigation")}>
          <button type="button" className="ad-mobile-sidebar__backdrop" aria-label={t("cancel")} onClick={() => setSidebarOpen(false)} />
          <nav ref={panelRef} id="admin-mobile-menu" className="ad-mobile-sidebar__panel" aria-label={t("adminNavigation")}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{t("adminPanel")}</h2>
              <button type="button" className="ad-mobile-sidebar__close" onClick={() => setSidebarOpen(false)} aria-label={t("adminCloseMenu")}><X size={20} /></button>
            </div>
            {drawerSections.map((section, index) => {
              const active = section.id === current.id;
              const Icon = section.icon;
              const hasSubsections = section.subs.length > 1;
              const drawerGroup = ["games", "products", "markup"].includes(section.id)
                ? "Маҳсулот"
                : "Дигар";
              const previous = drawerSections[index - 1];
              const previousGroup = previous && ["games", "products", "markup"].includes(previous.id)
                ? "Маҳсулот"
                : previous
                  ? "Дигар"
                  : "";
              return (
                <div key={section.id}>
                  {drawerGroup !== previousGroup && (
                    <div className="ad-mobile-sidebar__group-title ad-mobile-sidebar__section-title">
                      {drawerGroup}
                    </div>
                  )}
                  <div className={hasSubsections ? "ad-mobile-sidebar__group" : undefined}>
                  {hasSubsections && section.id !== "products" ? (
                    <div className="ad-mobile-sidebar__group-title">
                      <Ic icon={Icon} size="sm" />
                      <span>{section.label}</span>
                    </div>
                  ) : (
                    <button type="button" className="ad-nav__item" aria-pressed={active} onClick={() => gotoSection(section.id)}>
                      <Ic icon={Icon} size="sm" />
                      <span>{section.label}</span>
                      {section.id === "topups" && pendingTopups > 0 ? <span className="ad-nav__count">{pendingTopups > 99 ? "99+" : pendingTopups}</span> : null}
                    </button>
                  )}
                  {hasSubsections && section.subs.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      className="ad-nav__item ad-nav__subitem"
                      aria-pressed={tab === sub.id}
                      onClick={() => selectTab(sub.id)}
                    >
                      <Ic icon={ADMIN_ICONS[sub.id as keyof typeof ADMIN_ICONS] ?? Icon} size="sm" />
                      <span>{sub.label}</span>
                    </button>
                  ))}
                  </div>
                </div>
              );
            })}
            {/* 🏠 Ба менюи асосӣ — тугмаи нав пас аз «Танзимот» */}
            <button type="button" className="ad-nav__item" onClick={goHome}>
              <Ic icon={Home} size="sm" />
              <span>{t("goHome")}</span>
            </button>
          </nav>
        </div>
      )}

      <nav className="ad-admin-bottom-nav md:hidden" aria-label="Навигатсияи админ">
        <button type="button" className={tab === "dashboard" ? "is-active" : ""} onClick={() => selectTab("dashboard")}>
          <Ic icon={ADMIN_ICONS.dashboard} size="sm" /><span>Асосӣ</span>
        </button>
        <button type="button" className={tab === "orders" ? "is-active" : ""} onClick={() => selectTab("orders")}>
          <Ic icon={ADMIN_ICONS.orders} size="sm" /><span>Фармоишҳо</span>
        </button>
        <button type="button" className={tab === "topups" ? "is-active" : ""} onClick={() => selectTab("topups")}>
          <Ic icon={ADMIN_ICONS.requests} size="sm" /><span>Пардохтҳо</span>
          {pendingTopups > 0 && <b>{pendingTopups > 99 ? "99+" : pendingTopups}</b>}
        </button>
        <button type="button" className={tab === "users" ? "is-active" : ""} onClick={() => selectTab("users")}>
          <Ic icon={ADMIN_ICONS.users} size="sm" /><span>Корбарон</span>
        </button>
        <button type="button" onClick={() => setSidebarOpen(true)}>
          <MoreHorizontal size={19} aria-hidden="true" /><span>Боз</span>
        </button>
      </nav>
    </div>
  );
}

/** Дарвозаи вуруд */
function LoginGate() {
  // Admin ҳам аз ҳамон Login-и ягона истифода мебарад; phone/password дигар фаъол нест.
  window.location.replace("/login?next=/admin");
  return null;
  /*
  const { t, refreshUser } = useApp();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const { locked, seconds, start, clear } = useLoginLock(phone);
  const [remaining, setRemaining] = useState<number | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (locked) return;
    setErr("");
    setRemaining(null);
    setLoading(true);
    try {
      await api.login(phone, password);
      clear();
      await refreshUser();
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        start(Math.max(1, error.retryAfter ?? 300), phone);
        setRemaining(0);
      } else {
        if (error instanceof ApiError && error.status === 401) {
          setRemaining(error.remainingAttempts);
        }
        setErr(
          error instanceof ApiError
            ? error.message || t("error")
            : t("error"),
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[70vh] grid place-items-center px-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-6 sm:p-8">
        <div className="text-center mb-6">
          <div className="grid place-items-center w-14 h-14 mx-auto rounded-2xl bg-brand-600 text-white mb-3">
            <Ic icon={Settings} size="xl" strokeWidth={1.75} />
          </div>
          <h1 className="text-lg font-bold">{t("adminPanel")}</h1>
        </div>

        <label className="label">{t("phone")}</label>
        <input
          className="input mb-4"
          placeholder="+992XXXXXXXXX"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          autoComplete="username"
        />

        <label className="label">{t("password")}</label>
        <input
          className="input mb-5"
          type="password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />

        {(err || locked) && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/30 dark:border-rose-800 dark:text-rose-300"
          >
            {locked
              ? t("loginRetryIn").replace("{n}", formatClock(seconds))
              : err}
            {!locked &&
              remaining != null &&
              remaining > 0 &&
              !err.includes("Кӯшишҳои боқимонда") && (
                <span className="mt-1 block text-xs font-semibold">
                  {t("loginAttemptsLeft").replace("{n}", String(remaining))}
                </span>
              )}
          </div>
        )}

        <button
          type="submit"
          disabled={loading || locked}
          className="btn-primary w-full py-3"
        >
          {loading ? (
            <>
              <Ic icon={Loader2} className="animate-spin" /> {t("loading")}
            </>
          ) : (
            <>
              <Ic icon={LogIn} />
              {t("login")}
            </>
          )}
        </button>
      </form>
    </div>
  );
  */
}
