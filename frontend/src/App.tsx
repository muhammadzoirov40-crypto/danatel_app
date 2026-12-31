import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { LazyMotion, domMax } from "framer-motion";
import { retryImport } from "./utils/retryImport";
import { clearRecoveryMarker } from "./utils/assetRecovery";
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from "react-router-dom";

import { AppProvider, useApp } from "./context/AppContext";

import ErrorBoundary from "./components/ErrorBoundary";

import Navbar from "./components/Navbar";

import BottomNav from "./components/BottomNav";
import ScrollProgress from "./components/ScrollProgress";

import Footer from "./components/Footer";

import UpdateToast from "./components/UpdateToastV2";
import WinterTheme from "./components/winter/WinterTheme";
import Home from "./pages/Home";
import { getRouteLayout } from "./routeConfig";
import { ToastProvider, useToast } from "./components/ui/micro";
import PullToRefresh from "./components/pull/PullToRefresh";
import { PTR_REFRESH_EVENT, type PtrRefreshDetail } from "./components/pull/ptr";
import StartupScreen from "./components/StartupScreen";
import { bootError, bootProgress, bootReady, bootReset } from "./utils/bootHandshake";

const GameDetail = lazy(() => retryImport(() => import("./pages/GameDetail")));

const OrderPage = lazy(() => retryImport(() => import("./pages/OrderPage")));

const Admin = lazy(() => retryImport(() => import("./pages/admin/Admin")));

const Login = lazy(() => retryImport(() => import("./pages/Login")));
const TelegramCallback = lazy(() => retryImport(() => import("./pages/TelegramCallback")));
const MyOrders = lazy(() => retryImport(() => import("./pages/MyOrders")));
const Profile = lazy(() => retryImport(() => import("./pages/Profile")));
const Penalty = lazy(() => retryImport(() => import("./pages/Penalty")));
const ReviewsPage = lazy(() => retryImport(() => import("./pages/ReviewsPage")));
const About = lazy(() => retryImport(() => import("./pages/About")));
const Privacy = lazy(() => retryImport(() => import("./pages/Privacy")));
const Terms = lazy(() => retryImport(() => import("./pages/Terms")));


/**
 * 🦶 Футер танҳо дар саҳифаи асосӣ.
 * `useLocation` бояд дар дохили Router истифода шавад → ҷудо карда шуд.
 */
function FooterOnlyHome() {
  const { pathname } = useLocation();
  if (pathname !== "/" && pathname !== "/home") return null;
  return <Footer />;
}

function NotFound() {
  return (
    <section className="mx-auto flex min-h-[60vh] max-w-2xl items-center justify-center px-4 py-12 text-center">
      <div className="card w-full p-8">
        <p className="text-sm font-semibold text-brand-600">404</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Саҳифа ёфт нашуд</h1>
        <p className="mt-2 text-slate-600">Ин суроға дигар дастрас нест ё нодуруст навишта шудааст.</p>
        <Link to="/" className="btn-primary mt-6 inline-flex">Ба саҳифаи асосӣ</Link>
      </div>
    </section>
  );
}

/** Skeleton-и сабук барои lazy route-ҳо: ҷойи холии сафед ва CLS-ро пешгирӣ мекунад. */
function RouteSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading content"
      className="mx-auto min-h-[60vh] w-full max-w-6xl px-4 py-6"
    >
      <span className="sr-only">Loading content</span>
      <div className="mb-5 h-11 w-2/3 animate-pulse rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
      <div className="mb-6 h-36 w-full animate-pulse rounded-3xl bg-slate-200/70 dark:bg-slate-800/70" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <div
            key={index}
            className="h-32 animate-pulse rounded-3xl bg-slate-200/70 dark:bg-slate-800/70"
          />
        ))}
      </div>
    </div>
  );
}

function AdminLegacyRedirect() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const slug = params.get("game") || params.get("slug");
  return <Navigate to={slug ? `/admin/games/${encodeURIComponent(slug)}` : "/admin"} replace />;
}

/**
 * 🔗 Линки даъват (?ref=CODE) — ҚАЙД дар ҳамон саҳифаи аввал нигоҳ дошта мешавад.
 *
 * Дӯст линкро дар саҳифаи асосӣ (Home) мекушояд → код ба localStorage
 * меравад → ҳангоми қайд аз ҷои дилхоҳ ба backend мефиристад.
 * URL тоза карда мешавад (токен дар адрес намемонад).
 */
function RefCapture() {
  const { search } = useLocation();
  useEffect(() => {
    if (!search) return;
    const q = new URLSearchParams(search);
    const code = (q.get("ref") || "").trim().slice(0, 16);
    if (!code) return;
    try {
      localStorage.setItem("danatel_ref", code);
    } catch {
      /* localStorage маҳдуд — коди даъват сабт нашуд */
    }
    q.delete("ref");
    const rest = q.toString();
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash,
    );
  }, [search]);
  return null;
}

