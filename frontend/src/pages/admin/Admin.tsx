import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Flame,
  Gamepad2,
  Globe2,
  Gem,
  Heart,
  LayoutDashboard,
  Loader2,
  LogIn,
  Package,
  Settings,
  ShieldAlert,
  Star,
  Trophy,
  Users as UsersIcon,
  Wallet,
  Gift,
  type LucideIcon,
} from "lucide-react";
import { api, ApiError } from "../../api/client";
import { formatClock } from "../../utils/countdown";
import { useLoginLock } from "../../hooks/useLoginLock";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import BackButton from "../../components/BackButton";
import StickyHeader from "../../components/StickyHeader";
import Dashboard from "./Dashboard";
import Orders from "./Orders";
import Products from "./Products";
import Users from "./Users";
import Reviews from "./Reviews";
import Topups from "./Topups";
import Fireloot from "./Fireloot";
import Leakstudio from "./Leakstudio";
import Regions from "./Regions";
import Games from "./Games";
import PenaltyAdmin from "./PenaltyAdmin";
import Security from "./Security";
import { useAdminLive, type LiveEvent } from "../../hooks/useAdminLive";
import { formatSm } from "../../utils/money";
import BonusTiers from "../../components/BonusTiers";
import TopupBonusAdmin from "../../components/TopupBonusAdmin";

/** 🌐 Намоиши версияи ҷорӣ дар поёни панели идора */
const ADMIN_VERSION = "v14.2 · 03.12.2026";

type Tab =
  | "dashboard"
  | "orders"
  | "products"
  | "games"
  | "users"
  | "reviews"
  | "topups"
  | "fireloot"
  | "leakstudio"
  | "regions"
  | "penalty"
  | "security"
  | "bonus"
  | "topupbonus";

/** Панели идора — танҳо бо вуруди админ */
export default function Admin() {
  const { t, isAdmin } = useApp();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [pendingTopups, setPendingTopups] = useState(0);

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
          amount: formatSm(Number(msg.amount)),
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

  const tabs: { id: Tab; label: string; icon: LucideIcon }[] = [
    { id: "dashboard", label: t("dashboard"), icon: LayoutDashboard },
    { id: "orders", label: t("orders"), icon: Package },
    { id: "products", label: t("products"), icon: Gem },
    { id: "games", label: "Бозиҳо", icon: Gamepad2 },
    { id: "users", label: t("users"), icon: UsersIcon },
    { id: "reviews", label: t("reviews"), icon: Star },
    { id: "topups", label: t("topupRequests"), icon: Wallet },
    { id: "fireloot", label: "FireLoot", icon: Flame },
    { id: "leakstudio", label: "Leak Studio", icon: Heart },
    { id: "regions", label: "Минтақаҳо", icon: Globe2 },
    { id: "penalty", label: "Пеналти", icon: Trophy },
    { id: "security", label: t("security"), icon: ShieldAlert },
    { id: "bonus", label: t("adminBonusTiers"), icon: Gift },
    { id: "topupbonus", label: t("adminTopupBonus"), icon: Wallet },
  ];

  return (
    /* 📱 `-mb-20 md:mb-0` → padding-и `pb-20`-и main (ҷои navbar-и поёнӣ,
       ки дар /admin ПИНҲОН аст) — барқарории 80px дар мобилӣ. */
    <div className="mx-auto max-w-6xl px-4 pt-[calc(64px_+_env(safe-area-inset-top,0px))] pb-6 md:pt-6 -mb-20 md:mb-0">
      {/* 📌 Сари саҳифаи ҲАМЕШАГӢ (талаби соҳиб 23.11.2026: «hama vaqt») */}
      <StickyHeader title={t("adminPanel")} />
      {/* 🟢 Нишонаи пайвасти зинда (танҳо вақте socket кор мекунад) */}
      {connected && (
        <div className="mb-2 flex justify-end">
          <span className="admin-live">
            <i className="admin-live-dot" aria-hidden="true" />
            {t("live")}
          </span>
        </div>
      )}
      {/* 🔧 Сарлавҳа — ДАР ЯК сатр (мобилӣ 320px):
          Мобилӣ: ← + ном ДАР САР ҲАМЕША (сари сафед) → ин сатр танҳо
          дар десктоп мемонад. Тугмаи «Баромад» АЗ ИН ҶО НАСТ — баромад
          танҳо аз Сайдбар (талаби соҳиб06.11.2026). */}
      <div className="mb-3 hidden items-center justify-between gap-2 md:flex">
        {/* ⬅️ [←] [ном] ДАР ЯК САТР — ҳамон тавр мисли саҳифаҳои корбар
            (талаби соҳиб «dar admin ham doshta boshad») */}
        <div className="flex items-center gap-2 min-w-0">
          <BackButton iconOnly />
          <h1 className="text-base sm:text-xl font-bold text-white inline-flex items-center gap-2 min-w-0">
            <Ic icon={Settings} size="md" className="shrink-0" />
            {t("adminPanel")}
          </h1>
        </div>
      </div>

      {/* Табҳо — қатори пурра, уфуқӣ мезанад (дар мобилӣ) */}
      <div className="flex gap-2 overflow-x-auto pb-1 mb-4">
        {tabs.map((x) => (
          <button
            key={x.id}
            onClick={() => setTab(x.id)}
            aria-pressed={tab === x.id}
            className={`btn text-sm whitespace-nowrap ${
              tab === x.id
                ? "bg-brand-600 text-white"
                : "bg-white border border-slate-200 text-slate-700"
            }`}
          >
            <Ic icon={x.icon} />
            {x.label}
            {x.id === "topups" && pendingTopups > 0 && (
              <span
                aria-label={`${pendingTopups} ${t("topupWaitReview")}`}
                className="ml-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black tabular-nums"
              >
                {pendingTopups}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === "dashboard" && <Dashboard live={liveEvent} refreshKey={refreshKey} />}
      {tab === "orders" && <Orders live={liveEvent} refreshKey={refreshKey} />}
      {tab === "products" && <Products live={liveEvent} refreshKey={refreshKey} />}
      {tab === "games" && <Games />}
      {tab === "users" && <Users live={liveEvent} refreshKey={refreshKey} />}
      {tab === "reviews" && <Reviews />}
      {tab === "topups" && <Topups live={liveEvent} refreshKey={refreshKey} />}
      {tab === "fireloot" && <Fireloot />}
      {tab === "leakstudio" && <Leakstudio />}
      {tab === "regions" && <Regions />}
      {tab === "penalty" && <PenaltyAdmin />}
      {tab === "security" && <Security live={liveEvent} refreshKey={refreshKey} />}
      {tab === "bonus" && <BonusTiers live={liveEvent} refreshKey={refreshKey} />}
      {tab === "topupbonus" && <TopupBonusAdmin live={liveEvent} refreshKey={refreshKey} />}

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
    </div>
  );
}

/** Дарвозаи вуруд */
function LoginGate() {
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
}
