import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Goal,
  Loader2,
  Shield,
  Swords,
  Target,
  Volume2,
  VolumeX,
  Wallet,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import PenaltyFreeAim from "../components/PenaltyFreeAim";
import { BallArt, KeeperArt } from "../components/PenaltyArt";
import PenaltyDuel from "../components/PenaltyDuel";
import TopUpModal from "../components/TopUpModal";
import { useApp } from "../context/AppContext";
import type { PenaltyConfig, PenaltyPlayResult } from "../types";

type Mode = "shoot" | "defend";
type Phase = "idle" | "loading" | "flight" | "hold" | "result";
type CssVars = CSSProperties & Record<`--${string}`, string>;

interface FlightStyle {
  ball: CssVars;
  keeper: CssVars;
}

const ZONE_LABELS = ["↖", "↑", "↗", "↙", "↓", "↘"] as const;

/** Нуқтаҳои нишона дар дохили дарвоза (фоиз аз дарвоза). */
const ZONE_POINTS = [
  { x: 17, y: 28 },
  { x: 50, y: 24 },
  { x: 83, y: 28 },
  { x: 17, y: 70 },
  { x: 50, y: 74 },
  { x: 83, y: 70 },
] as const;

const QUICK_BETS = [5, 10, 50, 100, 500] as const;
const MUTE_KEY = "danatel_penalty_muted";
const CONFETTI_COLORS = ["#FACC15", "#4ADE80", "#FDE68A", "#FFFFFF", "#34D399", "#FB923C"];

const CONFETTI = Array.from({ length: 22 }, (_, i) => ({
  left: 6 + ((i * 29) % 88),
  top: 30 + ((i * 17) % 24),
  size: 5 + (i % 4) * 2,
  round: i % 3 === 0,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  delay: (i % 7) * 0.05,
  duration: 1.15 + (i % 5) * 0.12,
  drift: (i % 2 === 0 ? 1 : -1) * (18 + ((i * 13) % 70)),
  spin: 180 + ((i * 47) % 500),
}));

function formatMoney(value: number | string): string {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return "0";
  return num.toLocaleString("tj-TJ", { maximumFractionDigits: 2 });
}

/** Муддати парвози тӯб: Суст=800мс, Миёна=700мс, Тез=600мс (дар доираи 0.6–0.8 с). */
const FLIGHT_MS: Record<"green" | "yellow" | "red", number> = {
  green: 800,
  yellow: 700,
  red: 600,
};

function flightMsOf(round: PenaltyPlayResult): number {
  const s = round.speed_level;
  return s === "green" || s === "yellow" || s === "red" ? FLIGHT_MS[s] : 700;
}

/** Завҷомаи давр: парвоз → нигоҳдорӣ (куҷо рафт) → корта → fade-out. */
const HOLD_MS = 700; // ~0.7 с ҳолати ниҳоӣ нигоҳ дошта мешавад
const CARD_MS = 1600; // кортаи натиҷа
const OUT_MS = 350; // fade-out-и корта
const SLOW_MS = 750; // спиннер танҳо агар ҷавоб аз аниматсия дертар шавад

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

function audioConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const legacy = (window as AudioWindow).webkitAudioContext;
  return window.AudioContext ?? legacy ?? null;
}

function tone(
  ctx: AudioContext,
  freq: number,
  at: number,
  duration: number,
  type: OscillatorType,
  volume: number,
  endFreq?: number,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), at + duration);
  }
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(at);
  osc.stop(at + duration + 0.02);
}

function noise(
  ctx: AudioContext,
  at: number,
  duration: number,
  volume: number,
  frequency: number,
): void {
  const frames = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  filter.Q.value = 0.8;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(at);
  source.stop(at + duration);
}

function playKick(ctx: AudioContext): void {
  const at = ctx.currentTime;
  tone(ctx, 180, at, 0.16, "sine", 0.18, 55);
  noise(ctx, at, 0.07, 0.1, 1800);
}

function playGoal(ctx: AudioContext): void {
  const at = ctx.currentTime;
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    tone(ctx, freq, at + i * 0.09, 0.18, "triangle", 0.1);
  });
  noise(ctx, at + 0.05, 0.55, 0.04, 1200);
}

