import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  CircleCheck,
  ExternalLink,
  Gift,
  ImagePlus,
  Loader2,
  PartyPopper,
  Send,
  Timer,
  TriangleAlert,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { openRealtime } from "../api/realtime";
import { useApp } from "../context/AppContext";
import type {
  Topup,
  TopupBonusPreview,
  TopupBonusTier,
  TopupBonusTiers,
  TopupPrepare,
} from "../types";
import { GoldCoin, Ic } from "./Icons";
import { useReducedMotion, useToast } from "./ui/micro";

interface Props {
  open: boolean;
  onClose: () => void;
  /** 🎁 Маблағи пешазинтихобшуда — аз корти бонусӣ («Пур кардан») */
  initialAmount?: number | null;
}

const PRESETS = [20, 50, 100, 200, 500, 1000];

/** 💳 Маҳдудияти пардохти DC City: 10 … 1000 сомонӣ (бо backend якхела —
 *  server-side дар `parse_amount` ҳамон маҳдудият аст). */
const MIN_TJS = 10;
const MAX_TJS = 1000;

const STATUS_LABEL: Record<Topup["status"], string> = {
  awaiting_receipt: "topupAwaiting",
  pending: "topupWaitReview",
  approved: "topupApproved",
  rejected: "topupRejected",
  reverted: "topupReverted",
  expired: "topupExpiredShort",
};

const STATUS_CLS: Record<Topup["status"], string> = {
  awaiting_receipt: "bg-sky-100 text-sky-800",
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-100 text-emerald-800",
  rejected: "bg-rose-100 text-rose-800",
  reverted: "bg-violet-100 text-violet-800",
  expired: "bg-slate-200 text-slate-600",
};

/**
 * 💳 Пур кардани баланс:
 * 1️⃣ маблағ → линки пардохти DC City (pay.dc.tj)
 * 2️⃣ расми чек дар давоми 1 дақиқа → ТАНҲО ДАЛЕЛ (талаби соҳиб:
 *    «то пул ба корти ман накунад — баланс пур нашавад»): баланс
 *    танҳо пас аз расидани пули воқеӣ меафзад (пуш DC худкор /
 *    тасдиқи админ аз панели веб)
 * 3️⃣ Telegram танҳо хабар медиҳад (бе тугмаҳои қабул/рад)
 */
