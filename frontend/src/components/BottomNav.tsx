import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import * as m from "framer-motion/m";
import { useReducedMotion } from "framer-motion";
import { Headphones, House, Package, Plus, ShoppingCart, User, Wallet, X } from "lucide-react";
import { AnimatePresence } from "framer-motion";
import { useApp } from "../context/AppContext";
import TopUpModal from "./TopUpModal";
import OrderSearchModal from "./OrderSearchModal";
import { Ic } from "./Icons";
import SupportSheet from "./SupportSheet";

/**
 * Навигатсияи поёнӣ (Bottom Navigation Bar) — glassmorphism + градиенти
 * кабуд-фӣолетӣ.
 *
 *  📏 НОМҲО НЕСТ (талаби соҳиб, 31.10.2026):
 *   · Тугмаҳо танҳо бо иконка — матнҳои зери иконка («Асосӣ», «Каталог»,
 *     «Пур кардан», «Фармоишҳо», «Профил») нест карда шуданд.
 *   · `aria-label` барои ҳар итем МОНДАСТ (WCAG) — screen reader номҳоро
 *     мехонад, қалби тугма 44px+ меборад.
 *
 *  🎨 УСЛУБ (MegaFon dark — талаби соҳиб, 22.11.2026): фони торики
 *    `#111113` (`--mf-nav`), итеми фаъол = аксент `#3B5BE8`,
 *    итеми ғайрифаъол = хокистарии `#8E8E93` (`--mf-text-2`).
 *
 *  ҲАМАИ тугмаҳо ба функсияи воқеӣ пайванданд:
 *   1) Асосӣ → / (боло)
 *   2) Каталог → #games
 *   3) Пур кардан → модали пуркунии баланс
 *   4) Фармоишҳо → /orders (ё ҷустуҷӯи рақами фармоиш)
 *   5) Профил → /profile (ё /login)
 *   + Тугмаи дастгирӣ дар Telegram
 */