function playSave(ctx: AudioContext): void {
  const at = ctx.currentTime;
  tone(ctx, 300, at, 0.2, "sawtooth", 0.08, 120);
  tone(ctx, 180, at + 0.12, 0.22, "triangle", 0.1, 70);
  noise(ctx, at, 0.08, 0.08, 900);
}

function vibrate(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* дастгоҳ вибратсияро дастгирӣ намекунад */
  }
}

export default function PenaltyPage() {
  const { t, user, balance, refreshUser, syncBalance, authReady } = useApp();
  const navigate = useNavigate();

  const [config, setConfig] = useState<PenaltyConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("shoot");
  const [zone, setZone] = useState<number>(1);
  /** Free-aim (0..1 of the goal) shared with the crosshair + aim arrow. */
  const [freeAim, setFreeAim] = useState({ x: 0.5, y: 0.5 });
  /** Mount point BELOW the pitch where the Shoot button is portaled. */
  const [shootDock, setShootDock] = useState<HTMLDivElement | null>(null);
  const [bet, setBet] = useState<string>("");
  const [phase, setPhase] = useState<Phase>("idle");
  /** Play mode: the pitch is expanded and the settings block is collapsed. */
  const [playMode, setPlayMode] = useState(false);
  const [result, setResult] = useState<PenaltyPlayResult | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [wins, setWins] = useState(0);
  const [flight, setFlight] = useState<FlightStyle | null>(null);
  const [slowReq, setSlowReq] = useState(false); // ҷавоб дертар аз аниматсия?
  const [cardOut, setCardOut] = useState(false); // fade-out-и кортаи натиҷа
  const [muted, setMuted] = useState(readMuted);
  const [topUpOpen, setTopUpOpen] = useState(false);
  /** 🤺 «Дуэл 1v1» дар ҳамон саҳифа: solo ⇄ duel (ҳамон header/баланс). */
  const [view, setView] = useState<"solo" | "duel">("solo");

  const sceneRef = useRef<HTMLDivElement | null>(null);
  const goalRef = useRef<HTMLDivElement | null>(null);
  const ballRef = useRef<HTMLDivElement | null>(null);
  const keeperRef = useRef<HTMLDivElement | null>(null);

  const audioRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef(muted);
  const aliveRef = useRef(true);
  const timersRef = useRef<number[]>([]);
  const busyRef = useRef(false);

  const loadConfig = useCallback(async () => {
    setErr(null);
    try {
      const next = await api.penaltyConfig();
      setConfig(next);
      if (!next.enabled) setErr(t("penaltyDisabled"));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t("errNetwork"));
    }
  }, [t]);

  useEffect(() => {
    setLoading(true);
    void loadConfig().finally(() => setLoading(false));
  }, [loadConfig]);

  useEffect(() => {
    if (!config) return;
    setBet((current) => {
      if (current.trim()) return current;
      const lo = Number(config.min_bet) || 1;
      const hi = Number(config.max_bet) || 500;
      return String(Math.min(Math.max(10, lo), hi));
    });
  }, [config]);

  useEffect(() => {
    mutedRef.current = muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    } catch {
      /* localStorage маҳдуд аст */
    }
  }, [muted]);

  const ensureAudio = useCallback((): AudioContext | null => {
    if (mutedRef.current) return null;
    const Ctor = audioConstructor();
    if (!Ctor) return null;
    try {
      let ctx = audioRef.current;
      if (!ctx || ctx.state === "closed") {
        ctx = new Ctor();
        audioRef.current = ctx;
      }
      if (ctx.state === "suspended") void ctx.resume();
      return ctx;
    } catch {
      return null;
    }
  }, []);

  const pushTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((timer) => timer !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
      const ctx = audioRef.current;
      audioRef.current = null;
      if (ctx && ctx.state !== "closed") void ctx.close();
    };
  }, []);

  const minBet = config ? Number(config.min_bet) : 1;
  const maxBet = config ? Number(config.max_bet) : 500;
  const coef = config?.mode_coefficients?.[mode] ?? "2.00";
  const isBusy = phase !== "idle";
  /** Тӯб дар ҷои ниҳоӣ аст (гол/сэйв/штанга) — фазаи нигоҳдорӣ ё корта. */
  const landed = phase === "hold" || phase === "result";
  const losses = Math.max(0, attempts - wins);

  const betNum = useMemo(() => {
    const next = Number(bet.replace(",", "."));
    return Number.isFinite(next) ? next : 0;
  }, [bet]);

  const betError = useMemo(() => {
    if (!bet.trim()) return null;
    if (betNum < minBet || betNum > maxBet) return t("invalidAmount");
    if (betNum > balance) return t("insufficientBalance");
    return null;
  }, [balance, bet, betNum, maxBet, minBet, t]);

  const canPlay =
    !!user &&
    !!config?.enabled &&
    !isBusy &&
    betNum >= minBet &&
    betNum <= maxBet &&
    betNum <= balance;

  // shoot → free aim (the pad fills the goal, so pad coords == goal coords);
  // defend → the 6 legacy zones.
  const aimPct =
    mode === "shoot"
      ? freeAim
      : { x: ZONE_POINTS[zone].x / 100, y: ZONE_POINTS[zone].y / 100 };

  const targetVars: CssVars = {
    "--zx": `${aimPct.x * 100}%`,
    "--zy": `${aimPct.y * 100}%`,
  };

  const aimTargetX = 7 + 86 * aimPct.x;
  const aimTargetY = 11 + 45 * aimPct.y;
  const aimDx = aimTargetX - 50;
  const aimControlX = 50 + aimDx * 0.55 + (aimDx >= 0 ? 10 : -10);
  const aimControlY = 84 + (aimTargetY - 84) * 0.35;
  const aimPath = `M 50 84 Q ${aimControlX} ${aimControlY} ${aimTargetX} ${aimTargetY}`;

  const buildFlight = useCallback((round: PenaltyPlayResult): FlightStyle | null => {
    const scene = sceneRef.current;
    const goal = goalRef.current;
    const ball = ballRef.current;
    const keeper = keeperRef.current;
    if (!scene || !goal || !ball || !keeper) return null;

    const sceneRect = scene.getBoundingClientRect();
    const goalRect = goal.getBoundingClientRect();
    const ballRect = ball.getBoundingClientRect();
    const keeperRect = keeper.getBoundingClientRect();
    if (!sceneRect.width || !goalRect.width) return null;

    let targetX: number, targetY: number, diveX: number, diveY: number;
    if (round.mode === "shoot") {
      // server response ball/keeper normalized 0..1 in SAME aim area as request; no clamp into goal
      const aimRect = document.querySelector(".pen-free-aim-area")?.getBoundingClientRect() ?? sceneRect; // same aim-area element as pointer
      targetX = aimRect.left - sceneRect.left + (round.ball?.x ?? 0.5) * aimRect.width;
      targetY = aimRect.top - sceneRect.top + (round.ball?.y ?? 0.5) * aimRect.height;
      diveX = aimRect.left - sceneRect.left + (round.keeper?.x ?? 0.5) * aimRect.width;
      diveY = aimRect.top - sceneRect.top + (round.keeper?.y ?? 0.5) * aimRect.height;
    } else {
      const ballZone = round.bot_zone;
      const keeperZone = round.zone;
      const target = ZONE_POINTS[ballZone] ?? ZONE_POINTS[4];
      const dive = ZONE_POINTS[keeperZone] ?? ZONE_POINTS[4];
      targetX = goalRect.left - sceneRect.left + (goalRect.width * target.x) / 100;
      targetY = goalRect.top - sceneRect.top + (goalRect.height * target.y) / 100;
      diveX = goalRect.left - sceneRect.left + (goalRect.width * dive.x) / 100;
      diveY = goalRect.top - sceneRect.top + (goalRect.height * dive.y) / 100;
    }

    const ballCenterX = ballRect.left - sceneRect.left + ballRect.width / 2;
    const ballCenterY = ballRect.top - sceneRect.top + ballRect.height / 2;
    const keeperCenterX = keeperRect.left - sceneRect.left + keeperRect.width / 2;
    const keeperCenterY = keeperRect.top - sceneRect.top + keeperRect.height / 2;

    const dx = Math.round(targetX - ballCenterX);
    const dy = Math.round(targetY - ballCenterY);
    const kdx = Math.round(diveX - keeperCenterX);
    const kdy = Math.round(diveY - keeperCenterY);
    const rotation = Math.abs(kdx) < 6 ? 0 : kdx > 0 ? 58 : -58;

    return {
      ball: {
        "--btx": `${dx}px`,
        "--bty": `${dy}px`,
        "--btx2": `${Math.round(dx * 0.52)}px`,
        "--bty2": `${Math.round(dy * 0.44 - 26)}px`,
        "--fdur": `${flightMsOf(round)}ms`,
      },
      keeper: {
        "--kdx": `${kdx}px`,
        "--kdy": `${kdy}px`,
        "--kdx2": `${Math.round(kdx * 0.55)}px`,
        "--kdy2": `${Math.round(kdy * 0.45 - 16)}px`,
        "--krot": `${rotation}deg`,
        "--krot2": `${Math.round(rotation * 0.55)}deg`,
        "--fdur": `${flightMsOf(round)}ms`,
      },
    };
  }, []);

  /**
   * Round pipeline AFTER the API answered — shared by BOTH play paths.
   *
   * ROOT CAUSE (Bug 2): the free-aim Shoot used to call api.playPenalty but return the
   * round only to PenaltyFreeAim, so none of this ran → no flight, no banner, no
   * balance/stat update (the button "did nothing"), while the page `result` from an
   * earlier round was never cleared → a stale loss stayed on screen.
   */
  const runRound = useCallback(
    (round: PenaltyPlayResult) => {
      if (!aliveRef.current) return;
      setResult(round);
      setFlight(buildFlight(round));
      setSlowReq(false);
      setCardOut(false);
      setAttempts((n) => n + 1);
      if ((round.result ?? "") === "win") setWins((n) => n + 1);
      setPhase("flight");

      const kickCtx = ensureAudio();
      if (kickCtx) playKick(kickCtx);

      const flightMs = flightMsOf(round);

      // 1) Тӯб ба нуқтаи ниҳоӣ расид → фазаи "hold": ~0.7 с ҳолати
      //    ниҳоӣ (куҷо рафт: гол/сэйв/штанга) нигоҳ дошта мешавад.
      pushTimer(
        () => {
          if (!aliveRef.current) return;
          setPhase("hold");
          const resultCtx = ensureAudio();
          if (resultCtx) {
            if (round.goal) playGoal(resultCtx);
            else playSave(resultCtx);
          }
          vibrate(round.result === "win" ? [40, 40, 80] : 90);
        },
        flightMs,
      );

      // 2) Сипас кортаи натиҷа (fade + scale) дар ПОЁНИ саҳна пайдо мешавад —
      //    ворота ва тӯб пинҳон намешаванд.
      pushTimer(
        () => {
          if (!aliveRef.current) return;
          setPhase("result");
          setShowBanner(true);
        },
        flightMs + HOLD_MS,
      );

      // 3) Корта fade-out мешавад…
      pushTimer(
        () => {
          if (!aliveRef.current) return;
          setCardOut(true);
        },
        flightMs + HOLD_MS + CARD_MS,
      );

      // 4) … ва саҳна бе ҷаҳиш ба андозаи оддӣ бармегардад (форма бо grid-анимация),
      //    ҳолати давр пок мешавад.
      pushTimer(() => {
        if (!aliveRef.current) return;
        setShowBanner(false);
        setCardOut(false);
        setPhase("idle");
        busyRef.current = false;
        setFlight(null);
        setResult(null);
        setPlayMode(false);
      }, flightMs + HOLD_MS + CARD_MS + OUT_MS);

      // 💰 Фавран баланси навро аз ҷавоби сервер нишон медорем
      syncBalance(round.balance);
      // 🔄 Ҳамзамон аз backend-и оммавӣ навсозӣ мекунем (тангаҳо, корбар)
      void refreshUser();
    },
    [buildFlight, ensureAudio, pushTimer, refreshUser, syncBalance],
  );

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    mutedRef.current = next;
    if (!next) {
      const Ctor = audioConstructor();
      if (Ctor) {
        try {
          let ctx = audioRef.current;
          if (!ctx || ctx.state === "closed") {
            ctx = new Ctor();
            audioRef.current = ctx;
          }
          if (ctx.state === "suspended") void ctx.resume();
        } catch {
          /* садо дастрас нест */
        }
      }
    }
  };

  const handlePlay = async () => {
    if (!canPlay || busyRef.current) return;
    busyRef.current = true;
    ensureAudio();
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setErr(null);
    setResult(null);
    setShowBanner(false);
    setFlight(null);
    setPhase("loading");
    setSlowReq(false);
    setCardOut(false);
    pushTimer(() => {
      if (aliveRef.current) setSlowReq(true);
    }, SLOW_MS);

    try {
      const round = await api.playPenalty({ mode, bet: betNum, zone });
      runRound(round);
    } catch (e) {
      if (!aliveRef.current) return;
      setErr(e instanceof ApiError ? e.message : t("errNetwork"));
      setFlight(null);
      setPhase("idle");
      setSlowReq(false);
      busyRef.current = false;
    }
  };

  /**
   * Free-aim shot — the orange Shoot button.
   * Clears any stale round FIRST (a previous loss used to stay stuck on screen), then
   * runs the SAME pipeline as handlePlay so the round really animates and settles.
   */
  const handleFreeAimShoot = useCallback(
    async (shot: { x: number; y: number; speed_level: "green" | "yellow" | "red"; idempotency_key: string }) => {
      // ⚠ reset the previous round BEFORE starting a new one
      setErr(null);
      setResult(null);
      setShowBanner(false);
      setFlight(null);
      setPhase("loading");
      busyRef.current = true;
      ensureAudio();
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
      setSlowReq(false);
      setCardOut(false);
      pushTimer(() => {
        if (aliveRef.current) setSlowReq(true);
      }, SLOW_MS);

      try {
        const round = await api.playPenalty({
          mode,
          bet: betNum,
          zone,
          x: shot.x,
          y: shot.y,
          speed_level: shot.speed_level,
          idempotency_key: shot.idempotency_key,
        });
        runRound(round);
        return (round ?? {}) as unknown as Record<string, unknown>;
      } catch (e) {
        if (aliveRef.current) {
          setErr(e instanceof ApiError ? e.message : t("errNetwork"));
          setPhase("idle");
          setSlowReq(false);
          busyRef.current = false;
        }
        throw e;
      }
    },
    [betNum, ensureAudio, mode, runRound, t, zone],
  );

  /**
   * 🟩 "Бозӣ кардан": the round plays INSIDE this same screen.
   * Opens the big play-mode scene (the settings block collapses) — the actual
   * API call happens when the user presses Shoot in the dock below the pitch.
   */
  const enterPlayMode = useCallback(() => {
    if (!canPlay) return;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setErr(null);
    setResult(null);
    setShowBanner(false);
    setFlight(null);
    setSlowReq(false);
    setCardOut(false);
    setPhase("idle");
    busyRef.current = false;
    setPlayMode(true);
  }, [canPlay]);

  const retryConfig = () => {
    setLoading(true);
    void loadConfig().finally(() => setLoading(false));
  };

  if (!authReady) {
    return (
      <div className="pen-page pen-page-full mx-auto w-full max-w-3xl px-4 py-12">
        <div className="pen-card flex min-h-[45vh] items-center justify-center gap-2 p-8 text-sm font-semibold text-slate-500">
          <Loader2 className="animate-spin" size={18} /> {t("loading")}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="pen-page pen-page-full mx-auto w-full max-w-3xl px-4 py-8">
        <div className="pen-card p-7 text-center sm:p-8">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-lg shadow-emerald-600/30">
            <Goal size={30} />
          </div>
          <h1 className="pen-title mt-4">{t("penaltyTitle")}</h1>
          <p className="mt-2 text-sm font-medium text-slate-600">{t("penaltyLoginHint")}</p>
          <Link
            to="/login?next=/penalty"
            className="mt-5 inline-flex w-full items-center justify-center rounded-2xl bg-brand-600 px-5 py-3 text-sm font-extrabold text-white shadow-lg shadow-brand-600/25 transition hover:bg-brand-700 active:scale-[.99]"
          >
            {t("login")}
          </Link>
          <Link
            to="/home"
            className="mt-2 inline-flex w-full items-center justify-center rounded-2xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {t("goHome")}
          </Link>
        </div>
      </div>
    );
  }

  // 🤺 Дуэл 1v1 — экрани алоҳида (header/баланс/садои худи Пеналти)
  if (view === "duel") {
    return <PenaltyDuel onExit={() => setView("solo")} muted={muted} />;
  }

  return (
    <div className="pen-page pen-page-full mx-auto w-full max-w-3xl">
      <section className={`pen-card ${playMode ? "is-play" : ""}`}>
        {/* 🔝 Сарлавҳаи дохилии бозӣ: бозгашт + баланс/тангаҳо + садо */}
        <header className="pen-topbar">
          <button
            type="button"
            onClick={() => navigate("/home")}
            className="pen-icon-btn pen-topbar-btn"
            aria-label={t("back")}
            title={t("back")}
          >
            <ArrowLeft size={18} />
          </button>

          <div className="pen-topbar-chips" aria-live="polite">
            <span
              className="pen-money-chip"
              title={`${t("balance")}: ${formatMoney(balance)} ${t("somoni")}`}
            >
              <Wallet size={13} aria-hidden="true" />
              <b className="pen-num" key={String(balance)}>{formatMoney(balance)}</b>
              <span className="pen-money-unit">{t("somoni")}</span>
            </span>

          </div>

          <button
            type="button"
            onClick={toggleMute}
            className="pen-icon-btn pen-topbar-btn"
            aria-pressed={muted}
            aria-label={muted ? t("penaltyUnmute") : t("penaltyMute")}
            title={muted ? t("penaltyUnmute") : t("penaltyMute")}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </header>

        <div className="pen-summary">
          <h1 className="pen-title">{t("penaltyTitle")}</h1>
          <div className="pen-hud pen-hud-stats">
            <div className="pen-hud-cell pen-hud-stat">
              <b className="pen-num" key={attempts}>{attempts}</b>
              <span>{t("penaltyAttempts")}</span>
            </div>
            <div className="pen-hud-cell pen-hud-stat">
              <b className="pen-num" key={wins}>{wins}</b>
              <span>{t("penaltyWins")}</span>
            </div>
            <div className="pen-hud-cell pen-hud-stat">
              <b className="pen-num" key={losses}>{losses}</b>
              <span>{t("penaltyLosses")}</span>
            </div>
          </div>
        </div>

        <div className="pen-scene" ref={sceneRef}>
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

          <div className={`pen-goal ${landed && result?.goal ? "is-shaking" : ""}`} ref={goalRef}>
            <div className="pen-net" />

            {/* ⚽ Free-aim (shoot mode only — in defend mode the pad would cover the zone
                buttons). Sends {x,y,speed_level} to the API and runs the full round
                pipeline through handleFreeAimShoot. */}
            {mode === "shoot" && (
              <PenaltyFreeAim
                busy={isBusy}
                dock={shootDock}
                onAimChange={setFreeAim}
                onShoot={handleFreeAimShoot}
              />
            )}

            {/* 6 invisible zones — defend mode only (shoot aims freely with the pad). */}
            {mode === "defend" && (
              <div className={`pen-zones ${isBusy ? "is-busy" : ""}`}>
                {ZONE_LABELS.map((label, index) => (
                  <button
                    key={label}
                    type="button"
                    className="pen-zone"
                    aria-label={`${t("penaltyZoneLabel")} ${index + 1}`}
                    aria-pressed={zone === index}
                    onClick={() => setZone(index)}
                    disabled={isBusy}
                  />
                ))}
              </div>
            )}

            <div
              className={`pen-keeper ${
                phase === "flight" || phase === "hold" || phase === "result" ? "is-diving" : ""
              }`}
              ref={keeperRef}
              style={flight?.keeper}
            >
              <div className="pen-keeper-char">
                <KeeperArt />
              </div>
            </div>

            {!isBusy && <div className="pen-target" style={targetVars} aria-hidden="true" />}
          </div>

          <svg
            className={`pen-aim ${isBusy ? "is-hidden" : ""}`}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <marker
                id="pen-aim-head"
                viewBox="0 0 6 6"
                refX="4.5"
                refY="3"
                markerWidth="5"
                markerHeight="5"
                orient="auto"
              >
                <path d="M0 0 6 3 0 6Z" fill="#FFE66D" />
              </marker>
            </defs>
            <path
              className="pen-aim-line"
              d={aimPath}
              markerEnd="url(#pen-aim-head)"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          <div className="pen-spot" aria-hidden="true" />

          <div
            className={`pen-ball ${
              phase === "flight" || phase === "hold" || phase === "result" ? "is-flying" : ""
            }`}
            ref={ballRef}
            style={flight?.ball}
          >
            <BallArt />
          </div>

          <div
            className={`pen-flash ${
              landed && result ? (result.result === "win" ? "is-win" : "is-loss") : ""
            }`}
            aria-hidden="true"
          />

          {showBanner && result?.result === "win" && (
            <div className="pen-confetti" aria-hidden="true">
              {CONFETTI.map((piece, index) => {
                const style: CssVars = {
                  left: `${piece.left}%`,
                  top: `${piece.top}%`,
                  width: `${piece.size}px`,
                  height: `${piece.round ? piece.size : piece.size * 1.6}px`,
                  backgroundColor: piece.color,
                  borderRadius: piece.round ? "999px" : "2px",
                  animationDelay: `${piece.delay}s`,
                  animationDuration: `${piece.duration}s`,
                  "--cx-drift": `${piece.drift}px`,
                  "--cx-spin": `${piece.spin}deg`,
                };
                return <span key={`confetti-${index}`} className="pen-confetti-piece" style={style} />;
              })}
            </div>
          )}

          {showBanner && result && (
            <div
              className={`pen-result ${result.result === "win" ? "is-win" : "is-loss"}${
                cardOut ? " is-out" : ""
              }`}
              role="status"
              aria-live="polite"
            >
              <small>{t("penaltyCoefHint")} ×{result.coefficient}</small>
              <strong>
                {result.result === "win"
                  ? result.goal
                    ? t("penaltyGoal")
                    : t("penaltySave")
                  : t("penaltyLosses")}
              </strong>
              <span>
                {result.result === "win"
                  ? `+${formatMoney(result.payout)} ${t("somoni")}`
                  : `-${formatMoney(result.bet)} ${t("somoni")}`}
              </span>
            </div>
          )}

          {/* Спиннер танҳо ҳангоми дерт шудани ҷавоб; БЕ blur-и саҳна */}
          {(loading || (phase === "loading" && slowReq)) && (
            <div className="pen-busy" role="status" aria-live="polite">
              <span className="pen-busy-pill">
                <Loader2 className="animate-spin" size={16} />
                <span>{phase === "loading" ? t("playing") : t("loading")}</span>
              </span>
            </div>
          )}
        </div>

        {/* ⚽ Shoot dock — portaled target for PenaltyFreeAim (meter + Shoot button).
            Lives BELOW the pitch so the ball / spot / pitch lines can never cover it.
            Only visible in play mode (see .pen-shoot-dock CSS). */}
        <div className="pen-shoot-dock" ref={setShootDock}>
          {mode === "defend" && (
            <button
              type="button"
              className="pen-dock-shoot"
              onClick={() => void handlePlay()}
              disabled={!canPlay}
            >
              {phase === "loading" && slowReq ? (
                <Loader2 className="animate-spin" size={18} />
              ) : (
                <Shield size={18} />
              )}
              {phase === "loading" && slowReq ? t("playing") : t("penaltyPlay")}
            </button>
          )}
        </div>

        {/* ⚠️ API error lives OUTSIDE the collapsing block → visible in play mode too. */}
        {err && config?.enabled && (
          <div className="pen-alert pen-alert-float" role="alert">
            {err}
          </div>
        )}

        {/* Settings collapse (grid 1fr → 0fr) while the pitch expands. */}
        <div className="pen-controls-wrap">
          <div className="pen-controls">
          {!loading && !config && (
            <div className="pen-alert" role="alert">
              <span>{err ?? t("errNetwork")}</span>
              <button type="button" onClick={retryConfig}>
                {t("retry")}
              </button>
            </div>
          )}

          {!loading && config && !config.enabled && (
            <div className="pen-off">
              <Shield size={22} />
              <span>{t("penaltyDisabled")}</span>
            </div>
          )}

          {!loading && config?.enabled && (
            <>
              <div className="pen-mode" role="group" aria-label={t("penaltyModeLabel")}>
                <button
                  type="button"
                  className="pen-mode-btn"
                  aria-pressed={mode === "shoot"}
                  onClick={() => setMode("shoot")}
                  disabled={isBusy}
                >
                  <Target size={16} />
                  {t("penaltyModeShoot")}
                </button>
                <button
                  type="button"
                  className="pen-mode-btn"
                  aria-pressed={mode === "defend"}
                  onClick={() => setMode("defend")}
                  disabled={isBusy}
                >
                  <Shield size={16} />
                  {t("penaltyModeDefend")}
                </button>
              </div>

              {/* 🤺 Дуэл 1v1 — бозии онлайн бар зидди дӯст */}
              <button
                type="button"
                className="pen-duel-entry"
                onClick={() => setView("duel")}
                disabled={isBusy || playMode}
              >
                <Swords size={16} />
                {t("duelTitle")}
              </button>

              <p className="pen-aim-hint">
                <Target size={13} />
                {mode === "shoot" ? t("penaltyAimShoot") : t("penaltyAimDefend")}
              </p>

              <div>
                <div className="pen-field-head">
                  <label className="pen-field-label" htmlFor="penalty-bet">
                    {t("penaltyBetLabel")}
                  </label>
                  <span className="pen-coef">
                    {t("penaltyCoefHint")} <b>×{coef}</b>
                  </span>
                </div>
                <div className="pen-input-wrap mt-1">
                  <input
                    id="penalty-bet"
                    className="pen-input"
                    type="number"
                    inputMode="decimal"
                    min={minBet}
                    max={maxBet}
                    step="0.01"
                    value={bet}
                    onChange={(e) => setBet(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") enterPlayMode();
                    }}
                    placeholder={t("penaltyBetPlaceholder")}
                    disabled={isBusy}
                  />
                  <span className="pen-input-unit">{t("somoni")}</span>
                </div>
                <div className="pen-chips mt-2" role="group" aria-label={t("penaltyBetLabel")}>
                  {QUICK_BETS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className="pen-chip"
                      aria-pressed={betNum === value}
                      onClick={() => setBet(String(value))}
                      disabled={isBusy || value > maxBet}
                    >
                      {value}
                    </button>
                  ))}
                </div>
                {betError && (
                  <div className="pen-bet-hint">
                    <span>{betError}</span>
                    {betNum > balance && (
                      <button
                        type="button"
                        className="pen-topup-link"
                        onClick={() => setTopUpOpen(true)}
                      >
                        <Wallet size={12} />
                        {t("topup")}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="pen-play"
                onClick={enterPlayMode}
                disabled={!canPlay || playMode}
              >
                {isBusy ? <Loader2 className="animate-spin" size={19} /> : <Goal size={19} />}
                {isBusy ? t("playing") : t("penaltyPlay")}
              </button>

              <p className="pen-info">{t("penaltySubtitle")}</p>

              {result && (
                <div className={`pen-last ${result.result === "win" ? "is-win" : "is-loss"}`}>
                  <div className="pen-last-row">
                    <span className="pen-last-outcome">
                      {result.goal ? <Goal size={14} /> : <Shield size={14} />}
                      {result.goal ? t("penaltyGoal") : t("penaltySave")}
                    </span>
                    <span className="pen-last-amount">
                      {result.result === "win"
                        ? `+${formatMoney(result.payout)}`
                        : `-${formatMoney(result.bet)}`}{" "}
                      {t("somoni")}
                    </span>
                  </div>
                  <div className="pen-last-picks">
                    <span>
                      {t("penaltyYouPicked")}: <b>{ZONE_LABELS[result.zone] ?? result.zone + 1}</b>
                    </span>
                    <span>
                      {t("penaltyBotPicked")}:{" "}
                      <b>{ZONE_LABELS[result.bot_zone] ?? result.bot_zone + 1}</b>
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
          </div>
        </div>
      </section>

      {/* 💳 Пур кардан — ҳангоми баланси нокифоя (поягоҳи BottomNav нест) */}
      <TopUpModal open={topUpOpen} onClose={() => setTopUpOpen(false)} />
    </div>
  );
}
