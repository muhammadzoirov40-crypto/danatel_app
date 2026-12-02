import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Copy,
  Loader2,
  LogOut,
  Shield,
  Swords,
  Target,
  Timer,
  Trophy,
  Wallet,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import PenaltyFreeAim, { type ShotResult } from "./PenaltyFreeAim";
import { BallArt, KeeperArt } from "./PenaltyArt";
import TopUpModal from "./TopUpModal";
import { useApp } from "../context/AppContext";
import type { DuelKick, DuelState } from "../types";

/**
 * 🤺 Экрани «Дуэл 1v1» дар дохили саҳифаи Пеналти.
 *
 * Қоидаҳои UI:
 *   menu     → эълон (стейк 5/10/50/100/500) Ё қабул бо код/линк
 *   waiting  → инвайт-код + нусхабардории линк + интизор (polling 1 с)
 *   game     → 10 лагг: тирифтари = ҳамон aim-pad + PowerMeter + Shoot
 *              (PenaltyFreeAim), дарвозабон = интихоби нуқтаи див;
 *              15 с соат; ҳисоб; баъди ҳал → ГОЛ/МИМО/СЭЙВ (2.3 с)
 *   result   → ғолиб + пардохт (пот − 10% комиссия) / тағйирёфта
 *
 * Ҳифзи интихоб: state ҲЕҶ ГОҲ интихоби қаблан воридшудаи рақибро
 * намерасонад — танҳо `my_choice` (хоиши худ) + `last_kick` (ҳалшуда).
 * Соати сервер UTC-и бе timezone → барои 15 с ҳамчун UTC хонда мешавад.
 */
const STAKES = [5, 10, 50, 100, 500] as const;
const POWER_BY_SPEED: Record<"green" | "yellow" | "red", number> = {
  green: 1,
  yellow: 3,
  red: 5,
};
type CssVars = CSSProperties & Record<`--${string}`, string>;
interface KickFx {
  ball: CssVars;
  keeper: CssVars;
}

const MAX_KICKS = 10;
const CHOICE_SEC = 15;
// ⚽ Воқеаи лагг: паридан (~0.55 с) + МУҚИМ мондан (~1 с); баннер алоҳида ~1.5 с
const ANIM_MS = 2500;
const BANNER_MS = 1500;
// ⏳ мӯҳлати инвайт = INVITE_TTL_MIN (backend) = 10 дақиқа → 10:00 … 0:00
const INVITE_TTL_MS = 10 * 60 * 1000;