export default function TopUpModal({ open, onClose, initialAmount }: Props) {
  const { user, balance, lang, t, refreshUser } = useApp();
  const toast = useToast();
  const reduced = useReducedMotion();
  // маблағ
  const [amount, setAmount] = useState<number>(50);
  const [custom, setCustom] = useState<string>("50");
  // қадамҳо
  const [step, setStep] = useState<"amount" | "pay" | "done">("amount");
  const [prepared, setPrepared] = useState<TopupPrepare | null>(null);
  const [left, setLeft] = useState(0); // сонияҳо то охири вақти чек
  // чек
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<Topup | null>(null);
  const [requests, setRequests] = useState<Topup[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  // 🎁 Бонуси пур кардан — ҳама аз сервер, ҲЕҘ ГОҲ сахт навишта нашудааст
  const [bonusTiers, setBonusTiers] = useState<TopupBonusTiers | null>(null);
  const [bonusPreview, setBonusPreview] = useState<TopupBonusPreview | null>(null);
  const [expectedBonus, setExpectedBonus] = useState<number>(0);
  const [grantedBonus, setGrantedBonus] = useState<number | null>(null);
  const bonusChecked = useRef(false);

  const fmt = (value: number) =>
    Number(value || 0).toLocaleString("tj-TJ", { maximumFractionDigits: 2 });

  const loadRequests = useCallback(async () => {
    if (!user) return;
    try {
      const rows = await api.myTopups();
      setRequests(rows);
      // агар дархости фаъоли бе чек монда бошад → қадамро идома медиҳем
      const active = rows.find(
        (r) =>
          r.status === "awaiting_receipt" &&
          r.receipt_deadline &&
          new Date(r.receipt_deadline).getTime() > Date.now() &&
          r.dc_payment_url,
      );
      if (active) {
        setPrepared({
          id: active.id,
          amount_tjs: active.amount_tjs,
          payment_url: active.dc_payment_url!,
          receipt_deadline: active.receipt_deadline!,
        });
        setStep("pay");
      }
    } catch {
      /* рӯйхат гирифт нашуд — хатогӣ нишон намедиҳем */
    }
  }, [user]);

  // Пӯшидани модал бо Escape + боргирии дархостҳои корбар
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    void loadRequests();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, loadRequests]);

  // 🎁 Ҳангоми кушодани модал — ҳолатҳои бонус аз нав оғоз мешаванд
  useEffect(() => {
    if (!open) return;
    setGrantedBonus(null);
    bonusChecked.current = false;
  }, [open]);

  // 🎁 Сатҳҳои бонус аз сервер (тибқи танзими админ — ҲЕҘ ГОҲ фикри фронт)
  useEffect(() => {
    if (!open) return;
    let alive = true;
    api
      .topupBonusTiers()
      .then((d) => {
        if (alive) setBonusTiers(d);
      })
      .catch(() => {
        if (alive) setBonusTiers(null);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  // 🎁 Пешниҳоди бонус барои маблағи ҷорӣ — сервер ҳисоб мекунад,
  //    фронт ТАНҲО нишон медиҳад (debounce 250ms → бе трафики беҳуда)
  useEffect(() => {
    if (!open || !(amount > 0)) {
      setBonusPreview(null);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      api
        .topupBonusPreview(amount)
        .then((d) => {
          if (alive) setBonusPreview(d);
        })
        .catch(() => {
          if (alive) setBonusPreview(null);
        });
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [open, amount]);

  // 🎁 Маблағи пешазинтихобшуда аз корти бонусӣ («Пур кардан»)
  useEffect(() => {
    if (!open || !initialAmount || initialAmount <= 0) return;
    setAmount(initialAmount);
    setCustom(String(initialAmount));
  }, [open, initialAmount]);

  // 🎁 Нигоҳ доштани бонуси пешакӣ барои қадами «Фиристода шуд»
  useEffect(() => {
    if (!bonusPreview) return;
    setExpectedBonus(bonusPreview.enabled ? Number(bonusPreview.bonus) : 0);
  }, [bonusPreview]);

  // 🎁 Баъди ТАСДИҚИ пуркуни — мебинем, оё бонус дода шуд →
  //    тости «Бонус: +30 sm» + ҷашн (только дар ҳақиқӣ, на пешакӣ)
  useEffect(() => {
    if (!open || !prepared || bonusChecked.current) return;
    const approved = requests.find(
      (r) => r.id === prepared.id && r.status === "approved",
    );
    if (!approved) return;
    bonusChecked.current = true;
    api
      .topupBonusHistory(20, 0)
      .then((h) => {
        const grant = h.items.find(
          (i) =>
            i.balance_request_id === prepared.id && i.status === "credited",
        );
        const value = grant ? Number(grant.bonus_amount) : 0;
        if (value > 0) {
          setGrantedBonus(value);
          toast(
            t("topupBonusGrantedToast").replace("{bonus}", fmt(value)),
            "success",
          );
        }
      })
      .catch(() => {
        bonusChecked.current = false; // дубра кӯшиш мекунем
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requests, open, prepared]);

  // 📡 Зиндаи обновит (WebSocket): қабул (пуш DC / админ) / рад / бозгирӣ →
  //    фавран рӯйхат + баланси нав, БЕ ягон refresh ё калидаи дастӣ.
  //    Танҳо ЯК пайваст барои мӯҳлати кушодани модал: тағйири объектҳои
  //    user/loadRequests боиси reconnect намешавад (гум шудани event).
  const rtHandler = useRef<() => void>(() => {});
  rtHandler.current = () => {
    void loadRequests();
    void refreshUser();
  };
  const hasUser = !!user;
  useEffect(() => {
    if (!open || !hasUser) return;
    return openRealtime(() => rtHandler.current());
  }, [open, hasUser]);

  // ⏱ Шумораи воз барои чек: 1 сония = 1 тик
  useEffect(() => {
    if (step !== "pay" || !prepared) return;
    const tick = () => {
      const ms = new Date(prepared.receipt_deadline).getTime() - Date.now();
      setLeft(Math.max(0, Math.ceil(ms / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [step, prepared]);

  if (!open) return null;

  const expired = step === "pay" && left <= 0;
  const mmss = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  const handleSelect = (val: number) => {
    setAmount(val);
    setCustom(String(val));
  };

  const handleCustomChange = (val: string) => {
    setCustom(val);
    const num = parseFloat(val);
    setAmount(!isNaN(num) && num > 0 ? num : 0);
  };

  /** 🚦 Маблағ дар ҳудуд 10…1000 аст? (тугмаи пардохт ҳаминро истифода мебарад) */
  const inRange = amount >= MIN_TJS && amount <= MAX_TJS;

  /** ⚠️ Хатогии эҳтимолӣ барои нишон додан пеш аз фиристодан */
  const rangeErr =
    amount > 0 && !inRange
      ? lang === "ru"
        ? `Сумма должна быть от ${MIN_TJS} до ${MAX_TJS} сомони`
        : `Маблағ бояд аз ${MIN_TJS} то ${MAX_TJS} сомонӣ бошад`
      : "";

  /** 🎁 Сатҳҳои бонус фаъоланд? — танҳо аз сервер (на аз фронт) */
  const bonusActive = !!bonusTiers?.enabled && bonusTiers.tiers.length > 0;
  const tierList: TopupBonusTier[] = bonusActive ? bonusTiers!.tiers : [];
  /** 🎁 Нишонаи «Бештар фоида» — сатҳе, ки бонуси калонтарин медиҳад */
  const maxBonus = tierList.reduce(
    (m, x) => Math.max(m, Number(x.bonus_amount)),
    0,
  );
  const bestTier: TopupBonusTier | null =
    tierList.find((x) => Number(x.bonus_amount) === maxBonus) ?? null;

  // 1️⃣ Омодасозии пардохт → кушодани саҳифаи pay.dc.tj
  const handlePrepare = async () => {
    if (!user || sending) return; // як дафъа — бе дубликация
    if (!(amount > 0)) {
      setErr(lang === "ru" ? "Введите сумму" : "Маблағро ворид кунед");
      return;
    }
    if (!inRange) {
      setErr(rangeErr);
      return;
    }
    setErr("");
    setSending(true);
    try {
      const p = await api.prepareTopup(amount);
      setPrepared(p);
      setStep("pay");
      window.open(p.payment_url, "_blank"); // саҳифаи пардохт
      await loadRequests();
    } catch (e) {
      setErr(
        e instanceof Error
          ? e.message
          : lang === "ru"
            ? "Ошибка отправки"
            : "Хатогӣ ҳангоми фиристодан",
      );
    } finally {
      setSending(false);
    }
  };

  // 2️⃣ Расми чек → далел (pending) + хабар ба Telegram (бе тугмаҳо)
  const handleSendReceipt = async () => {
    if (!prepared || !file || sending || expired) return;
    setSending(true);
    setErr("");
    try {
      const req = await api.submitTopupReceipt(prepared.id, file);
      setDone(req);
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      await loadRequests();
    } catch (e) {
      setErr(
        e instanceof Error
          ? e.message
          : lang === "ru"
            ? "Ошибка отправки"
            : "Хатогӣ ҳангоми фиристодан",
      );
    } finally {
      setSending(false);
    }
  };

  const backToAmount = () => {
    setStep("amount");
    setPrepared(null);
    setFile(null);
    setErr("");
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    /* 🔵 Overlay: торики + blur — қисми поёнро нопайдар мекунад.
       z-[60] > z-50-и BottomNav → навигатсияи поёнӣ ҳангоми кушодани
       модалка аз боло намебарояд */
    <div className="fixed inset-0 z-[60] grid place-items-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="ios-sheet relative w-full max-w-md p-5 sm:p-6 max-h-[92dvh] overflow-y-auto overscroll-contain"
        role="dialog"
        aria-modal="true"
        aria-label={lang === "ru" ? "Пополнение баланса" : "Пур кардани баланс"}
      >
        <div className="ios-grabber" aria-hidden />

        {/* Тугмаи пӯшидан — доираи равшан, дастрасии калон (44px тавсия).
            z-10 → аз сатри сарлавҳа (`relative`) боло, вагарна сарлавҳа
            кликро мепӯшонад ва ✕ кор намекард */}
        <button
          onClick={onClose}
          aria-label={t("close")}
          className="absolute top-4 right-4 z-10 grid place-items-center w-9 h-9 rounded-full
                     bg-slate-100/90 text-slate-500 ring-1 ring-slate-200/80
                     hover:bg-slate-200 hover:text-slate-700 active:scale-95 transition
                     focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
        >
          <Ic icon={X} />
        </button>

        {/* Сарлавҳа: иконка-плита + матн бо типографияи фишурда.
            Майдатар (талаби соҳиб: «inro kame maydatar navis»): 48→40px,
            18.4→15px, зерлавҳа 11→10px — дар 320px сарлавҳа аз 2 сатр ба 1 мегузарад */}
        <div className="relative flex items-center gap-3 mb-4 pr-10">
          <div
            className="grid place-items-center w-10 h-10 shrink-0 rounded-xl
                       bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-600 text-white
                       shadow-[0_10px_22px_-8px_rgba(37,99,235,0.75)] ring-1 ring-white/25"
          >
            <Ic icon={step === "pay" ? Timer : Send} size="lg" strokeWidth={2.5} />
          </div>
          <div className="min-w-0">
            <h2 className="text-[15px] leading-snug font-extrabold tracking-[-0.01em] text-slate-900">
              {lang === "ru" ? "Пополнение баланса" : "Пур кардани баланс"}
            </h2>
            <p className="mt-0.5 text-[10px] sm:text-[11px] leading-snug font-medium text-slate-500">
              {lang === "ru"
                ? "Оплата DC City (pay.dc.tj) в сомони"
                : "Пардохти DC City (pay.dc.tj) бо сомонӣ"}
            </p>
          </div>
        </div>

        {done ? (
          /* ============ 3️⃣ ДАРХОСТ ФИРИСТОДА ШУД ============ */
          <div className="relative text-center py-2">
            {/* 🎉 Конфетти танҳо ҳангоми воқеан дода шудани бонус
                ва бе режими «кам кардани ҳаракат» */}
            {grantedBonus !== null && grantedBonus > 0 && !reduced && (
              <Confetti />
            )}
            <div
              className={`grid place-items-center w-14 h-14 mx-auto rounded-2xl mb-3 ${
                grantedBonus
                  ? "bg-amber-100 text-amber-600"
                  : "bg-emerald-100 text-emerald-600"
              }`}
            >
              <Ic
                icon={grantedBonus ? PartyPopper : CircleCheck}
                size="xl"
                strokeWidth={2}
              />
            </div>
            <h3 className="font-black text-slate-900 mb-1">{t("topupSent")}</h3>
            <p className="text-xs text-slate-500 mb-2">
              #{done.id} · {Number(done.amount_tjs).toLocaleString("tj-TJ")} сомонӣ
            </p>
            <span
              className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold ${STATUS_CLS[done.status]}`}
            >
              {t(STATUS_LABEL[done.status])}
            </span>

            {/* 🎁 Сатри бонус: аввал «ҳангоми тасдиқ», баъд маблағи воқеӣ */}
            {expectedBonus > 0 || (grantedBonus !== null && grantedBonus > 0) ? (
              <div
                aria-live="polite"
                className={`mt-3 rounded-2xl border px-3.5 py-3 text-[13px] font-extrabold tabular-nums ${
                  grantedBonus !== null && grantedBonus > 0
                    ? "bg-amber-50 border-amber-200 text-amber-800"
                    : "bg-sky-50 border-sky-200 text-sky-800"
                }`}
              >
                {grantedBonus !== null && grantedBonus > 0 ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Ic icon={Gift} size="xs" />
                    {t("topupBonusGrantedToast").replace(
                      "{bonus}",
                      fmt(grantedBonus),
                    )}
                  </span>
                ) : (
                  t("topupBonusPending").replace("{bonus}", fmt(expectedBonus))
                )}
              </div>
            ) : null}

            <div className="mt-5 space-y-2">
              <button
                onClick={backToAmount}
                className="w-full btn btn-primary text-sm"
              >
                {lang === "ru" ? "Новая заявка" : "Дархости нав"}
              </button>
              <button
                onClick={onClose}
                className="w-full btn text-sm bg-slate-100 text-slate-700"
              >
                {t("close")}
              </button>
            </div>
          </div>
        ) : step === "amount" ? (
          /* ============ 1️⃣ ИНТИХОБИ МАБЛАҒ ============ */
          <>
            {/* Ҳолати корбар — картти glass бо кикер + рақами калон.
                320px: телефон дар як сатр (nowrap), «сомонӣ» зери рақам → ҳеҷ печидан */}
            {user ? (
              <div className="mb-5 rounded-2xl bg-gradient-to-br from-slate-50 to-slate-100/70 border border-slate-200/80 p-3.5 sm:p-4 flex items-center justify-between gap-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400 whitespace-nowrap">
                    {lang === "ru" ? "Текущий баланс:" : "Баланси ҷорӣ:"}
                  </div>
                  <div className="mt-1 text-[13px] sm:text-sm font-bold tabular-nums text-slate-800 whitespace-nowrap">
                    {user.phone || user.username || `#${user.id}`}
                  </div>
                </div>
                <div
                  className="flex shrink-0 items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl bg-white
                             border border-slate-200/80 text-slate-900
                             shadow-[0_6px_16px_-8px_rgba(15,23,42,0.3)]"
                >
                  <GoldCoin className="w-4 h-4 shrink-0" />
                  <div className="leading-none text-right">
                    <div className="font-black text-[15px] tabular-nums tracking-[-0.01em]">
                      {Number(balance || 0).toLocaleString("tj-TJ")}
                    </div>
                    <div className="mt-1 text-[9px] font-bold uppercase tracking-[0.1em] text-slate-400">
                      сомонӣ
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mb-4 rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
                <Ic
                  icon={TriangleAlert}
                  size="xs"
                  className="text-amber-500 mt-0.5 shrink-0"
                />
                <span className="flex-1">
                  {lang === "ru"
                    ? "Чтобы пополнить баланс, войдите в аккаунт:"
                    : "Барои пур кардани баланс лутфан ворид шавед:"}
                </span>
                <Link
                  to="/login"
                  onClick={onClose}
                  className="font-bold underline text-brand-700 shrink-0"
                >
                  {lang === "ru" ? "Войти" : "Вуруд"}
                </Link>
              </div>
            )}

            {/* 🎁 Сатҳҳои бонус (аз сервер) — агар бонус хомӯш бошад →
                оддии presets нишон дода мешавад */}
            {bonusActive ? (
              <div className="mb-5">
                <label className="block text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500 mb-2.5">
                  {t("topupBonusTitle")}
                </label>
                <div className="grid grid-cols-3 gap-2 sm:gap-2.5 pt-1.5">
                  {tierList.map((tier) => {
                    const val = Number(tier.min_amount);
                    const active = amount === val;
                    const isBest = !!bestTier && bestTier.id === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => handleSelect(val)}
                        aria-pressed={active}
                        className={`relative rounded-2xl py-3.5 px-2 text-[13px] font-extrabold
                                    tabular-nums tracking-[0.01em] transition-all duration-150
                                    ring-1 active:scale-[0.97]
                                    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-1
                                    ${
                                      active
                                        ? "bg-gradient-to-b from-emerald-500 to-emerald-600 text-white ring-emerald-400/60 shadow-[0_10px_20px_-12px_rgba(16,185,129,0.8),inset_0_1px_0_rgba(255,255,255,0.35)]"
                                        : "bg-white text-slate-700 ring-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.06),0_6px_14px_-10px_rgba(15,23,42,0.25)] hover:ring-emerald-300 hover:text-emerald-700"
                                    }`}
                      >
                        {isBest && (
                          <span
                            className={`absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap
                                        rounded-full px-2 py-0.5 text-[8px] font-black uppercase
                                        tracking-[0.08em] shadow-sm ${
                                          active
                                            ? "bg-white text-emerald-700"
                                            : "bg-amber-400 text-amber-950"
                                        }`}
                          >
                            {t("topupBonusBest")}
                          </span>
                        )}
                        <span className="block leading-none">{val}</span>
                        <span
                          className={`block mt-1 text-[9px] font-bold tabular-nums ${
                            active ? "text-emerald-100/90" : "text-slate-400"
                          }`}
                        >
                          +{Number(tier.bonus_amount)} sm
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
            <div className="mb-5">
              <label className="block text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500 mb-2.5">
                {lang === "ru"
                  ? "Выберите сумму (сомони):"
                  : "Маблағро интихоб кунед (сомонӣ):"}
              </label>
              <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                {PRESETS.map((p) => {
                  const active = amount === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleSelect(p)}
                      aria-pressed={active}
                      className={`relative rounded-2xl py-3 px-2 text-[13px] font-extrabold
                                  tabular-nums tracking-[0.01em] transition-all duration-150
                                  ring-1 active:scale-[0.97]
                                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-1
                                  ${
                                    active
                                      ? "bg-gradient-to-b from-blue-500 to-blue-600 text-white ring-blue-400/60 shadow-[0_10px_20px_-8px_rgba(37,99,235,0.7),inset_0_1px_0_rgba(255,255,255,0.35)]"
                                      : "bg-white text-slate-700 ring-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.06),0_6px_14px_-10px_rgba(15,23,42,0.25)] hover:ring-blue-300 hover:text-blue-700 hover:shadow-[0_10px_20px_-10px_rgba(37,99,235,0.45)]"
                                  }`}
                    >
                      <span className="block leading-none">{p}</span>
                      <span
                        className={`block mt-1 text-[9px] font-bold uppercase tracking-[0.14em] ${
                          active ? "text-blue-100/90" : "text-slate-400"
                        }`}
                      >
                        TJS
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            )}

            {/* Ворид кардани маблағи дилхоҳ */}
            <div className="mb-5">
              <label
                htmlFor="topup-custom-amount"
                className="block text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500 mb-2"
              >
                {lang === "ru"
                  ? "Или введите другую сумму:"
                  : "Ё маблағи дилхоҳро нависед:"}
              </label>
              <div className="relative">
                <input
                  id="topup-custom-amount"
                  type="number"
                  min={MIN_TJS}
                  max={MAX_TJS}
                  step="1"
                  inputMode="numeric"
                  value={custom}
                  onChange={(e) => handleCustomChange(e.target.value)}
                  aria-invalid={amount > 0 && !inRange}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50/80
                             px-4 py-3 pr-24 text-[17px] font-extrabold tabular-nums
                             tracking-[-0.01em] text-slate-900 placeholder:font-medium placeholder:text-slate-400
                             outline-none transition
                             focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-100
                             aria-invalid:border-rose-400 aria-invalid:focus:ring-rose-100"
                  placeholder={lang === "ru" ? "Сумма в сомони..." : "Маблағ бо сомонӣ..."}
                />
                <span
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[11px] font-bold
                             uppercase tracking-[0.1em] text-slate-400"
                >
                  сомонӣ
                </span>
              </div>
              {/* 📏 Нишондиҳии диапазон — ҳамеша намоён (на танҳо ҳангоми хатогӣ) */}
              <p
                className={`mt-1.5 text-[11px] font-semibold tabular-nums transition-colors ${
                  amount > 0 && !inRange ? "text-rose-600" : "text-slate-400"
                }`}
                aria-live="polite"
              >
                {lang === "ru"
                  ? `От ${MIN_TJS} до ${MAX_TJS} сомони`
                  : `Аз ${MIN_TJS} то ${MAX_TJS} сомонӣ`}
              </p>
            </div>

            {/* 🎁 Сатри зиндаи бонус — ҲИСОБРО СЕРВЕР мекунад,
                фронт ТАНҲО нишон медиҳад */}
            {bonusPreview && bonusPreview.enabled && (
              <div
                aria-live="polite"
                className={`mb-3 rounded-2xl border px-3.5 py-3 ${
                  Number(bonusPreview.bonus) > 0
                    ? "bg-emerald-50 border-emerald-200"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                {Number(bonusPreview.bonus) > 0 ? (
                  <>
                    <span className="block text-[10px] font-black uppercase tracking-[0.1em] text-emerald-500 mb-1">
                      {t("topupBonusYouGet")}
                    </span>
                    <span className="block text-[13px] font-extrabold leading-snug tabular-nums text-emerald-800">
                      {t("topupBonusFormula")
                        .replace("{amount}", fmt(bonusPreview.amount))
                        .replace("{bonus}", fmt(bonusPreview.bonus))
                        .replace("{total}", fmt(bonusPreview.total))}
                    </span>
                  </>
                ) : (
                  <span className="block text-[12px] font-bold text-slate-500">
                    {t("topupBonusNoBonus")}
                  </span>
                )}
              </div>
            )}

            {err && (
              <div
                role="alert"
                className="mb-3 rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-bold text-rose-700"
              >
                {err}
              </div>
            )}

            {/* Тугмаи пардохт — CTA бо градиент + сояи равшан + сатри болоӣ.
                Ғайрифаъол, агар маблағ аз 10…1000 берун бошад */}
            <button
              onClick={handlePrepare}
              disabled={!user || sending || !inRange}
              className="w-full relative overflow-hidden rounded-2xl py-3.5 px-4
                         bg-gradient-to-r from-blue-600 via-blue-600 to-indigo-600
                         text-white text-[15px] font-extrabold tracking-[0.01em]
                         shadow-[0_14px_30px_-12px_rgba(37,99,235,0.85),inset_0_1px_0_rgba(255,255,255,0.3)]
                         transition hover:from-blue-700 hover:to-indigo-700
                         active:scale-[0.98]
                         flex items-center justify-center gap-2.5
                         disabled:opacity-60 disabled:pointer-events-none
                         focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2"
            >
              {sending ? (
                <Ic icon={Loader2} className="animate-spin" />
              ) : (
                <Ic icon={Send} />
              )}
              <span className="tabular-nums">
                {sending
                  ? lang === "ru"
                    ? "Отправка..."
                    : "Мефиристад..."
                  : `${t("topupPay")} — ${amount} TJS`}
              </span>
            </button>
          </>
        ) : (
          /* ============ 2️⃣ ПАРДОХТ → ЧЕК ДАР 1 ДАҚИҚА ============ */
          <>
            {/* Маблағ — шумораи воз аз ин ҷо ба сатри норанҷии зери
                минтақаи чек кӯчида шуд (ҳамчун модалкаи чек — Image 2-и соҳиб:
                «инҳоро ҳам ҳамин хел кун») */}
            <div className="mb-4 rounded-2xl bg-gradient-to-br from-slate-50 to-slate-100/70 border border-slate-200/80 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
              <div className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-400">
                {lang === "ru" ? "Сумма заявки:" : "Маблағи дархост:"}
              </div>
              <div className="mt-1 text-[17px] font-black text-slate-900 tabular-nums tracking-[-0.01em]">
                {Number(prepared?.amount_tjs || 0).toLocaleString("tj-TJ")}
                <span className="ml-1 text-[11px] font-bold text-slate-400">сомонӣ</span>
              </div>
            </div>

            {/* Дастур */}
            <div className="mb-4 rounded-xl bg-sky-50 border border-sky-200 p-3 text-xs font-semibold text-sky-900">
              {t("topupPayStep")}
            </div>

            {/* Кушодани саҳифаи пардохт (дубора) */}
            <button
              onClick={() =>
                prepared && window.open(prepared.payment_url, "_blank")
              }
              disabled={expired}
              className="w-full mb-4 py-2.5 px-4 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 font-bold text-xs transition flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Ic icon={ExternalLink} />
              {t("topupReopenPay")}
            </button>

            {/* 📷 Чеки пардохт — ҳамон минтақаи сабзи модалкаи чеки
                фармоиш (талаби соҳиб: «инҳоро ҳам ҳамин хел кун» — Image 2):
                марказонида, иконка + матн + нишонаи форматҳо, дар зери он
                сатри норанҷии шумораи воқеии чек (1 дақиқаи backend) */}
            <div className="mb-4">
              <input
                ref={fileRef}
                id="topup-receipt"
                type="file"
                accept="image/*"
                disabled={expired}
                className="peer sr-only"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setErr("");
                }}
              />
              <label
                htmlFor="topup-receipt"
                className={`peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500 peer-focus-visible:ring-offset-2 flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed px-4 py-5 text-center transition ${
                  expired
                    ? "border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed"
                    : "border-emerald-300 bg-emerald-50/60 cursor-pointer hover:border-emerald-400 hover:bg-emerald-50"
                }`}
              >
                <Ic
                  icon={ImagePlus}
                  size="xl"
                  strokeWidth={1.75}
                  className="text-slate-400"
                />
                <span className="text-sm font-bold text-slate-700">
                  {t("topupChooseReceipt")}
                </span>
                <span className="text-xs text-slate-400">
                  {t("receiptFormats")}
                </span>
              </label>

              {file && (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
                  <Ic icon={CircleCheck} size="xs" className="shrink-0" />
                  <span className="truncate">
                    {t("fileChosen")}: {file.name}
                  </span>
                </p>
              )}

              {/* ⏱ Шумораи чек — ҳамчун сатри норанҷии модалкаи чек:
                  вақти ҲАҚИҚИИ backend; ≤15 сония → сурх (тахдиди ҷиддӣ),
                  дар 00:00 → «Вақт гузашт» (баъдан блоки expired пайдо мешавад) */}
              <p
                role="timer"
                aria-live="off"
                className={`mt-3 flex items-center justify-center gap-1.5 text-xs font-bold ${
                  left <= 0
                    ? "text-slate-500"
                    : left <= 15
                      ? "text-rose-600"
                      : "text-amber-700"
                }`}
              >
                <Ic icon={Timer} size="xs" className="shrink-0" />
                {left > 0
                  ? t("receiptWithin").replace("{t}", mmss)
                  : t("topupExpiredShort")}
              </p>
            </div>

            {err && (
              <div
                role="alert"
                className="mb-3 rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-bold text-rose-700"
              >
                {err}
              </div>
            )}

            {expired ? (
              /* ⏱ Вақт гузашт */
              <div className="space-y-2">
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700 text-center"
                >
                  {t("topupExpired")}
                </div>
                <button onClick={backToAmount} className="w-full btn btn-primary text-sm">
                  {t("topupNewRequest")}
                </button>
              </div>
            ) : (
              /* Тугмаҳо — ба мисли модалкаи чек: дар мобилӣ зери ҳамдигар
                 (ghost «Ҳозир не» + CTA), дар ≥640px бо ҳамдигар */
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:flex-1 sm:min-w-0 inline-flex items-center justify-center px-4 py-3 rounded-xl text-sm font-bold text-slate-600 bg-white border-2 border-slate-200 hover:border-slate-300 transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  {t("notNow")}
                </button>
                <button
                  onClick={handleSendReceipt}
                  disabled={!file || sending}
                  className="w-full sm:flex-[1.4] sm:min-w-0 rounded-2xl py-3.5 px-4
                             bg-gradient-to-r from-blue-600 via-blue-600 to-indigo-600
                             text-white text-[15px] font-extrabold tracking-[0.01em]
                             shadow-[0_14px_30px_-12px_rgba(37,99,235,0.85),inset_0_1px_0_rgba(255,255,255,0.3)]
                             transition hover:from-blue-700 hover:to-indigo-700 active:scale-[0.98]
                             flex items-center justify-center gap-2.5
                             disabled:opacity-60 disabled:pointer-events-none
                             focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2"
                >
                  {sending ? (
                    <Ic icon={Loader2} className="animate-spin" />
                  ) : (
                    <Ic icon={Send} />
                  )}
                  <span>
                    {sending
                      ? lang === "ru"
                        ? "Отправка..."
                        : "Мефиристад..."
                      : t("topupSendReceipt")}
                  </span>
                </button>
              </div>
            )}
          </>
        )}

        {/* 📜 Дархостҳои ман */}
        {user && requests.length > 0 && (
          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="text-xs font-bold text-slate-700 mb-2">
              {t("topupRequests")}
            </div>
            <ul className="space-y-1.5 max-h-36 overflow-y-auto">
              {requests.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-2 text-xs bg-slate-50 rounded-xl px-3 py-2"
                >
                  <span className="font-bold text-slate-800 tabular-nums">
                    #{r.id} · {Number(r.amount_tjs).toLocaleString("tj-TJ")} сомонӣ
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_CLS[r.status]}`}
                  >
                    {t(STATUS_LABEL[r.status])}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 🎉 Конфетти барои муваффақияти бонус — САБУК (6 дона) ва ҳамеша
 * бо эҳтироми `prefers-reduced-motion` (дар React ҳам `reduced` санҷида мешавад,
 * дар CSS ҳам `@media` ҳамонро мебандад).
 */
function Confetti() {
  const pieces = [
    { left: "8%", delay: "0ms", color: "#f59e0b" },
    { left: "24%", delay: "70ms", color: "#10b981" },
    { left: "41%", delay: "130ms", color: "#3b82f6" },
    { left: "57%", delay: "40ms", color: "#a855f7" },
    { left: "73%", delay: "110ms", color: "#ec4899" },
    { left: "89%", delay: "170ms", color: "#14b8a6" },
  ];
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 -top-1 h-24 overflow-hidden"
    >
      {pieces.map((p, i) => (
        <span
          key={i}
          className="tc-confetti"
          style={{
            left: p.left,
            animationDelay: p.delay,
            background: p.color,
          }}
        />
      ))}
    </div>
  );
}