/**
 * 🧩 Тарҳи асосии барнома.
 *
 * Танзими роҳ (`routeConfig`) муайян мекунад, ки сарлавҳаи умумӣ ва
 * навигатсияи поёнӣ нишон дода шаванд ё не. Барои `/` ва `/penalty`
 * `hideChrome: true` аст → бозии Пеналти пурраэкран мекушояд.
 */
function AppShell() {
  const location = useLocation();
  const { pathname } = location;
  const { hideChrome } = getRouteLayout(pathname);
  const toast = useToast();

  const refreshVisibleScreen = useCallback(async () => {
    const detail: PtrRefreshDetail = { waiters: [], handled: false };
    window.dispatchEvent(new CustomEvent<PtrRefreshDetail>(PTR_REFRESH_EVENT, { detail }));

    if (!detail.waiters.length) {
      window.location.reload();
      return;
    }
    await Promise.all(detail.waiters);

    // Агар service worker-и нав интизор бошад, аввал онро фаъол мекунем ва баъд
    // танҳо як бор reload мекунем, то версияи нав воқеан истифода шавад.
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration?.waiting) {
        registration.waiting.postMessage({ type: "SKIP_WAITING" });
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            navigator.serviceWorker.removeEventListener("controllerchange", finish);
            resolve();
          };
          navigator.serviceWorker.addEventListener("controllerchange", finish, { once: true });
          window.setTimeout(finish, 1500);
        });
        let alreadyReloaded = false;
        try {
          alreadyReloaded = window.sessionStorage.getItem("donatshop:update-reload") === "1";
          if (!alreadyReloaded) window.sessionStorage.setItem("donatshop:update-reload", "1");
        } catch {
          // Дар private mode ҳам reload иҷозат дода мешавад.
        }
        if (!alreadyReloaded) window.location.reload();
      }
    }
  }, []);

  useEffect(() => {
    // Ҳар саҳифа, аз ҷумла саҳифаи бозӣ, бояд аз боло кушода шавад.
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname]);

  return (
    <>
      {/* 📐 Ҳамаи блокҳо дар як контейнери амудӣ бо баландии камтар аз
          100dvh — дар саҳифаҳои КУТОБ футер/сугроб ба поёни экран маҳкам
          мешаванд; дар саҳифаҳои ДАРОЗ сугроб танҳо дар охири скролл.
          `min-height:auto`-и `main` (flex-1) ҳеҷ гоҳ мазраҳоро намебурад. */}
      <div className="flex min-h-[100dvh] flex-col">
        {!hideChrome && <Navbar />}
        {!hideChrome && <ScrollProgress />}

        <PullToRefresh
          topOffset={hideChrome ? 0 : 56}
          disabled={
            hideChrome ||
            pathname === "/login" ||
            pathname.startsWith("/order/")
          }
          onRefresh={refreshVisibleScreen}
          onError={() => toast("Навсозӣ нашуд. Баъдтар кӯшиш кунед.", "error")}
        >
        <main
          className={
            hideChrome
              ? "relative min-h-[100dvh] w-full max-w-full overflow-x-clip flex-1"
              : "relative w-full max-w-full overflow-x-clip flex-1"
          }
        >
        {/* 🌅 Камарбанди кабуди ягона — дар ҳамаи саҳифаҳои муқаррарӣ */}
        {!hideChrome && <div className="page-band" aria-hidden />}

        <ErrorBoundary>
          <Suspense fallback={<RouteSkeleton />}>
            <Routes location={location}>
              <Route path="/" element={<Home />} />
              <Route path="/home" element={<Home />} />

              <Route path="/game/:slug" element={<GameDetail />} />

              <Route path="/order/:id" element={<OrderPage />} />

              <Route path="/login" element={<Login />} />
              <Route path="/auth/telegram/callback" element={<TelegramCallback />} />

              <Route path="/profile" element={<Profile />} />
              {/* 📦 Фармоишҳои ман — саҳифаи алоҳида (аз сарлавҳа) */}
              <Route path="/orders" element={<MyOrders />} />
              {/* ⚽ Пеналти — бозии гаронди */}
              <Route path="/penalty" element={<Penalty />} />
              {/* 📇 Муштариёни мо + Тақризҳои муштариён — саҳифаи алоҳида */}
              <Route path="/reviews" element={<ReviewsPage />} />
              {/* 📄 Дар бораи мо — маълумоти дароз (SEO/FAQ/тамос) */}
              <Route path="/about" element={<About />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="/admin/games/:slug" element={<Admin />} />
              <Route path="/admin/products" element={<AdminLegacyRedirect />} />
              <Route path="/admin/prices" element={<AdminLegacyRedirect />} />
              <Route path="/admin/regions" element={<AdminLegacyRedirect />} />
              <Route path="/admin/markup" element={<AdminLegacyRedirect />} />
              <Route path="/admin/pricing" element={<AdminLegacyRedirect />} />
              <Route path="/admin/narhguzori" element={<AdminLegacyRedirect />} />

              {/* 🔁 Роҳҳои нопурра → ба саҳифаи асосӣ */}
              <Route path="/index.html" element={<Navigate to="/" replace />} />
              <Route path="/game" element={<Navigate to="/" replace />} />
              <Route path="/game/" element={<Navigate to="/" replace />} />
              <Route path="/catalog" element={<Navigate to="/home" replace />} />

              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
        </main>
        </PullToRefresh>

      {/* 🦶 Футер — ТАНҲО дар саҳифаи асосӣ (ПЕРЕД сугробом → сугроб
          аз ҳама поёнтар, зери футер ҳам менистад) */}
      {!hideChrome && <FooterOnlyHome />}

      {/* ⛰️ СУГРОБ — охирин блоки ПОТОНӢ пеш аз навигатсияи поёнӣ.
          `w-drift-zone` = ҷои нигоҳдории фосила барои BottomNav (mobile)
          + ҷои сугроб; ҳангоми «Хомӯш» танҳо `.w-drift` пинҳон мешавад
          (фосила барои навигатсия ҲЕҶ ГОҲ гум намешавад). */}
      {!hideChrome && (
        <div
          className="w-drift-zone pb-[calc(84px+env(safe-area-inset-bottom))] md:pb-0"
          aria-hidden="true"
        >
          <div className="w-drift" />
        </div>
      )}

      {/* 📱 Навигатсияи поёнӣ дар телефон — барои саҳифаҳои муқаррарӣ.
          Fixed → аз поток ҷудо; сугроб дар поток ба он намерасад (фосила
          дар `w-drift-zone` + `env(safe-area-inset-bottom)` ҳифз мекунад). */}
      {!hideChrome && <BottomNav />}
      </div>

      {/* ❄️ Мавзӯи зимистон — танзимот аз СЕРВЕР (`/api/public/theme`).
          Ҳангоми «Хомӯш» ҳеҷ чиз содда намешавад (на canvas, на класс). */}
      <WinterTheme />
    </>
  );
}

