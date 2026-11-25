import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";

import { AppProvider } from "./context/AppContext";

import ErrorBoundary from "./components/ErrorBoundary";

import Navbar from "./components/Navbar";

import BottomNav from "./components/BottomNav";
import ScrollProgress from "./components/ScrollProgress";

import Footer from "./components/Footer";

import UpdateToast from "./components/UpdateToast";
import GameOpenAnim from "./components/GameOpenAnim";
import Home from "./pages/Home";
import { getRouteLayout } from "./routeConfig";
import { ToastProvider } from "./components/ui/micro";
import LoadingScreen from "./components/LoadingScreen";

const GameDetail = lazy(() => import("./pages/GameDetail"));

const OrderPage = lazy(() => import("./pages/OrderPage"));

const Admin = lazy(() => import("./pages/admin/Admin"));

const Login = lazy(() => import("./pages/Login"));
const MyOrders = lazy(() => import("./pages/MyOrders"));
const Profile = lazy(() => import("./pages/Profile"));
const Penalty = lazy(() => import("./pages/Penalty"));
const ReviewsPage = lazy(() => import("./pages/ReviewsPage"));
const About = lazy(() => import("./pages/About"));
const AbcOfUi = lazy(() => import("./pages/AbcOfUi"));
const UiLab = lazy(() => import("./pages/UiLab"));


/**
 * 🦶 Футер танҳо дар саҳифаи асосӣ.
 * `useLocation` бояд дар дохили Router истифода шавад → ҷудо карда шуд.
 */
function FooterOnlyHome() {
  const { pathname } = useLocation();
  if (pathname !== "/" && pathname !== "/home") return null;
  return <Footer />;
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
  const { pathname } = useLocation();
  const { hideChrome } = getRouteLayout(pathname);

  return (
    <>
      {!hideChrome && <Navbar />}
      {!hideChrome && <ScrollProgress />}

      <main
        className={
          hideChrome
            ? "relative min-h-[100dvh] w-full max-w-full overflow-x-clip"
            : "relative min-h-[calc(100dvh-4rem)] w-full max-w-full overflow-x-clip pb-[calc(84px+env(safe-area-inset-bottom))] md:pb-0"
        }
      >
        {/* 🌅 Камарбанди кабуди ягона — дар ҳамаи саҳифаҳои муқаррарӣ */}
        {!hideChrome && <div className="page-band" aria-hidden />}

        <ErrorBoundary>
          <Suspense fallback={<div className="min-h-[60vh]" aria-hidden />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/home" element={<Home />} />

              <Route path="/game/:slug" element={<GameDetail />} />

              <Route path="/order/:id" element={<OrderPage />} />

              <Route path="/login" element={<Login />} />

              <Route path="/profile" element={<Profile />} />
              {/* 📦 Фармоишҳои ман — саҳифаи алоҳида (аз сарлавҳа) */}
              <Route path="/orders" element={<MyOrders />} />
              {/* ⚽ Пеналти — бозии гаронди */}
              <Route path="/penalty" element={<Penalty />} />
              {/* 📇 Муштариёни мо + Тақризҳои муштариён — саҳифаи алоҳида */}
              <Route path="/reviews" element={<ReviewsPage />} />
              {/* 📄 Дар бораи мо — маълумоти дароз (SEO/FAQ/тамос) */}
              <Route path="/about" element={<About />} />
              {/* 🎨 Намунаи 42 микро-аниматсия — дастрас аз менюи ҳар саҳифа */}
              <Route path="/abc-of-ui" element={<AbcOfUi />} />
              <Route path="/ui" element={<AbcOfUi />} />
              {/* 🧪 Галереяи 42 Компонентҳои микро-интераксия */}
              <Route path="/ui-lab" element={<UiLab />} />
              <Route path="/admin" element={<Admin />} />

              {/* 🔁 Роҳҳои нопурра → ба саҳифаи асосӣ */}
              <Route path="/index.html" element={<Navigate to="/" replace />} />
              <Route path="/game" element={<Navigate to="/" replace />} />
              <Route path="/game/" element={<Navigate to="/" replace />} />
              <Route path="/catalog" element={<Navigate to="/home" replace />} />

              {/* 🔁 Ҳар роҳи номаълум → ба асосӣ (ба ҷои 404) */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* 📱 Навигатсияи поёнӣ дар телефон — барои саҳифаҳои муқаррарӣ */}
      {!hideChrome && <BottomNav />}

      {/* 🦶 Футер — ТАНҲО дар саҳифаи асосӣ */}
      {!hideChrome && <FooterOnlyHome />}
    </>
  );
}

export default function App() {
  // ⏳ Экрани боргирӣ — то 100% + fade-out (як state)
  const [loading, setLoading] = useState(true);
  // 📦 PWA Service Worker — танҳо дар HTTPS (secure context) + production
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    try {
      // ⚠️ Дар iframe-и sandbox БЕ allow-same-origin (эмуляторҳои превюи)
      // хониши `navigator.serviceWorker` худаш SecurityError мепартояд →
      // бе try/catch эффект мекушад → React тамоми саҳифаро мебарорад.
      if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {
          /* иҷозати насб додан нашуд → бе PWA ҳам кор мекунад */
        });
    } catch {
      /* sandbox-iframe: serviceWorker дастрас нест → бе PWA */
    }
  }, []);

  return (
    <AppProvider>
      {loading && <LoadingScreen onDone={() => setLoading(false)} />}
      <ToastProvider>
        <BrowserRouter>
          <RefCapture />
          {/* 🎞️ Кушодани бозӣ (зери корта) = аз поён ба боло (талаби соҳиб 17.11) */}
          <GameOpenAnim />
          {/* 🔄 Авто-навсозӣ: версияи нав омад → тост + худаш reload */}
          <UpdateToast />
          <AppShell />
        </BrowserRouter>
      </ToastProvider>
    </AppProvider>

  );

}

