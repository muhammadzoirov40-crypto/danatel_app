import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Bot,
  ChevronDown,
  CircleCheck,
  CircleX,
  Copy,
  Eye,
  EyeOff,
  Gift,
  History,
  KeyRound,
  Loader2,
  Lock,
  Minus,
  Package,
  Pencil,
  Plus,
  Smartphone,
  Tag,
  Trash2,
  User,
  Users as UsersIcon,
  Wallet,
  X,
} from "lucide-react";
import { api } from "../../api/client";
import type {
  AdminUser,
  BalanceTx,
  TrafficInfo,
  TxKind,
  UserDetails,
  UserSecret,
} from "../../types";
import { STATUS_META, TX_META } from "../../types";
import type { LiveEvent } from "../../hooks/useAdminLive";
import { formatSmNumber } from "../../utils/money";
import { useApp } from "../../context/AppContext";
import { Ic } from "../../components/Icons";
import { copyText } from "../../utils/clipboard";
import UserPrices from "./UserPrices";
import { Collapse } from "../../components/Collapse";
import { SearchInput } from "../../components/admin/Primitives";

/** 👤 Ҳарфи аввали ном барои аватар (инициал). */
function initials(raw: string): string {
  const s = (raw || "").trim();
  if (!s) return "?";
  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return s.slice(0, 2).toUpperCase();
}

/**
 * 👥 Идоракунии баланси корбарон.
 *
 *  - Рӯйхати корбарон бо баланси ҷорӣ
 *  - Тугмаи «Идоракунии баланс» → иловаи маблағ
 *  - Таърихи ҳамаи тағйирот (User, маблағ, сана, Admin, сабаб)
 */