/**
 * То он даме ки backend воқеан ҷавоб надиҳад, shell-и асосиро намоиш
 * намедиҳем. Ин пеши splash-и беохир ва саҳифаи нимборшударо мегирад.
 */
function AppRuntime() {
  const {
    startupStatus,
    startupError,
    startupProgress,
    retryStartup,
  } = useApp();
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    bootProgress(startupProgress);
    if (startupStatus === "ready") {
      clearRecoveryMarker();
      bootReady();
    } else if (startupStatus === "error" && startupError) {
      bootError(startupError);
    } else {
      bootReset();
    }
  }, [startupError, startupProgress, startupStatus]);

  const onRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await retryStartup();
    } finally {
      setRetrying(false);
    }
  };

  if (startupStatus !== "ready") {
    return (
      <StartupScreen
        status={startupStatus === "error" ? "error" : "checking"}
        progress={startupProgress}
        error={startupError}
        retrying={retrying}
        onRetry={() => void onRetry()}
      />
    );
  }

  return (
    <BrowserRouter>
      <RefCapture />
      {/* 🔄 Авто-навсозӣ: версияи нав омад → тост + худаш reload */}
      <UpdateToast />
      <AppShell />
    </BrowserRouter>
  );
}

export default function App() {
  // 📦 PWA Service Worker — танҳо дар HTTPS (secure context) + production
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    try {
      // ⚠️ Дар iframe-и sandbox БЕ allow-same-origin (эмуляторҳои превюи)
      // хониши `navigator.serviceWorker` худаш SecurityError мепартояд →
      // бе try/catch эффект мекушад → React тамоми саҳифаро мебарорад.
      if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
      navigator.serviceWorker
        .register("/sw.js?rev=48", { scope: "/", updateViaCache: "none" })
        .then((registration) => registration.update())
        .catch(() => {
          /* иҷозати насб додан нашуд → бе PWA ҳам кор мекунад */
        });
    } catch {
      /* sandbox-iframe: serviceWorker дастрас нест → бе PWA */
    }
  }, []);

  return (
    <LazyMotion features={domMax}>
    <AppProvider>
      <ToastProvider>
        <AppRuntime />
      </ToastProvider>
    </AppProvider>
    </LazyMotion>

  );

}

