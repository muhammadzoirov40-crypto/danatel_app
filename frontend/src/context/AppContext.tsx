import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { translate, type Lang } from "../i18n";
import { api, setToken } from "../api/client";
import type { User } from "../types";

interface AppState {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;

  // 👤 Корбари ҷорӣ (холӣ = бе вуруд)
  user: User | null;
  isAdmin: boolean;
  /** 💰 Баланси ҷорӣ (сонияҳо аз backend гирифта мешавад) */
  balance: number;
  /** ⏳ Оё баланс ҳоло аз backend боргирӣ мешавад? (skeleton дар Profile) */
  balanceLoading: boolean;
  /**
   * ⏳ Оё боргирии аввалияи сессия (`/me`) анҷом ёфт?
   * Саҳифаҳои ҳифзшуда бояд интизор шаванд → F5 дар `/profile`
   * дигар ба `/login` партофта намешавад, вақте токен дуруст аст.
   */
  authReady: boolean;

  /** 🚦 Омодагии backend барои кушодани барнома */
  startupStatus: "checking" | "ready" | "error";
  startupError: string | null;
  startupProgress: number;
  retryStartup: () => Promise<void>;

  /** 🔄 Навсозии маълумоти корбар аз backend */
  refreshUser: () => Promise<void>;
  /** 💰 Фавран баланси навро аз ҷавоби сервер нишон додан */
  syncBalance: (value: number) => void;
  /** 🚪 Баромад аз аккаунт */
  logout: () => void;

  setAdmin: (v: boolean) => void;

  /** 🔍 Ҷустуҷӯи муштарак: Navbar (header) менависад → саҳифаи асосӣ филтр мекунад */
  search: string;
  setSearch: (q: string) => void;

  /** 🌙 Мавзӯи равшан / торик (localStorage, бе "флеш") */
  theme: "light" | "dark";
  toggleTheme: () => void;
}

const Ctx = createContext<AppState | null>(null);