export default function Users({
  live,
  refreshKey,
}: {
  live?: LiveEvent | null;
  refreshKey?: number;
} = {}) {
  const { t, lang } = useApp();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [search, setSearch] = useState("");
  // Корбари кушодашуда барои идоракунӣ
  const [openId, setOpenId] = useState<number | null>(null);
  // 💰 Панели нархҳои ШАХСИИ корбар (нархи кӯҳна + нархи нав — талаби соҳиб 17.11.2026)
  const [priceId, setPriceId] = useState<number | null>(null);
  const [history, setHistory] = useState<{ user: AdminUser; txs: BalanceTx[] } | null>(null);
  // 🔑 Кодҳои даъват + вазъияти парол (як бор ҳангоми кушодан)
  const [secrets, setSecrets] = useState<Record<number, UserSecret>>({});
  const [copiedId, setCopiedId] = useState<number | null>(null);
  // ❌ Несткунӣ: модали тасдиқ «Шумо мутмаин ҳастед?»
  const [delUser, setDelUser] = useState<AdminUser | null>(null);
  const [delBusy, setDelBusy] = useState(false);
  // 🔑 Иваз/нсб кардани пароли корбар (админ) — пароли аслӣ бозхонидан номумкин
  const [pwdId, setPwdId] = useState<number | null>(null);
  const [pwdVal, setPwdVal] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdErr, setPwdErr] = useState("");
  // 👁 Намоиш/пинҳони парол ҳангоми навиштан + нишондодани пароли гузошташуда
  const [pwdShow, setPwdShow] = useState(false);
  const [pwdShown, setPwdShown] = useState<{ id: number; val: string } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  // 🧾 Акордеони корт — танҳо корбари кушодашуда тафсилот мегирад.
  // `detailCache` → ҳар корбар як бор бор мешавад ва то live-update нигоҳ дошта мешавад.
  const [detailId, setDetailId] = useState<number | null>(null);
  const [detailCache, setDetailCache] = useState<
    Record<number, { data: UserDetails; page: number }>
  >({});
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .adminUserSecrets()
      .then((list) => {
        if (alive) setSecrets(Object.fromEntries(list.map((s) => [s.id, s])));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const load = useCallback(async (silent = false) => {
    // 📡 Live/refresh — БЕ skeleton, то корти кушода нафурояд ва ҷой иваз нашавад
    if (!silent) setLoading(true);
    try {
      setUsers(await api.adminUsers());
      setErr("");
    } catch (e) {
      setErr((e as Error)?.message ?? t("error"));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  // 📡 Навсозии зинда: рӯйхат + корти кушодашуда бе reload
  useEffect(() => {
    if (refreshKey != null && refreshKey > 0) void load(true);
  }, [load, refreshKey]);

  /** 🧾 Маълумот танҳо барои корбари кушодашуда ва саҳифаи ҷорӣ */
  const loadDetails = useCallback(
    async (id: number, page: number, append: boolean) => {
      setDetailLoading(true);
      try {
        const data = await api.adminUserDetails(id, 20, page * 20);
        setDetailCache((prev) => {
          const old = prev[id]?.data;
          const merged =
            append && old
              ? { ...data, purchases: [...old.purchases, ...data.purchases] }
              : data;
          return { ...prev, [id]: { data: merged, page } };
        });
      } catch {
        /* корбар дастрас нест — тафсилот холӣ мемонад */
      } finally {
        setDetailLoading(false);
      }
    },
    [],
  );

  const toggleDetails = (id: number) => {
    if (detailId === id) {
      setDetailId(null);
      return;
    }
    setDetailId(id);
    // 🧵 Lazy: танҳо кушоиши аввал API мехонад; баъд аз он cache кор мекунад
    if (!detailCache[id]) void loadDetails(id, 0, false);
  };

  useEffect(() => {
    if (!live) return;
    if (
      live.msg.type === "user_registered" ||
      live.msg.type === "balance_changed" ||
      live.msg.type === "purchase_new" ||
      live.msg.type === "topup_updated"
    ) {
      void load(true);
      // 🔄 Live-update cache-ро бекор мекунад, вале корти кушода кушода мемонад
      if (detailId != null) {
        setDetailCache((prev) => {
          const next = { ...prev };
          delete next[detailId];
          return next;
        });
        void loadDetails(detailId, 0, false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  // ⏱️ Таймери флэш — кӯҳна пок мешавад → флэши дуюм пурра 3.5s нишон дода
  // мешавад (пештар таймери аввал флэши дуюмро зудтар мех кард)
  const flashTimer = useRef<number | null>(null);
  const flash = (m: string) => {
    setMsg(m);
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setMsg(""), 3500);
  };

  const openHistory = async (u: AdminUser) => {
    try {
      const txs = await api.userTransactions(u.id);
      setHistory({ user: u, txs });
    } catch (e) {
      setErr((e as Error)?.message ?? t("error"));
    }
  };

  // ❌ Нест кардани корбар (модали тасдиқ → API; такрорӣ = имкон нест)
  const doDelete = async (u: AdminUser) => {
    if (delBusy) return;
    setDelBusy(true);
    try {
      await api.adminDeleteUser(u.id);
      setDelUser(null);
      setSecrets((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
      flash(t("userDeleted"));
      await load();
    } catch (e) {
      setErr((e as Error)?.message ?? t("error"));
    } finally {
      setDelBusy(false);
    }
  };

  // 🔑 Иваз/нсб кардани парол (админ) — хато ДАР ҷои форма нишон дода мешавад
  const savePwd = async (u: AdminUser) => {
    if (pwdBusy) return;
    setPwdBusy(true);
    setPwdErr("");
    try {
      await api.adminSetUserPassword(u.id, pwdVal);
      // Пароли гузошташуда нишон дода мешавад (танҳо ҳамон чизе, ки худатон
      // навиштед — пароли кӯҳна ҳосс танҳо дорад, бозхонидан номумкин)
      setPwdShown({ id: u.id, val: pwdVal });
      setPwdShow(false);
      setPwdId(null);
      setPwdVal("");
      setSecrets((prev) => {
        const s = prev[u.id];
        return s ? { ...prev, [u.id]: { ...s, has_password: true } } : prev;
      });
      flash(t("pwdChanged"));
    } catch (e) {
      // Сервер: «Парол бояд аз 8 ҳарф…» / «набояд танҳо рақам бошад»…
      setPwdErr((e as Error)?.message ?? t("error"));
    } finally {
      setPwdBusy(false);
    }
  };

  const q = search.trim().toLowerCase();
  // Рақамҳои ҷустҷӯ
  const qd = q.replace(/\D/g, "");
  // «Танҳо рақам» (бо фосила/+/() ҳам) → №id ё телефон ҷустҷӯ мешавад;
  // агар ҲАРФ дошта бошад (масалан коди даъват «OG6F4DER» бо 64) → танҳо
  // ном/номер/код — то коди даъват бо №id-ҳои тасодуфӣ омехта нашавад
  const digitsOnly = qd !== "" && q.replace(/[\s()+\-.\/]/g, "") === qd;
  const qLast9 = qd.slice(-9);
  const filtered = users.filter(
    (u) =>
      !q ||
      (digitsOnly && qd.length >= 3 && (u.phone ?? "").includes(qLast9)) ||
      (u.full_name ?? "").toLowerCase().includes(q) ||
      (u.username ?? "").toLowerCase().includes(q) ||
      (digitsOnly && String(u.id).includes(qd)) ||
      (secrets[u.id]?.referral_code ?? "").toLowerCase().includes(q),
  );

  if (loading) return <div className="card h-40 animate-pulse bg-slate-100" />;

  return (
    <div className="space-y-4">
      {err && <div className="card p-4 text-rose-600 text-sm">{err}</div>}
      {msg && (
        <div className="card p-4 text-emerald-700 bg-emerald-50 border-emerald-200 text-sm inline-flex items-center gap-2">
          <Ic icon={CircleCheck} />
          {msg}
        </div>
      )}

      {/* Ҷустуҷӯ + умумӣ */}
      <div className="card p-3 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[180px]">
          {/* 🔍 икона ДАР дохили padding — ҳеҷ гоҳ ба матн бархӯрд намерасад */}
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Ҷустуҷӯ..."
            ariaLabel={t("search")}
          />
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-semibold text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <span className="inline-flex items-center gap-2">
            <Ic icon={UsersIcon} className="text-brand-600" />
            {t("users")} ({users.length})
          </span>
          <span className="text-xs font-normal text-slate-500">{t("adminNote")}</span>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-slate-500">{t("notFound")}</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((u) => {
              const sec = secrets[u.id];
              return (
              <div key={u.id} className="px-4 py-3">
                {/* 🧾 Сарлавҳаи корт — клик/клавиатура бо аккордеон */}
                <button
                  type="button"
                  id={`user-header-${u.id}`}
                  onClick={() => toggleDetails(u.id)}
                  aria-expanded={detailId === u.id}
                  aria-controls={`user-details-${u.id}`}
                  className="admin-card-head"
                >
                  <span className="inline-flex min-w-0 items-center gap-2">
                    {/* 👤 Аватари доира бо инициал (ҳеҷ emoji) */}
                    <span
                      className="grid shrink-0 place-items-center rounded-full font-bold"
                      style={{
                        width: 32,
                        height: 32,
                        background: "var(--ad-primary-soft)",
                        color: "var(--ad-primary)",
                        fontSize: 12,
                      }}
                      aria-hidden="true"
                    >
                      {initials(u.full_name || u.username || `#${u.id}`)}
                    </span>
                    <b className="truncate text-sm">
                      {u.full_name || u.username || `#${u.id}`}
                    </b>
                    <span className="ad-pill shrink-0">{u.orders_count} харид</span>
                    {(u.total_bonus ?? 0) > 0 && (
                      <span className="ad-pill ad-pill--amber shrink-0">
                        +{formatSmNumber(u.total_bonus)} сомонӣ
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    size={18}
                    aria-hidden="true"
                    className={`admin-chevron ${detailId === u.id ? "is-open" : ""}`}
                  />
                </button>

                <Collapse
                  open={detailId === u.id}
                  id={`user-details-${u.id}`}
                  labelledBy={`user-header-${u.id}`}
                >
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-[160px]">
                    <div className="font-medium text-sm flex items-center gap-1.5">
                      {u.full_name || u.username || `#${u.id}`}
                      {u.is_admin && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-100 text-brand-700">
                          {t("admin")}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 inline-flex items-center gap-3 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Ic icon={Smartphone} size="xs" className="text-slate-400" />
                        {u.phone || "—"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Ic icon={Package} size="xs" className="text-slate-400" />
                        {u.orders_count}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                        <Ic icon={Gift} size="xs" className="text-amber-500" />
                        +{formatSmNumber(u.total_bonus ?? 0)} сомонӣ
                      </span>
                    </div>

                    {/* 🔑 Коди даъват + вазъияти парол (талаби соҳиб) */}
                    <div className="mt-1.5 flex items-center gap-2 flex-wrap text-[11px]">
                      {sec ? (
                        <>
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <Ic icon={KeyRound} size="xs" className="text-slate-400" />
                            {t("refCodeLabel")}:
                            <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono">
                              {sec.referral_code}
                            </code>
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await copyText(sec.referral_code);
                                if (ok) {
                                  setCopiedId(u.id);
                                  window.setTimeout(
                                    () => setCopiedId((v) => (v === u.id ? null : v)),
                                    1500,
                                  );
                                }
                              }}
                              aria-label={`${t("copy")}: ${sec.referral_code}`}
                              title={t("copy")}
                              className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100 active:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
                            >
                              <Ic icon={copiedId === u.id ? CircleCheck : Copy} size="xs" />
                            </button>
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full ${
                              sec.has_password
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            <Ic icon={Lock} size="xs" />
                            {sec.has_password ? t("pwdSet") : t("pwdNotSet")}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPwdId(pwdId === u.id ? null : u.id);
                              setPwdVal("");
                              setPwdErr("");
                              setPwdShow(false);
                            }}
                            aria-expanded={pwdId === u.id}
                            aria-label={`${t("setPwd")}: ${u.full_name || u.phone || `#${u.id}`}`}
                            title={t("setPwd")}
                            className="p-1 rounded text-slate-400 hover:text-brand-600 hover:bg-brand-50 active:bg-brand-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
                          >
                            <Ic icon={Pencil} size="xs" />
                          </button>
                        </>
                      ) : (
                        <span className="text-slate-300" aria-hidden="true">
                          …
                        </span>
                      )}
                    </div>

                    {/* 🔑 Формаи ивазкунии парол — танҳо барои як корбар кушода */}
                    {pwdId === u.id && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void savePwd(u);
                        }}
                        className="mt-2 flex flex-col sm:flex-row gap-1.5"
                      >
                        <div className="relative flex-1">
                          <input
                            type={pwdShow ? "text" : "password"}
                            value={pwdVal}
                            onChange={(e) => {
                              setPwdVal(e.target.value);
                              setPwdErr("");
                            }}
                            placeholder={t("newPwd")}
                            aria-label={`${t("newPwd")}: ${u.full_name || u.phone || `#${u.id}`}`}
                            autoComplete="new-password"
                            autoFocus
                            className="input w-full !py-2 !pr-9 text-xs"
                          />
                          {/* 👁 Нишон додан/пинҳон — то корбин бидонад чӣ менависад */}
                          <button
                            type="button"
                            onClick={() => setPwdShow((v) => !v)}
                            aria-label={pwdShow ? t("hidePwd") : t("showPwd")}
                            aria-pressed={pwdShow}
                            title={pwdShow ? t("hidePwd") : t("showPwd")}
                            disabled={pwdBusy}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-brand-600 hover:bg-brand-50 active:bg-brand-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
                          >
                            <Ic icon={pwdShow ? EyeOff : Eye} size="xs" />
                          </button>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="submit"
                            disabled={pwdBusy}
                            className="btn-primary text-xs px-3 py-2 whitespace-nowrap"
                          >
                            {pwdBusy ? (
                              <Ic icon={Loader2} className="animate-spin" />
                            ) : (
                              <Ic icon={KeyRound} size="xs" />
                            )}
                            {t("save")}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPwdId(null);
                              setPwdVal("");
                              setPwdErr("");
                              setPwdShow(false);
                            }}
                            disabled={pwdBusy}
                            className="btn-ghost text-xs px-3 py-2 whitespace-nowrap"
                          >
                            {t("cancel")}
                          </button>
                        </div>
                        {pwdErr && (
                          <p role="alert" className="w-full text-[11px] text-rose-600">
                            {pwdErr}
                          </p>
                        )}
                      </form>
                    )}

                    {/* 👁 Пароли гузошташуда нишон дода мешавад — танҳо ҳамон чизе,
                        ки худатон навиштед (пароли кӯҳнаи корбар: ҳосс танҳо,
                        бозхонидан номумкин). Нусха барои додан ба корбар. */}
                    {pwdShown?.id === u.id && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
                        <span className="text-emerald-700 font-medium">
                          {t("password")}:
                        </span>
                        <code className="rounded bg-white px-1.5 py-0.5 font-mono text-slate-800 select-all">
                          {pwdShown.val}
                        </code>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyText(pwdShown.val);
                            if (ok) {
                              setCopiedPwd(true);
                              window.setTimeout(() => setCopiedPwd(false), 1500);
                            }
                          }}
                          aria-label={`${t("copy")}: ${pwdShown.val}`}
                          title={t("copy")}
                          className="p-1 rounded text-slate-500 hover:text-emerald-700 hover:bg-white active:bg-emerald-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
                        >
                          <Ic icon={copiedPwd ? CircleCheck : Copy} size="xs" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPwdShown(null)}
                          aria-label={t("close")}
                          title={t("close")}
                          className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-white active:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
                        >
                          <Ic icon={X} size="xs" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 💰 Баланс */}
                  <div className="text-right">
                    <div className="text-[11px] text-slate-400">{t("currentBalance")}</div>
                    <div
                      className={`font-bold text-sm ${
                        Number(u.balance) > 0 ? "text-emerald-600" : "text-slate-400"
                      }`}
                    >
                      {formatSmNumber(u.balance)} сомонӣ
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-1.5 w-full sm:w-auto sm:ml-auto">
                    <button
                      onClick={() => setOpenId(openId === u.id ? null : u.id)}
                      aria-expanded={openId === u.id}
                      className="btn-primary text-xs px-3 py-1.5 justify-center w-full sm:w-auto whitespace-nowrap"
                    >
                      <Ic icon={Wallet} size="xs" />
                      {t("manageBalance")}
                    </button>
                    {/* 💰 Нархҳои шахсии ҳамин корбар (кӯҳна + нав) */}
                    <button
                      onClick={() => setPriceId(priceId === u.id ? null : u.id)}
                      aria-expanded={priceId === u.id}
                      aria-label={`${t("userPricesBtn")}: ${u.full_name || u.phone || `#${u.id}`}`}
                      className="btn-ghost text-xs px-3 py-1.5 justify-center w-full sm:w-auto whitespace-nowrap"
                    >
                      <Ic icon={Tag} size="xs" />
                      {t("userPricesBtn")}
                    </button>
                    <button
                      onClick={() => void openHistory(u)}
                      className="btn-ghost text-xs px-3 py-1.5 justify-center w-full sm:w-auto whitespace-nowrap"
                    >
                      <Ic icon={History} size="xs" />
                      {t("history")}
                    </button>
                    {/* ❌ Несткунӣ: модали тасдиқ → баъд API */}
                    <button
                      onClick={() => setDelUser(u)}
                      aria-label={`${t("deleteUser")}: ${u.full_name || u.phone || `#${u.id}`}`}
                      title={t("deleteUser")}
                      className="btn-ghost text-rose-600 hover:text-rose-700 text-xs px-3 py-1.5 justify-center w-full sm:w-auto whitespace-nowrap"
                    >
                      <Ic icon={Trash2} size="xs" />
                      {t("delete")}
                    </button>
                  </div>
                </div>

                {/* Формаи иловаи баланс */}
                {openId === u.id && (
                  <AddBalanceForm
                    user={u}
                    t={t}
                    onDone={async (m) => {
                      setOpenId(null);
                      flash(m);
                      await load();
                    }}
                  />
                )}

                {/* 💰 Нархҳои шахсии корбар: кӯҳна (умумӣ) + нав (таъини админ) */}
                {priceId === u.id && <UserPrices user={u} flash={flash} />}

                {/* 🧾 Тафсилот — ТАНҲО корбари кушодашуда */}
                <UserDetailsBlock
                  details={detailCache[u.id]?.data ?? null}
                  loading={detailLoading && detailId === u.id}
                  page={detailCache[u.id]?.page ?? 0}
                  onMore={() =>
                    void loadDetails(u.id, (detailCache[u.id]?.page ?? 0) + 1, true)
                  }
                  t={t}
                />
                </Collapse>
              </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Таърихи баланс */}
      {history && (
        <TxModal data={history} t={t} onClose={() => setHistory(null)} />
      )}

      {/* ❌ Тасдиқи несткунии корбар */}
      {delUser && (
        <ConfirmDeleteModal
          user={delUser}
          t={t}
          busy={delBusy}
          onCancel={() => !delBusy && setDelUser(null)}
          onConfirm={() => void doDelete(delUser)}
        />
      )}
    </div>
  );
}

const CHANNEL_LABEL: Record<string, string> = {
  invite: "channelInvite",
  telegram: "channelTelegram",
  instagram: "channelInstagram",
  direct: "channelDirect",
  other: "channelOther",
};

function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("tj-TJ", { dateStyle: "short", timeStyle: "short" });
}

/** 🧾 Тафсилоти як корбар (ҷамъи харид, манбаъ, рӯйхати харидҳо). */
function UserDetailsBlock({
  details,
  loading,
  onMore,
  t,
}: {
  details: UserDetails | null;
  loading: boolean;
  page: number;
  onMore: () => void;
  t: (key: string) => string;
}) {
  if (!details) {
    return (
      <div className="admin-detail-empty">
        {loading ? <Loader2 size={16} className="animate-spin" /> : "—"}
      </div>
    );
  }
  const tr: TrafficInfo | null = details.traffic;
  const field = (label: string, value: string | null | undefined) => (
    <div className="admin-detail-field">
      <span>{label}</span>
      <b>{value || "—"}</b>
    </div>
  );

  return (
    <div className="admin-detail">
      <div className="grid grid-cols-2 gap-2">
        <div className="admin-detail-tile">
          <span>{t("totalPurchases")}</span>
          <b>{formatSmNumber(details.total_sum_tjs)} сомонӣ</b>
        </div>
        <div className="admin-detail-tile">
          <span>{t("purchaseCount")}</span>
          <b>{details.purchases_total}</b>
        </div>
      </div>

      <div className="admin-detail-section">
        <h4>{t("fromWhere")}</h4>
        <div className="admin-detail-grid">
          {field(
            t("fromWhere"),
            tr ? t(CHANNEL_LABEL[tr.channel] ?? "channelOther") : "—",
          )}
          {field(t("refCodeLabel"), tr?.referral_code)}
          {field("Кишвар", tr?.country)}
          {field("Шаҳр", tr?.city)}
          {field("Дастгоҳ", tr?.device)}
          {field("Браузер", tr?.browser)}
          {field("IP", tr?.ip_masked)}
          {field(t("date"), fmtDate(tr?.created_at))}
        </div>
      </div>

      <div className="admin-detail-section">
        <h4>{t("whatBought")}</h4>
        {details.purchases.length === 0 ? (
          <p className="admin-detail-empty">{t("noPurchases")}</p>
        ) : (
          <ul className="admin-detail-list">
            {details.purchases.map((p) => (
              <li key={p.id} className="admin-detail-row">
                <div className="min-w-0">
                  <b className="block truncate text-sm">{p.product_name}</b>
                  <span className="text-xs text-slate-500">{fmtDate(p.created_at)}</span>
                </div>
                <div className="text-right">
                  <b className="block text-sm text-emerald-600 dark:text-emerald-400">
                    {formatSmNumber(p.price_tjs)} сомонӣ
                  </b>
                  <span className="badge bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {t(STATUS_META[p.status as keyof typeof STATUS_META]?.key ?? "status")}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        {details.purchases.length < details.purchases_total && (
          <button
            type="button"
            onClick={onMore}
            disabled={loading}
            className="btn-ghost mt-2 w-full text-xs"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : null}
            {t("more")}
          </button>
        )}
      </div>
    </div>
  );
}

/** Формаи иловаи маблағ ба баланси корбар */
function AddBalanceForm({
  user: u,
  t,
  onDone,
}: {
  user: AdminUser;
  t: (k: string) => string;
  onDone: (msg: string) => void;
}) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  /** Як амал: «+ Илова» ё «− Буриш» — як форма, ду тугма */
  const run = async (dir: "add" | "deduct") => {
    setErr("");
    const n = Number(amount);
    if (!amount || Number.isNaN(n) || n <= 0) {
      setErr(t("invalidAmount") || t("requiredField"));
      return;
    }
    setBusy(true);
    try {
      if (dir === "add") {
        await api.addBalance(u.id, n, reason.trim() || undefined);
      } else {
        await api.deductBalance(u.id, n, reason.trim() || undefined);
      }
      onDone(
        dir === "add"
          ? `${t("balanceAdded")}: +${formatSmNumber(n)} сомонӣ → ${u.full_name || u.phone || "#" + u.id}`
          : `${t("balanceDeducted")}: −${formatSmNumber(n)} сомонӣ → ${u.full_name || u.phone || "#" + u.id}`,
      );
    } catch (e2) {
      setErr((e2 as Error)?.message ?? t("error"));
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run("add");
  };

  return (
    <form
      onSubmit={submit}
      className="mt-3 rounded-2xl border border-brand-200 bg-gradient-to-b from-brand-50 to-white p-3.5"
    >
      <div className="text-xs font-semibold text-brand-800 mb-2 inline-flex items-center gap-1.5">
        <Ic icon={Wallet} size="xs" />
        {t("manageBalance")} — {u.full_name || u.phone || `#${u.id}`}
      </div>

      {err && (
        <div role="alert" className="mb-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-start gap-2">
          <Ic icon={CircleX} size="xs" className="text-rose-500 mt-0.5" />
          <span>{err}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <label className="label">{t("amount")} (сомонӣ)</label>
          <input
            className="input !py-2 text-sm"
            inputMode="decimal"
            placeholder="50"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label">{t("reasonOptional")}</label>
          <input
            className="input !py-2 text-sm"
            placeholder={t("reason")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </div>

      {/* Пешнамоиш — ҳам илова ҳам буриш (духӯра дар 320px, намебурад) */}
      {amount && !Number.isNaN(Number(amount)) && Number(amount) > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
          <span>
            {t("currentBalance")}:{" "}
            <b className="text-slate-800">{Number(u.balance).toFixed(2)}</b>
          </span>
          <span className="text-slate-300" aria-hidden>
            ·
          </span>
          <span>
            + {Number(amount).toFixed(2)} →{" "}
            <b className="text-emerald-600">
              {(Number(u.balance) + Number(amount)).toFixed(2)}
            </b>
          </span>
          <span className="text-slate-300" aria-hidden>
            ·
          </span>
          <span>
            − {Number(amount).toFixed(2)} →{" "}
            <b className="text-rose-600">
              {(Number(u.balance) - Number(amount)).toFixed(2)}
            </b>
          </span>
          <span className="text-slate-400">сомонӣ</span>
        </div>
      )}

      {/* 📱 320px: Илова = сатри пурра, Буриш + Бекор = 2 ҷуфт — ҳеҷ
          тугма намебурад («Бекор кардан» қаблан аз рости корт хориҷ буд) */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:gap-2">
        <button
          type="submit"
          disabled={busy}
          className="btn-primary col-span-2 justify-center text-xs px-4 py-2.5 leading-tight sm:py-2"
        >
          {busy ? (
            <>
              <Ic icon={Loader2} className="animate-spin" /> {t("loading")}
            </>
          ) : (
            <>
              <Ic icon={Plus} size="xs" />
              {t("addBalance")}
            </>
          )}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run("deduct")}
          className="btn bg-rose-600 text-xs px-3 py-2.5 text-center leading-tight text-white hover:bg-rose-700 disabled:opacity-50 sm:px-4 sm:py-2"
          aria-label={t("deductBalance")}
        >
          <Ic icon={Minus} size="xs" />
          {t("deductBalance")}
        </button>
        <button
          type="button"
          onClick={() => onDone("")}
          className="btn-ghost justify-center text-xs px-3 py-2.5 leading-tight sm:py-2"
        >
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}

/** ❌ Модали тасдиқи несткунии корбар */
function ConfirmDeleteModal({
  user,
  t,
  busy,
  onCancel,
  onConfirm,
}: {
  user: AdminUser;
  t: (k: string) => string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/45 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-delete-title"
        aria-describedby="confirm-delete-text"
        className="card w-full max-w-sm p-5"
      >
        <div
          id="confirm-delete-title"
          className="inline-flex items-center gap-2 font-semibold text-sm text-rose-600"
        >
          <Ic icon={Trash2} size="sm" />
          {t("deleteUser")}
        </div>
        <p id="confirm-delete-text" className="mt-3 text-sm text-slate-700 dark:text-slate-200">
          Шумо мутмаин ҳастед?
        </p>
        <p className="mt-1 text-xs text-slate-500 break-words">
          {user.full_name || user.username || `#${user.id}`}
          {user.phone ? ` · ${user.phone}` : ""}
        </p>
        <div className="mt-5 flex gap-2 justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            autoFocus
            className="btn-ghost text-xs px-3 py-2 min-h-[44px]"
          >
            {t("cancel")}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="btn-danger text-xs px-3 py-2 min-h-[44px] inline-flex items-center gap-1.5"
          >
            {busy ? (
              <Ic icon={Loader2} className="animate-spin" size="xs" />
            ) : (
              <Ic icon={Trash2} size="xs" />
            )}
            {t("delete")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Модали таърихи тағйирот */
function TxModal({
  data,
  t,
  onClose,
}: {
  data: { user: AdminUser; txs: BalanceTx[] };
  t: (k: string) => string;
  onClose: () => void;
}) {
  // Ранг/иконкаи навъҳо аз ягонаи манбаи TX_META (на дубликати emoji)
  const metaOf = (kind: TxKind) => TX_META[kind] ?? TX_META.credit;

  // Пӯшидани модал бо Escape (дастрасӣ барои клавиатура)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 grid place-items-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("transactionHistory")}
        className="card w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col"
      >
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-sm inline-flex items-center gap-2">
              <Ic icon={History} className="text-brand-600" />
              {t("transactionHistory")}
            </div>
            <div className="text-xs text-slate-500">
              {data.user.full_name || data.user.phone || `#${data.user.id}`} ·{" "}
              {t("currentBalance")}:{" "}
              <b>{formatSmNumber(data.user.balance)} сомонӣ</b>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label={t("close")}
            className="grid place-items-center w-8 h-8 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          >
            <Ic icon={X} />
          </button>
        </div>

        <div className="overflow-y-auto divide-y divide-slate-100">
          {data.txs.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-sm">
              {t("noHistory")}
            </div>
          ) : (
            data.txs.map((x) => {
              const m = metaOf(x.kind as TxKind);
              const MIcon = m.icon;
              const sign = Number(x.amount) >= 0 ? "+" : "";
              return (
                <div key={x.id} className="px-4 py-3 flex items-start gap-3">
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded ${m.cls} shrink-0 mt-0.5`}
                  >
                    <Ic icon={MIcon} size="xs" strokeWidth={2.5} />
                    {t(x.kind)}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm">
                      <b>
                        {sign}
                        {Number(x.amount).toFixed(2)}
                      </b>{" "}
                      <span className="text-slate-500">сомонӣ</span>
                      {x.order_id && (
                        <span className="text-xs text-slate-400">
                          {" "}
                          · {t("forOrder")} #{x.order_id}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {t("afterPayment")}: {Number(x.balance_after).toFixed(2)}
                      {x.reason && <> · {x.reason}</>}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs text-slate-400">
                      {x.created_at?.slice(0, 16).replace("T", " ")}
                    </div>
                    <div className="text-[11px] text-slate-500 inline-flex items-center justify-end gap-1">
                      <Ic
                        icon={x.admin_name ? User : Bot}
                        size="xs"
                        className="text-slate-400"
                      />
                      {x.admin_name ? x.admin_name : t("system")}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