export default function BottomNav() {
  const { pathname } = useLocation();
  const nav = useNavigate();
  const { user, lang, t } = useApp();
  const reduceMotion = useReducedMotion();

  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState<number | null>(null);
  const [supportOpen, setSupportOpen] = useState(false);
  const [orderSearchOpen, setOrderSearchOpen] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);

  // 🎁 Корти бонусӣ (саҳифаи асосӣ / профил) → кушодани модали пуркуни
  //    бо маблағи пешакӣ интихобшуда («Пур кардан»)
  useEffect(() => {
    const onOpenTopup = (e: Event) => {
      const detail = (e as CustomEvent<{ amount?: number }>).detail;
      setTopUpAmount(
        typeof detail?.amount === "number" ? detail.amount : null,
      );
      setTopUpOpen(true);
    };
    window.addEventListener("donatshop:open-topup", onOpenTopup);
    return () => window.removeEventListener("donatshop:open-topup", onOpenTopup);
  }, []);

  const isHome = pathname === "/home";
  const isProfile = pathname === "/profile";
  const isOrders = pathname === "/orders";
  const isLogin = pathname === "/login";
  /**
   * Пинҳон кардани навигатор:
   *   · /order/:id — то аз болои мазмун набарояд;
   *   · /login (вуруд/қайд) — талаби соҳиб (31.10.2026): navbar-и поёнӣ
   *     дар login/register даркор нест.
   *   · /admin — панели идора табҳои худашро дорад; navbar-и поёнии муштариён
   *     дар он ҷо лозим нест ва ҷои контентро мегирад (талаби соҳиб 01.11.2026).
   */
  const hideNav = pathname.startsWith("/order/") || isLogin || pathname === "/admin";

  useEffect(() => {
    setSupportOpen(false);
    setFabOpen(false);
  }, [pathname]);

  const labels = {
    home: lang === "ru" ? "Главная" : lang === "uz" ? "Asosiy" : lang === "en" ? "Home" : "Асосӣ",
    support: t("support"),
    topup: lang === "ru" ? "Пополнить" : lang === "uz" ? "To'ldirish" : lang === "en" ? "Top up" : "Пур кардан",
    // Сабад дар ин лоиҳа вуҷуд надорад → номи рост: «Фармоишҳо»
    orders: t("orders"),
    profile: lang === "ru" ? "Профиль" : lang === "uz" ? "Profil" : lang === "en" ? "Profile" : "Профил",
  };

  /** 1) Асосӣ — ба саҳифаи асосӣ ва баландтарин нуқта */
  const handleHomeClick = (e: React.MouseEvent) => {
    if (isHome) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  /** 3) Пур кардан — кушодани равзанаи пуркунии баланс */
  const handleTopUpClick = (e: React.MouseEvent) => {
    e.preventDefault();
    setFabOpen((open) => !open);
  };

  const openTopUp = () => {
    setFabOpen(false);
    setTopUpOpen(true);
  };

  /** 4) Фармоишҳо — агар вуруд карда бошад ба профил, вагарна ҷустуҷӯи рақами фармоиш */
  const handleOrdersClick = (e: React.MouseEvent) => {
    if (user) {
      // Иҷозат медиҳад, ки мустақиман ба саҳифаи профил / фармоишҳо гузарад
    } else {
      e.preventDefault();
      setOrderSearchOpen(true);
    }
  };

  /** Класси ягона барои итемҳои чап/рост.
   *  `flex-1 min-w-0` → тақсимоти БАРОБАР;
   *  танҳо иконка (бе матн) → `py-3` барои қалби ламс ≥44px. */
  const itemCls = (active: boolean) =>
    `relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5
     rounded-xl px-0 py-1.5 transition-colors
     focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mf-accent)] ${
       active
         ? "text-[var(--mf-accent)]"
         : "text-[var(--mf-text-2)] hover:text-[var(--mf-text)]"
     }`;
  const labelCls = (active: boolean) =>
    `text-[10px] leading-none font-medium ${active ? "" : "opacity-90"}`;
  const indicatorTransition = reduceMotion
    ? { duration: 0 }
    : { type: "spring" as const, stiffness: 520, damping: 36, mass: 0.7 };
  const activeIndicator = (active: boolean) =>
    active ? (
      <m.span
        layoutId="bottom-nav-active-indicator"
        aria-hidden="true"
        className="pointer-events-none absolute inset-1 rounded-xl bg-[var(--mf-accent)]/10"
        transition={indicatorTransition}
      />
    ) : null;

  return (
    <>
      {/* Модалҳо */}
      <TopUpModal
        open={topUpOpen}
        onClose={() => {
          setTopUpOpen(false);
          setTopUpAmount(null);
        }}
        initialAmount={topUpAmount}
      />
      <OrderSearchModal open={orderSearchOpen} onClose={() => setOrderSearchOpen(false)} />

      <AnimatePresence>
        {fabOpen && !hideNav && (
          <>
            <m.div
              key="fab-backdrop"
              className="fixed inset-0 z-40 bg-slate-950/20 md:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={reduceMotion ? { duration: 0 } : { duration: 0.18 }}
              onClick={() => setFabOpen(false)}
              aria-hidden="true"
            />
            <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] left-1/2 z-[55] flex w-[min(92vw,22rem)] -translate-x-1/2 flex-col gap-2 md:hidden">
              {[
                { label: labels.topup, icon: Wallet, action: openTopUp },
                { label: t("newOrder"), icon: ShoppingCart, action: () => { setFabOpen(false); nav("/home"); } },
                { label: labels.support, icon: Headphones, action: () => { setFabOpen(false); setSupportOpen(true); } },
              ].map((item, index) => (
                <m.button
                  key={item.label}
                  type="button"
                  onClick={item.action}
                  className="flex min-h-11 items-center gap-3 rounded-2xl border border-white/60 bg-white/95 px-4 py-3 text-left text-sm font-bold text-slate-800 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.8)] backdrop-blur dark:border-white/10 dark:bg-slate-900/95 dark:text-slate-100"
                  initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                  transition={reduceMotion ? { duration: 0 } : { duration: 0.2, delay: index * 0.05, ease: "easeOut" }}
                >
                  <Ic icon={item.icon} size="sm" className="text-[var(--mf-accent)]" />
                  <span>{item.label}</span>
                </m.button>
              ))}
            </div>
          </>
        )}
      </AnimatePresence>

      {/* 🧭 Панели навигатсияи поёнӣ — GLASSMORPHISM + градиенти кабуд-фӣолетӣ.
          Танҳо иконкаҳо (бе ном) — 5 банди баробар; номҳо танҳо
          дар `aria-label` (дастрасӣ). */}
      <nav
        aria-label="Навигатсияи поёнӣ"
        data-bottomnav=""
        className={`md:hidden fixed bottom-0 inset-x-0 z-50 mx-auto
                   ios-bar ios-tabbar max-w-md
                   px-2 pt-2 ${hideNav ? "hidden" : "flex"} items-stretch gap-1`}
      >
        {/* 1) Асосӣ */}
        <Link to="/home" onClick={handleHomeClick} aria-label={labels.home} title={labels.home} className={itemCls(isHome)}>
          {activeIndicator(isHome)}
          <span className="relative z-10"><Ic icon={House} size="md" strokeWidth={1.75} /></span>
          <span className={`relative z-10 ${labelCls(isHome)}`}>{labels.home}</span>
        </Link>

        {/* 2) Дастгирӣ — bottom sheet */}
        <button
          type="button"
          onClick={() => setSupportOpen(true)}
          aria-label={labels.support}
          title={labels.support}
          className={itemCls(supportOpen)}
        >
          {activeIndicator(supportOpen)}
          <span className="relative z-10"><Ic icon={Headphones} size="md" strokeWidth={1.75} /></span>
          <span className={`relative z-10 ${labelCls(supportOpen)}`}>{labels.support}</span>
        </button>

        {/* 3) Тугмаи калони марказӣ «Пур кардан» — CTA бо градиент + FAB бардошта */}
        <button
          type="button"
          onClick={handleTopUpClick}
          aria-label={labels.topup}
          title={labels.topup}
          className="relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 group
                     active:scale-95 transition-transform cursor-pointer rounded-xl
                     focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mf-accent)]"
        >
          <div
            className="w-9 h-9 rounded-full bg-[var(--mf-accent)] text-white flex items-center justify-center
                       transition-transform"
          >
            <m.span
              animate={{ rotate: fabOpen ? 45 : 0 }}
              transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }}
              className="inline-flex"
            >
              <Ic icon={fabOpen ? X : Plus} size="md" strokeWidth={2} />
            </m.span>
          </div>
          <span className="text-[10px] leading-none font-medium text-[var(--mf-text-2)]">
            {labels.topup}
          </span>
        </button>

        {/* 4) Фармоишҳо (сабад НЕСТ — ин фармоишҳои воқеӣ) */}
        <Link
          to={user ? "/orders" : "/login"}
          onClick={handleOrdersClick}
          aria-label={labels.orders}
          title={labels.orders}
          className={itemCls(isOrders && !isHome)}
        >
          {activeIndicator(isOrders && !isHome)}
          <span className="relative z-10"><Ic icon={Package} size="md" strokeWidth={1.75} /></span>
          <span className={`relative z-10 ${labelCls(isOrders && !isHome)}`}>{labels.orders}</span>
        </Link>

        {/* 5) Профил */}
        <Link
          to={user ? "/profile" : "/login"}
          aria-label={labels.profile}
          title={labels.profile}
          className={itemCls((isProfile || isLogin) && !isHome)}
        >
          {activeIndicator((isProfile || isLogin) && !isHome)}
          <span className="relative z-10"><Ic icon={User} size="md" strokeWidth={1.75} /></span>
          <span className={`relative z-10 ${labelCls((isProfile || isLogin) && !isHome)}`}>{labels.profile}</span>
        </Link>
      <SupportSheet open={supportOpen} onClose={() => setSupportOpen(false)} />
      </nav>
    </>
  );
}
