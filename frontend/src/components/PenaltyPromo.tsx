import { Link } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";
import { useApp } from "../context/AppContext";

/** Коэффициенти ҷории бурд дар бозии Пеналти (барои бейҷи промо). */
const PROMO_COEFFICIENT = "2.00";

function PromoGoal() {
  return (
    <svg
      className="pen-promo-goal"
      viewBox="0 0 120 88"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id="pen-promo-net" width="9" height="9" patternUnits="userSpaceOnUse">
          <path
            d="M0 9 9 0M0 0l9 9"
            fill="none"
            stroke="rgba(255,255,255,.5)"
            strokeWidth="0.9"
          />
        </pattern>
        <linearGradient id="pen-promo-keeper" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE66D" />
          <stop offset="1" stopColor="#FFB020" />
        </linearGradient>
      </defs>

      <rect x="15" y="9" width="90" height="58" rx="5" fill="url(#pen-promo-net)" />
      <rect
        x="15"
        y="9"
        width="90"
        height="58"
        rx="5"
        fill="rgba(4,42,21,.18)"
        stroke="rgba(255,255,255,.9)"
        strokeWidth="3"
      />
      <path
        d="M15 9 7 17v58h90l8-8"
        fill="none"
        stroke="rgba(255,255,255,.72)"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M15 67h90" stroke="rgba(255,255,255,.92)" strokeWidth="4" strokeLinecap="round" />

      {/* Дарвозабон — нишонаи хурди графикӣ */}
      <g>
        <path
          d="M49 49c0-5 4-9 9-9s9 4 9 9v10H49Z"
          fill="url(#pen-promo-keeper)"
          stroke="rgba(94,60,0,.24)"
          strokeWidth="1"
        />
        <circle cx="58" cy="34" r="6" fill="#FFD9A6" stroke="rgba(94,60,0,.2)" strokeWidth="1" />
        <path
          d="M52 33c.5-5 3-7 6-7s5.5 2 6 7c-2-2-4-3-6-3s-4 1-6 3Z"
          fill="#5D4037"
        />
        <path
          d="M49 51 40 44M67 51l9-7"
          fill="none"
          stroke="#FFC107"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="38" cy="42" r="3.5" fill="#FFB020" />
        <circle cx="78" cy="42" r="3.5" fill="#FFB020" />
        <path d="M51 59v8M65 59v8" stroke="#FFB020" strokeWidth="5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function PromoBall() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="pen-promo-ball-surface" cx="35%" cy="28%" r="80%">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.62" stopColor="#F8FAFC" />
          <stop offset="1" stopColor="#CBD5E1" />
        </radialGradient>
        <clipPath id="pen-promo-ball-clip">
          <circle cx="32" cy="32" r="30" />
        </clipPath>
      </defs>
      <circle cx="32" cy="32" r="30" fill="url(#pen-promo-ball-surface)" />
      <g
        clipPath="url(#pen-promo-ball-clip)"
        fill="#111827"
        stroke="#111827"
        strokeWidth="1.2"
        strokeLinejoin="round"
      >
        <path d="M32 21.5 41 29 37.5 40 26.5 40 23 29Z" />
        <path d="M24 0 40 0 45 10 32 16 19 10Z" />
        <path d="M50 7 64 2 64 22 53 28 45 18Z" />
        <path d="M61 33 64 49 53 60 47 46 53 37Z" />
        <path d="M4 49 16 60 11 47 17 37 3 33Z" />
        <path d="M0 2 12 6 15 18 4 26 0 21Z" />
      </g>
      <ellipse
        cx="22"
        cy="18"
        rx="12"
        ry="7"
        fill="rgba(255,255,255,.4)"
        transform="rotate(-28 22 18)"
        clipPath="url(#pen-promo-ball-clip)"
      />
      <circle cx="32" cy="32" r="29.2" fill="none" stroke="rgba(15,23,42,.35)" strokeWidth="1.4" />
    </svg>
  );
}

/**
 * ⚽ Промо-баннери бозии Пеналти дар саҳифаи асосӣ.
 *
 * Тамоми баннер кликшаванда аст; CTA танҳо намуди тугма дорад (span),
 * то линки дохилӣ/тугмаи дохилӣ сохта нашавад. Барои корбари бевуруд
 * аввал саҳифаи вуруд кушода мешавад ва баъд ба `/penalty` бармегардад.
 */
export default function PenaltyPromo() {
  const { t, user } = useApp();
  const to = user ? "/penalty" : "/login?next=/penalty";

  return (
    <Link
      to={to}
      className="pen-promo group w-full h-[178px] rounded-3xl"
      aria-label={`${t("penaltyPromoTitle")} — ${t("penaltyPromoCta")}`}
    >
      <div className="pen-promo-head">
        <h2 className="pen-promo-title">{t("penaltyPromoTitle")}</h2>
        <span className="pen-promo-badge">
          <Sparkles size={11} aria-hidden="true" />×{PROMO_COEFFICIENT}
        </span>
      </div>

      <p className="pen-promo-text">{t("penaltyPromoText")}</p>

      <div className="pen-promo-bottom">
        <span className="pen-promo-cta" data-snow="button">
          {t("penaltyPromoCta")}
          <ArrowRight size={16} aria-hidden="true" />
        </span>

        <div className="pen-promo-art" aria-hidden="true">
          <PromoGoal />
          <span className="pen-promo-ball">
            <PromoBall />
          </span>
        </div>
      </div>
    </Link>
  );
}