/** Формати шумораи зинда: 10:00 → 9:59 → … → 0:00 */
function fmtInviteLeft(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// ── Ҷавоби ҳар лагад: гол / сэйв / мимо (аз `result`, бе тахмин) ──
type KickKind = "goal" | "saved" | "miss";

function kickKind(k: DuelKick): KickKind {
  if (k.result === "goal") return "goal";
  if (k.result === "saved") return "saved";
  return "miss"; // wide | over | post | bar
}

function kickIcon(k: DuelKick): string {
  const kind = kickKind(k);
  return kind === "goal" ? "⚽" : kind === "saved" ? "🧤" : "❌";
}

/** Баннери асосӣ (req: Tajik, contrast, icon). */
function kickHeadline(kind: KickKind): string {
  if (kind === "goal") return "ГОЛ! ⚽";
  if (kind === "saved") return "СЭЙВ! 🧤";
  return "БОЛО АЗ ДАРВОЗА / МИМО ❌";
}

/** Паёми ШАХСӢ (req3): тирифтари / дарвозабон + ранги манфаъ ё зарар. */
function kickMessage(k: DuelKick, myId: number): { text: string; good: boolean } {
  const kind = kickKind(k);
  if (k.shooter_id === myId) {
    if (kind === "goal") return { text: "Шумо гол задед!", good: true };
    if (kind === "saved") return { text: "Дарвозабон гирифт", good: false };
    return { text: "Мимо задед", good: false };
  }
  // дарвозабон (myId === k.defender_id)
  if (kind === "saved") return { text: "Шумо гирифтед!", good: true };
  if (kind === "goal") return { text: "Гол хӯрдед", good: false };
  return { text: "Рақиб мимо зад", good: true };
}

/** Титр ба шахси корбар + ранги манфаъ. */
function kickTone(k: DuelKick, myId: number): "good" | "bad" {
  return kickMessage(k, myId).good ? "good" : "bad";
}

/** 📳 + sound-toggle: тиришиш танҳо ГОЛ/СЭЙВ ва танҳо ҳангоми !muted. */
function vibrateOnKick(k: DuelKick, muted: boolean): void {
  if (muted) return;
  const kind = kickKind(k);
  if (kind !== "goal" && kind !== "saved") return;
  try {
    navigator.vibrate?.(kind === "goal" ? [18, 26, 18] : 32);
  } catch {
    /* vibration дастрас нест */
  }
}

function formatMoney(value: number | string): string {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return "0";
  return num.toLocaleString("tj-TJ", { maximumFractionDigits: 2 });
}

/** Сервер: `datetime.utcnow().isoformat()` → "2026-12-01T12:00:00" (бе Z). */
function parseServerUtc(iso: string): number {
  const hasZone = /Z$|[+-]\d{2}:\d{2}$/.test(iso);
  return Date.parse(hasZone ? iso : `${iso}Z`);
}

function inviteLink(code: string): string {
  const path = `/penalty?duel=${encodeURIComponent(code)}`;
  try {
    return `${window.location.origin}${path}`;
  } catch {
    return path;
  }
}

type Screen = "menu" | "waiting" | "game" | "result";
type LeaveMode = "exit" | "menu" | "forfeit";

interface Props {
  onExit: () => void;
  /** 🔇 Сари ҳуқуқи solo penalty (localStorage danatel_penalty_muted) — барои sound/vibration */
  muted?: boolean;
}

export default function PenaltyDuel({ onExit, muted = false }: Props) {
  const { t, user, balance, refreshUser } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const [duel, setDuel] = useState<DuelState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [stake, setStake] = useState<number>(5);
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [, setTick] = useState(0);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const [pendingDive, setPendingDive] = useState<{ x: number; y: number } | null>(null);
  const [kickAnim, setKickAnim] = useState<DuelKick | null>(null);
  const [banner, setBanner] = useState<DuelKick | null>(null);
  const [kicks, setKicks] = useState<DuelKick[]>([]); // таърихи фаврӣ (локал, бе API-нав)
  const [topUp, setTopUp] = useState(false);

  const seenKickRef = useRef(0);
  const animTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  // ⚽ ҳисоби парвози лагад (transform-only, монанди Пеналти)
  const [kickFx, setKickFx] = useState<KickFx | null>(null);
  const duelGoalRef = useRef<HTMLDivElement>(null);
  const duelBallRef = useRef<HTMLDivElement>(null);
  const duelKeeperRef = useRef<HTMLDivElement>(null);
  // ⏳ зиндаи инвайт: anchor = лаҳзаи воридшавӣ ба экрани интизор
  const [inviteDeadline, setInviteDeadline] = useState<number | null>(null);
  const [inviteLeft, setInviteLeft] = useState(INVITE_TTL_MS);

  // 🔗 /penalty?duel=CODE → кодро пур мекунад (барои қабул аз линк)
  useEffect(() => {
    const c = searchParams.get("duel");
    if (c) setCode(c.trim().toUpperCase());
  }, [searchParams]);

  const screen: Screen = !duel
    ? "menu"
    : duel.status === "created"
      ? "waiting"
      : duel.status === "active"
        ? "game"
        : duel.status === "finished"
          ? "result"
          : "menu"; // expired (ғайричашмдошт) → меню

  // ⏳ мӯҳлати инвайт 10:00 → 0:00 (танҳо ҳангоми `created`)
  useEffect(() => {
    if (screen === "waiting") {
      setInviteDeadline((prev) => prev ?? Date.now() + INVITE_TTL_MS);
    } else {
      setInviteDeadline(null);
    }
  }, [screen]);

  useEffect(() => {
    if (inviteDeadline == null) return;
    const update = () => setInviteLeft(Math.max(0, inviteDeadline - Date.now()));
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [inviteDeadline]);

  // ⏱️ тики соат барои шумораи 15 сония
  useEffect(() => {
    if (screen !== "game") return;
    const id = window.setInterval(() => setTick((n) => n + 1), 300);
    return () => window.clearInterval(id);
  }, [screen]);

  // 📡 polling 1 с: created = интизори қабул, active = бозӣ
  const duelId = duel?.duel_id ?? null;
  const duelStatus = duel?.status ?? null;
  useEffect(() => {
    if (duelId == null) return;
    if (duelStatus !== "created" && duelStatus !== "active") return;
    let alive = true;
    const poll = async () => {
      try {
        const next = await api.duelState(duelId);
        if (alive) setDuel(next);
      } catch (e) {
        // 401/404 → ҷудо шудан; шабакаи муваққатӣ → дар такрори навбатӣ
        if (alive && e instanceof ApiError && (e.status === 401 || e.status === 404)) {
          setErr(e.message);
          setDuel(null);
        }
      }
    };
    const id = window.setInterval(() => void poll(), 1000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [duelId, duelStatus]);

  /**
   * ⚽ Ҳисоби парвози лагад — АМОНИ аниматсияи Пеналти (penBallFly/penKeeperDive):
   * тӯб аз нуқтаи оғоз ба нуқтаи ҳадаф (aim), дарвозабон ба нуқтаи див — бо
   * `transform` (без top/left → 60 fps). Муддат = power 1..5 → Суст/Миёна/Тез
   * (800/700/600 мс — монанди шкалаи Пеналти).
   */
  const buildKickFx = useCallback((k: DuelKick): KickFx | null => {
    const goal = duelGoalRef.current;
    const ball = duelBallRef.current;
    const keeper = duelKeeperRef.current;
    if (!goal || !ball || !keeper) return null;
    const goalRect = goal.getBoundingClientRect();
    const ballRect = ball.getBoundingClientRect();
    const keeperRect = keeper.getBoundingClientRect();
    if (!goalRect.width || !ballRect.width || !keeperRect.width) return null;

    // Хадаф/див дар координатаҳои viewport → dx/dy (бевобаста аз сохтори DOM)
    const targetX = goalRect.left + k.aim_x * goalRect.width;
    const targetY = goalRect.top + k.aim_y * goalRect.height;
    const diveX = goalRect.left + k.dive_x * goalRect.width;
    const diveY = goalRect.top + k.dive_y * goalRect.height;

    const dx = Math.round(targetX - (ballRect.left + ballRect.width / 2));
    const dy = Math.round(targetY - (ballRect.top + ballRect.height / 2));
    const kdx = Math.round(diveX - (keeperRect.left + keeperRect.width / 2));
    const kdy = Math.round(diveY - (keeperRect.top + keeperRect.height / 2));
    const rotation = Math.abs(kdx) < 6 ? 0 : kdx > 0 ? 58 : -58;
    // power 1..5 → Суст/Миёна/Тез: 800/700/600 мс
    const fdur = `${k.power <= 2 ? 800 : k.power <= 4 ? 700 : 600}ms`;

    return {
      ball: {
        "--btx": `${dx}px`,
        "--bty": `${dy}px`,
        "--btx2": `${Math.round(dx * 0.52)}px`,
        "--bty2": `${Math.round(dy * 0.44 - 26)}px`,
        "--fdur": fdur,
      },
      keeper: {
        "--kdx": `${kdx}px`,
        "--kdy": `${kdy}px`,
        "--kdx2": `${Math.round(kdx * 0.55)}px`,
        "--kdy2": `${Math.round(kdy * 0.45 - 16)}px`,
        "--krot": `${rotation}deg`,
        "--krot2": `${Math.round(rotation * 0.55)}deg`,
        "--fdur": fdur,
      },
    };
  }, []);

  // ⚽ Воқеаи лагги ҳалшуда — танҳо ҳангоми афзоиши раунд (req1+req2+req5+req6)
  const lastKickRound = duel?.last_kick?.round_num ?? 0;
  useEffect(() => {
    const k = duel?.last_kick;
    if (!k || k.round_num <= seenKickRef.current) return;
    seenKickRef.current = k.round_num;

    // Сцена (паридан + муқим) ~2.5 с; баннер алоҳида ~1.5 с
    setKickFx(buildKickFx(k)); // ҳисоби парвоз ПЕШ АЗ аниматсия (тӯб ҳанӯз дар ҷои оддӣ)
    setKickAnim(k);
    setBanner(k);
    // Таърихи фаврӣ (req5): танҳо чизҳое, ки сервер ФИРИСТОД — бе тахмин
    setKicks((prev) => [...prev.filter((x) => x.round_num !== k.round_num), k].slice(-24));

    // 📳 + sound-toggle
    vibrateOnKick(k, muted);

    if (animTimerRef.current) window.clearTimeout(animTimerRef.current);
    animTimerRef.current = window.setTimeout(() => {
      setKickAnim(null);
      setKickFx(null);
    }, ANIM_MS);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setBanner(null), BANNER_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastKickRound, muted]);

  useEffect(
    () => () => {
      if (animTimerRef.current) window.clearTimeout(animTimerRef.current);
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    },
    [],
  );

  // 💰 натиҷаи охир → баланс/корбар нав
  useEffect(() => {
    if (screen === "result") void refreshUser();
  }, [screen, refreshUser]);

  const myId = user?.id ?? 0;
  const isMine = duel ? myId === duel.player_a_id : false;
  const myGoals = duel ? (isMine ? duel.score.a : duel.score.b) : 0;
  const oppGoals = duel ? (isMine ? duel.score.b : duel.score.a) : 0;
  const myChoice = duel?.my_choice_submitted ?? false;
  const oppChoice = duel?.opponent_choice_submitted ?? false;
  const role = duel?.my_role ?? null;

  const secondsLeft = duel?.deadline
    ? Math.max(0, Math.ceil((parseServerUtc(duel.deadline) - Date.now()) / 1000))
    : CHOICE_SEC;

  const showShooterPad =
    screen === "game" && role === "shooter" && !myChoice && !kickAnim;

  /** Дуэли нав/қабул → сифати раундҳои кӯҳна пок мешавад. */
  const beginDuel = useCallback((st: DuelState) => {
    seenKickRef.current = 0;
    if (animTimerRef.current) window.clearTimeout(animTimerRef.current);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    setKickAnim(null);
    setKickFx(null);
    setBanner(null);
    setKicks([]);
    setPendingDive(null);
    setErr(null);
    setDuel(st);
  }, []);

  const msg = useCallback(
    (e: unknown) => (e instanceof ApiError ? e.message : t("errNetwork")),
    [t],
  );

  const doCreate = useCallback(async () => {
    if (busy || !user) return;
    if (balance < stake) {
      setErr(t("insufficientBalance"));
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      beginDuel(await api.duelCreate(stake));
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy(false);
    }
  }, [balance, beginDuel, busy, msg, stake, t, user]);

  const doJoin = useCallback(async () => {
    if (busy) return;
    const c = code.trim().toUpperCase();
    if (c.length < 4) return;
    setBusy(true);
    setErr(null);
    try {
      beginDuel(await api.duelAccept(c));
      setSearchParams({}, { replace: true });
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy(false);
    }
  }, [beginDuel, busy, code, msg, setSearchParams]);

  /**
   * Хуруҷ: waiting → бекоркунӣ (пули банд нашудааст, бе forfeit);
   * game → forfeit бо тасдиқ; race (рақиб ҳамин лаҳза қабул кард) →
   * сервер фаъолан forfeit мекунад → экранаи натиҷа нишон дода мешавад.
   */
  const doLeave = useCallback(
    async (mode: LeaveMode) => {
      if (busy || !duel) return;
      if (mode === "forfeit" && !window.confirm(t("duelLeaveConfirm"))) return;
      setBusy(true);
      setErr(null);
      try {
        const res = await api.duelLeave(duel.duel_id);
        if (res.cancelled) {
          setDuel(null);
          setKickAnim(null);
          setKickFx(null);
          setSearchParams({}, { replace: true });
          if (mode === "exit") onExit();
          return;
        }
        const st = await api.duelState(duel.duel_id);
        setDuel(st);
        void refreshUser();
      } catch (e) {
        setErr(msg(e));
      } finally {
        setBusy(false);
      }
    },
    [busy, duel, msg, onExit, refreshUser, setSearchParams, t],
  );

  // ⏳ 0:00 → «мӯҳлат гузашт» (1.5 с) → бекоркунӣ (пули банд нашудааст) → меню
  useEffect(() => {
    if (screen !== "waiting" || inviteLeft > 0) return;
    const id = window.setTimeout(() => void doLeave("menu"), 1500);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, inviteLeft]);

  const copyLink = useCallback(async () => {
    if (!duel?.invite_code) return;
    const link = inviteLink(duel.invite_code);
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      /* clipboard дастрас нест (http/iframe) — линк дар title мемонад */
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }, [duel?.invite_code]);

  /** Тирифтари: aim + power (az PowerMeter) → як интихоби пинҳон. */
  const handleShot = useCallback(
    async (shot: {
      x: number;
      y: number;
      speed_level: "green" | "yellow" | "red";
      idempotency_key: string;
    }): Promise<ShotResult> => {
      if (!duel) return {};
      setBusy(true);
      try {
        const next = await api.duelChoose(duel.duel_id, {
          aim_x: shot.x,
          aim_y: shot.y,
          power: POWER_BY_SPEED[shot.speed_level],
          idempotency_key: shot.idempotency_key,
        });
        setDuel(next);
        setErr(null);
      } catch (e) {
        setErr(msg(e));
      } finally {
        setBusy(false);
      }
      return {};
    },
    [duel, msg],
  );

  const pickDive = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    setPendingDive({ x, y });
  }, []);

  const submitDive = useCallback(async () => {
    if (!duel || !pendingDive || busy) return;
    setBusy(true);
    try {
      const next = await api.duelChoose(duel.duel_id, {
        dive_x: Math.round(pendingDive.x * 1000) / 1000,
        dive_y: Math.round(pendingDive.y * 1000) / 1000,
        idempotency_key: `duel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      });
      setDuel(next);
      setPendingDive(null);
      setErr(null);
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy(false);
    }
  }, [busy, duel, msg, pendingDive]);

  const resetToMenu = useCallback(() => {
    setDuel(null);
    setKickAnim(null);
    setKickFx(null);
    setPendingDive(null);
    setErr(null);
    setSearchParams({}, { replace: true });
  }, [setSearchParams]);

  // ── Пайвасти тир/див + ахирин 5 лагад ──
  // req4: нуқтаи ҳадаф + нуқтаи див дар тӯр + хати танҳо (dashed trail)
  const sceneTarget = kickAnim ? { x: 7 + kickAnim.aim_x * 86, y: 11 + kickAnim.aim_y * 45 } : null;

  // req5: ахирин 5 лагад (аз last_kick-ҳои ФАВРИИ сервер, ҷамъшуда локал)
  const last5 = kicks.slice(-5);

  const iWon = !!duel && duel.winner_id === myId && myId !== 0;
  const stakeN = duel ? Number(duel.stake_tjs) || 0 : 0;
  const payoutN = duel?.forfeit
    ? Number(duel.forfeit.payout) || 0
    : iWon
      ? stakeN * 2 * 0.9
      : 0;
  const iLeft = !!duel?.forfeit && duel.forfeit.loser_id === myId;

  return (
    <div className="pen-page pen-page-full mx-auto w-full max-w-3xl px-4 py-4">
      <section className="pen-card duel-card">
        {/* 🔝 Сарлавҳа */}
        <header className="pen-topbar">
          <button
            type="button"
            className="pen-icon-btn pen-topbar-btn"
            aria-label={t("back")}
            title={t("back")}
            onClick={() => {
              if (screen === "waiting") void doLeave("exit");
              else if (screen === "menu") onExit();
              else if (screen === "result") onExit();
              // game → танҳо бо тугмаи «Тарк кардан» (бохт)
            }}
          >
            <ArrowLeft size={18} />
          </button>

          <div className="pen-topbar-chips" aria-live="polite">
            <span
              className="pen-money-chip"
              title={`${t("balance")}: ${formatMoney(balance)} ${t("somoni")}`}
            >
              <Wallet size={13} aria-hidden="true" />
              <b>{formatMoney(balance)}</b>
              <span className="pen-money-unit">{t("somoni")}</span>
            </span>
          </div>

          <span className="duel-topbar-title" aria-hidden="true">
            <Swords size={16} />
          </span>
        </header>

        {/* ════════════ МЕНЮ: эълон / қабул ════════════ */}
        {screen === "menu" && (
          <div className="duel-menu">
            <div className="duel-menu-head">
              <div className="duel-menu-icon" aria-hidden="true">
                <Swords size={26} />
              </div>
              <h1 className="pen-title">{t("duelTitle")}</h1>
              <p className="duel-sub">{t("duelSubtitle")}</p>
            </div>

            <div className="duel-block">
              <span className="pen-field-label">{t("duelStake")}</span>
              <div className="pen-chips" role="group" aria-label={t("duelStake")}>
                {STAKES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="pen-chip"
                    aria-pressed={stake === s}
                    onClick={() => setStake(s)}
                    disabled={busy}
                  >
                    {s}
                  </button>
                ))}
              </div>
              {balance < stake && (
                <div className="pen-bet-hint">
                  <span>{t("insufficientBalance")}</span>
                  <button
                    type="button"
                    className="pen-topup-link"
                    onClick={() => setTopUp(true)}
                  >
                    <Wallet size={12} />
                    {t("topup")}
                  </button>
                </div>
              )}
              <button
                type="button"
                className="pen-play"
                onClick={() => void doCreate()}
                disabled={busy || balance < stake}
              >
                {busy ? (
                  <Loader2 className="animate-spin" size={19} />
                ) : (
                  <Swords size={19} />
                )}
                {t("duelCreate")}
              </button>
            </div>

            <div className="duel-or" aria-hidden="true" />

            <div className="duel-block">
              <label className="pen-field-label" htmlFor="duel-code">
                {t("duelCodeLabel")}
              </label>
              <div className="pen-input-wrap mt-1">
                <input
                  id="duel-code"
                  className="pen-input"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder={t("duelCodePlaceholder")}
                  maxLength={8}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={busy}
                />
              </div>
              <button
                type="button"
                className="pen-play duel-join-btn"
                onClick={() => void doJoin()}
                disabled={busy || code.trim().length < 4}
              >
                {busy ? (
                  <Loader2 className="animate-spin" size={19} />
                ) : (
                  <Target size={19} />
                )}
                {t("duelJoin")}
              </button>
            </div>

            <p className="pen-info">{t("duelRules")}</p>
          </div>
        )}

        {/* ════════════ ИНТИЗОРИ ҚАБУЛ ════════════ */}
        {screen === "waiting" && duel && (
          <div className="duel-waiting">
            <Loader2 className="animate-spin duel-wait-spin" size={28} />
            <h2 className="duel-wait-title">{t("duelWaiting")}</h2>

            {/* ⏳ шумораи зинда: 10:00 → 0:00 */}
            <div
              className={`duel-invite-timer${inviteLeft <= 0 ? " is-expired" : ""}`}
              role="timer"
            >
              <Timer size={14} aria-hidden="true" />
              <b>{fmtInviteLeft(inviteLeft)}</b>
            </div>
            {inviteLeft <= 0 && (
              <p className="duel-invite-expired">{t("duelInviteExpired")}</p>
            )}

            <button
              type="button"
              className="duel-code-box"
              onClick={() => void copyLink()}
              title={inviteLink(duel.invite_code ?? "")}
            >
              <code className="duel-code">{duel.invite_code}</code>
              <span className="duel-copy">
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? t("duelCopied") : t("duelCopyLink")}
              </span>
            </button>

            <p className="duel-sub">{t("duelWaitingHint")}</p>
            <div className="duel-stake-row">
              <span>{t("duelStake")}</span>
              <b>
                {formatMoney(duel.stake_tjs)} {t("somoni")}
              </b>
            </div>

            <button
              type="button"
              className="duel-secondary"
              onClick={() => void doLeave("menu")}
              disabled={busy}
            >
              <LogOut size={15} />
              {t("duelCancelInvite")}
            </button>
          </div>
        )}

        {/* ════════════ БОЗИ: лагг ════════════ */}
        {screen === "game" && duel && (
          <>
            {/* req5: score strip — «Шумо N : M Рақиб» + «Лагад N/10»/«Сударбозӣ» + ахирин 5 (⚽/🧤/❌) */}
            <div className="duel-score-strip" aria-live="polite" aria-atomic="true">
              <span className="duel-score-main">
                <span className="duel-score-label">Шумо</span>
                <b className="duel-score-num">{myGoals}</b>
                <i className="duel-score-sep">:</i>
                <b className="duel-score-num">{oppGoals}</b>
                <span className="duel-score-label">Рақиб</span>
              </span>
              <span className="duel-score-progress">
                {duel.sudden_death ? "Сударбозӣ" : `Лагад ${duel.kicks_taken}/${MAX_KICKS}`}
              </span>
              <span className="duel-last5" aria-label="аксари охирин 5 лагад">
                {last5.length === 0 && (
                  <span className="duel-lastkick is-empty" aria-hidden="true">·</span>
                )}
                {last5.map((k) => (
                  <span
                    key={k.round_num}
                    className={`duel-lastkick is-${kickKind(k)}`}
                    title={`#${k.round_num}`}
                  >
                    {kickIcon(k)}
                  </span>
                ))}
              </span>
            </div>

            <div className="duel-timer" role="timer" aria-label={t("duelTimeLeft")}>
              <Timer size={14} aria-hidden="true" />
              <b>{secondsLeft}</b>
              <span className="duel-timer-bar">
                <i
                  style={{
                    width: `${Math.max(0, Math.min(100, (secondsLeft / CHOICE_SEC) * 100))}%`,
                  }}
                />
              </span>
            </div>

            <p className="duel-turn" aria-live="polite">
              {!myChoice
                ? role === "shooter"
                  ? t("duelTurnShoot")
                  : t("duelTurnDive")
                : oppChoice
                  ? t("duelLocked")
                  : t("duelWaitOpponent")}
            </p>

            {/* Индикатори кӯтоҳи нақш ПЕШ АЗ лагад: кӣ зананда, кӣ Ҳифзкунанда */}
            {duel.shooter_id != null && duel.defender_id != null && (
              <div className="duel-roles" aria-live="polite">
                <span className={`duel-role ${duel.shooter_id === myId ? "is-me" : ""}`}>
                  {t("duelRoleShooter")}:{" "}
                  {duel.shooter_id === myId ? t("duelYou") : t("duelOpponent")}
                </span>
                <span className={`duel-role ${duel.defender_id === myId ? "is-me" : ""}`}>
                  {t("duelRoleKeeper")}:{" "}
                  {duel.defender_id === myId ? t("duelYou") : t("duelOpponent")}
                </span>
              </div>
            )}

            <div className="duel-scene-wrap">
              {/* req2: баннери баланди зидди; НЕ дарвоза/тугмаро мепӯшад; ~1.5 с */}
              {banner && (
                <div
                  className={`duel-kick-banner duel-banner-${kickKind(banner)}`}
                  role="status"
                  aria-live="polite"
                >
                  <span className="duel-banner-head">{kickHeadline(kickKind(banner))}</span>
                  <span className={`duel-banner-personal is-${kickTone(banner, myId)}`}>
                    {kickMessage(banner, myId).text}
                  </span>
                </div>
              )}

              <div className="pen-scene duel-scene">
                <svg
                className="pen-pitch"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <g
                  fill="none"
                  stroke="rgba(255,255,255,.62)"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                >
                  <path d="M0 56H100" />
                  <path d="M8 100 12 56H88L92 100" />
                  <path d="M32 100 34 56H66L68 100" />
                  <path d="M36.5 56Q50 66 63.5 56" />
                </g>
                <ellipse cx="50" cy="84" rx="1.1" ry="0.7" fill="rgba(255,255,255,.85)" />
              </svg>

              <div className="pen-goal" ref={duelGoalRef}>
                <div className="pen-net" />

                {showShooterPad && (
                  <PenaltyFreeAim busy={busy} dock={dock} onShoot={handleShot} />
                )}

                {screen === "game" && role === "defender" && !myChoice && !kickAnim && (
                  <div
                    className="pen-free-aim-area duel-dive-pad"
                    onPointerDown={pickDive}
                    onPointerMove={pickDive}
                    role="application"
                    aria-label={t("duelDiveHint")}
                  >
                    {pendingDive && (
                      <div
                        className="pen-aim-dot"
                        style={{
                          left: `${pendingDive.x * 100}%`,
                          top: `${pendingDive.y * 100}%`,
                          zIndex: 6,
                        }}
                      />
                    )}
                  </div>
                )}

                <div
                  className={`pen-keeper duel-keeper ${kickAnim ? "is-diving" : ""}`}
                  ref={duelKeeperRef}
                  style={kickFx?.keeper}
                >
                  <div className="pen-keeper-char">
                    <KeeperArt />
                  </div>
                </div>

              </div>

              <div className="pen-spot" aria-hidden="true" />

              <div
                className={`pen-ball duel-ball ${kickAnim ? "is-flying" : ""}`}
                ref={duelBallRef}
                style={kickFx?.ball}
              >
                <BallArt />
              </div>

              {/* req4: нуқтаи ҳадаф + нуқтаи див (scene-level, болои trail) */}
              {kickAnim && sceneTarget && (
                <>
                  <span
                    className="duel-target-marker"
                    style={{ left: `${sceneTarget.x}%`, top: `${sceneTarget.y}%` }}
                    aria-hidden="true"
                  />
                  <span
                    className="duel-dive-marker"
                    style={{ left: `${7 + kickAnim.dive_x * 86}%`, top: `${11 + kickAnim.dive_y * 45}%` }}
                    aria-hidden="true"
                  />
                </>
              )}

              {/* req4: xati dashed ball→target (танҳо дар лагад) */}
              {kickAnim && sceneTarget && (
                <svg
                  className="duel-trail"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <line x1={50} y1={92} x2={sceneTarget.x} y2={sceneTarget.y} />
                </svg>
              )}
            </div>
            </div>

            {/* Дock: барои тирифтари майдони PowerMeter+Shoot аз PenaltyFreeAim
                portal мешавад; барои дарвозабон/интизор — мундариҷаи худамон.
                Ҳамеша МУБАҲОРИС (якҷо portal + JSX намешавад). */}
            <div className="duel-dock" ref={setDock}>
              {!showShooterPad && (
                <>
                  {screen === "game" &&
                    role === "defender" &&
                    !myChoice &&
                    !kickAnim && (
                      <button
                        type="button"
                        className="pen-dock-shoot"
                        onClick={() => void submitDive()}
                        disabled={!pendingDive || busy}
                      >
                        {busy ? (
                          <Loader2 className="animate-spin" size={18} />
                        ) : (
                          <Shield size={18} />
                        )}
                        {t("duelDive")}
                      </button>
                    )}
                  {myChoice && (
                    <p className="duel-wait-line" aria-live="polite">
                      <Loader2 className="animate-spin" size={14} />
                      {oppChoice ? t("duelLocked") : t("duelWaitOpponent")}
                    </p>
                  )}
                </>
              )}
            </div>

            <button
              type="button"
              className="duel-leave"
              onClick={() => void doLeave("forfeit")}
              disabled={busy}
            >
              <LogOut size={15} />
              {t("duelLeave")}
            </button>
          </>
        )}

        {/* ════════════ НАТИҶА ════════════ */}
        {screen === "result" && duel && (
          <div className="duel-result">
            <div
              className={`duel-result-icon ${iWon ? "is-win" : ""}`}
              aria-hidden="true"
            >
              {iWon ? <Trophy size={30} /> : <Shield size={30} />}
            </div>
            <h2 className="duel-result-title">
              {iWon ? t("duelWinScreen") : t("duelLoseScreen")}
            </h2>

            <div className="duel-result-score" aria-label={t("duelYou")}>
              <span>{myGoals}</span>
              <i>:</i>
              <span>{oppGoals}</span>
            </div>

            {duel.forfeit && (
              <p className="duel-sub">
                {iLeft ? t("duelForfeitLeave") : t("duelForfeitOpponent")}
              </p>
            )}

            {iWon && (
              <div className="duel-payout">
                <span>{t("duelPayout")}</span>
                <b>
                  +{formatMoney(payoutN)} {t("somoni")}
                </b>
              </div>
            )}

            <div className="duel-result-actions">
              <button
                type="button"
                className="pen-play"
                onClick={resetToMenu}
                disabled={busy}
              >
                <Swords size={18} />
                {t("duelNewDuel")}
              </button>
              <button type="button" className="duel-secondary" onClick={onExit}>
                <ArrowLeft size={15} />
                {t("back")}
              </button>
            </div>
          </div>
        )}

        {err && (
          <div className="pen-alert pen-alert-float" role="alert">
            {err}
          </div>
        )}
      </section>

      <TopUpModal open={topUp} onClose={() => setTopUp(false)} />
    </div>
  );
}