const LANG_KEY = "danatel_lang";

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    // localStorage маҳдуд буда метавонад → бояд барнома ҲАМОН ВАҚТ кушода шавад
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(LANG_KEY);
    } catch {
      /* маҳдуд — бо забони пешфарз */
    }
    return saved && ["tj", "ru", "en", "uz"].includes(saved)
      ? (saved as Lang)
      : "tj";
  });

  const [user, setUser] = useState<User | null>(null);
  // Нақши admin танҳо аз `/me` дар backend гирифта мешавад; localStorage барои иҷозат истифода намешавад.
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [balance, setBalance] = useState<number>(0);
  const [balanceLoading, setBalanceLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>("");
  /** ⏳ Оё боргирии аввалияи сессия анҷом ёфт? (танҳо як маротиба) */
  const [authReady, setAuthReady] = useState(false);
  const [startupStatus, setStartupStatus] = useState<"checking" | "ready" | "error">("checking");
  const [startupError, setStartupError] = useState<string | null>(null);
  const [startupProgress, setStartupProgress] = useState(0.08);
  const startupAttempt = useRef(0);

  // 🌙 Мавзӯи равшан/торик — `.dark` дар <html>, дар localStorage нигоҳ дошта мешавад
  const [theme, setThemeState] = useState<"light" | "dark">(() =>
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark")
      ? "dark"
      : "light",
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    // 🌙 data-theme атрибут барои CSS-тағйирёбандаҳо дар :root
    document.documentElement.setAttribute("data-theme", theme);
    // 📱 Status bar / browser chrome ҳамон ранги splash/фон шавад
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta && !document.documentElement.classList.contains("splash-active")) {
      meta.content = theme === "dark" ? "#000000" : "#F2F2F7";
    }
    try {
      localStorage.setItem("danatel_theme", theme);
    } catch {
      /* localStorage дастрас нест */
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setThemeState((v) => (v === "dark" ? "light" : "dark"));
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {
      /* localStorage маҳдуд — забон дар ҳамин сессия мемонад */
    }
    document.documentElement.lang = l;
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // 🔄 Боргирӣ вақти оғоз: cookie-и HttpOnly метавонад сессияро дошта бошад,
  // бинобар ин танҳо ба token-и хотираи frontend такя намекунем.
  // 🧊 CLS: сугроби зимистон то тайёр шудани барнома нодида мемонад
  // (`visibility: hidden` — ҷойро нигоҳ дорад, ҳаракат CLS намедиҳад).
  // Пас аз `authReady` МОНИТОРИНГИ layout: ҳар боре ки контейнер (main,
  // navbar, футер, худи сугроб) тағйир меёбад — бори кулча, скелетон,
  // маълумоти дер — сугроб дубора пинҳон мешавад; танҳо пас аз 300ms-и
  // ОРОМӢ (`w-drift-settled`) кушода мешавад. Ҳамин тавр сугроб ҲЕҶ ГОҲ
  // ҳангоми ҳаракати контент рангдор нест → CLS = 0 (ON ≈ OFF).
  useEffect(() => {
    if (!authReady) return;
    const root = document.documentElement;
    root.classList.add("app-ready");
    const host = document.querySelector("main")?.parentElement;
    // Ҳифз: браузери кӯҳна бе ResizeObserver → кушодан бо таймер
    if (!host || typeof ResizeObserver === "undefined") {
      const t = window.setTimeout(() => root.classList.add("w-drift-settled"), 500);
      return () => window.clearTimeout(t);
    }
    let timer = 0;
    const arm = () => {
      root.classList.remove("w-drift-settled");
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => root.classList.add("w-drift-settled"),
        300,
      );
    };
    arm(); // аввалин қадам — агар контент аллакай ором бошад
    const ro = new ResizeObserver(arm);
    ro.observe(host);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
    };
  }, [authReady]);

  // 🔄 Боргирӣ вақти оғоз (агар токен бошад)
  const refreshUser = useCallback(async () => {
    setBalanceLoading(true);
    try {
      try {
        const me = await api.me();
        setUser(me);
        setBalance(Number(me.balance ?? 0));
        setIsAdmin(!!me.is_admin);
      } catch {
        // Токен нодуруст ё мӯҳлаташ гузашта
        setToken(null);
        setUser(null);
        setBalance(0);
        setIsAdmin(false);
      }
    } finally {
      // Ҳамеша — ҳато ҳангоми хатогӣ ҳам, то роҳҳои ҳифзшуда вақти бекор
      // натавонанд `user === null`-ро «вуруд накардааст» ҳисобанд.
      setAuthReady(true);
      setBalanceLoading(false);
    }
  }, []);

  const runStartup = useCallback(async () => {
    const attempt = startupAttempt.current + 1;
    startupAttempt.current = attempt;
    setStartupStatus("checking");
    setStartupError(null);
    setStartupProgress(0.08);

    try {
      await api.health();
      if (startupAttempt.current !== attempt) return;
      setStartupProgress(1);
      setStartupStatus("ready");
    } catch (error) {
      if (startupAttempt.current !== attempt) return;
      const code = error instanceof Error ? error.message : "unknown";
      const message =
        code === "timeout"
          ? "Сервер дар 8 сония ҷавоб надод. Пайвастшавии интернет ва кори серверро санҷед."
          : code === "network"
            ? "Ба сервер пайваст шудан нашуд. Интернет ё суроғаи серверро санҷед."
            : "Сервер хатогӣ баргардонд. Баъдтар аз нав кӯшиш кунед.";
      setStartupProgress(0);
      setStartupError(message);
      setStartupStatus("error");
    }
  }, []);

  const retryStartup = useCallback(async () => {
    // Сессияро ҳам нав мекунем, вале натиҷаи health санҷиши асосии оғоз аст.
    const userRequest = refreshUser();
    await runStartup();
    await userRequest;
  }, [refreshUser, runStartup]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    void runStartup();
  }, [runStartup]);

  /** 💰 Баланси фаврӣ аз ҷавоби даври бозӣ (бе интизори `/me`) */
  const syncBalance = useCallback((value: number) => {
    const next = Number(value);
    setBalance(Number.isFinite(next) ? next : 0);
  }, []);

  const logout = useCallback(() => {
    // 🚪 Аввал токенро дар СЕРВЕР бекор мекунем (сеанс дигар кор намекунад)
    void api.logout();
    setToken(null);
    setUser(null);
    setBalance(0);
    setBalanceLoading(false);
    setIsAdmin(false);
  }, []);

  const t = useCallback((key: string) => translate(lang, key), [lang]);

  const value = useMemo(
    () => ({
      lang,
      setLang,
      t,
      user,
      isAdmin,
      balance,
      balanceLoading,
      authReady,
      startupStatus,
      startupError,
      startupProgress,
      retryStartup,
      refreshUser,
      syncBalance,
      logout,
      setAdmin: setIsAdmin,
      search,
      setSearch,
      theme,
      toggleTheme,
    }),
    [lang, setLang, t, user, isAdmin, balance, balanceLoading, authReady, startupStatus, startupError, startupProgress, retryStartup, refreshUser, syncBalance, logout, search, theme, toggleTheme],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApp(): AppState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}

/** Admin uses Tajik without changing the customer's saved language. */
export function AdminLanguage({ children }: { children: ReactNode }) {
  const app = useApp();
  const value = useMemo(() => ({ ...app, lang: "tj" as const, t: (key: string) => translate("tj", key) }), [app]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
