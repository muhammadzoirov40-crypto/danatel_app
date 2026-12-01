/**
 * 🎨 Расмҳои муштараки Пеналти/Дуэл — дарвозабон ва тӯр.
 * Аз Penalty.tsx ба ин ҷо кӯчонида шуд, то PenaltyDuel ҲАМОН визуалҳоро
 * истифода барад бе circular-import (Penalty ↔ PenaltyDuel).
 */

export function KeeperArt() {
  return (
    <svg viewBox="0 0 120 150" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="pen-keeper-shirt" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFD54F" />
          <stop offset="1" stopColor="#FFC107" />
        </linearGradient>
        <linearGradient id="pen-keeper-shorts" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FB923C" />
          <stop offset="1" stopColor="#F97316" />
        </linearGradient>
        <linearGradient id="pen-keeper-glove" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFB74D" />
          <stop offset="1" stopColor="#FB8C00" />
        </linearGradient>
        <radialGradient id="pen-keeper-skin" cx="45%" cy="35%" r="75%">
          <stop offset="0" stopColor="#FFE0B2" />
          <stop offset="1" stopColor="#F6C387" />
        </radialGradient>
      </defs>

      <ellipse cx="60" cy="144" rx="34" ry="6" fill="rgba(4,28,13,.32)" />

      <rect x="42" y="97" width="15" height="34" rx="7" fill="#F97316" />
      <rect x="63" y="97" width="15" height="34" rx="7" fill="#F97316" />
      <rect x="42" y="116" width="15" height="16" rx="6" fill="#FFC107" />
      <rect x="63" y="116" width="15" height="16" rx="6" fill="#FFC107" />
      <path d="M39 136 q10 -6 19 0 l-1 7 q-9 4 -18 0 z" fill="#111827" />
      <path d="M62 136 q9 -6 19 0 l1 7 q-9 4 -18 0 z" fill="#111827" />

      <path
        d="M39 82 h42 v16 q0 10 -10 10 h-7 l-4 -12 -4 12 h-7 q-10 0 -10 -10 z"
        fill="url(#pen-keeper-shorts)"
      />

      <rect x="37" y="43" width="46" height="48" rx="17" fill="url(#pen-keeper-shirt)" />
      <path d="M60 43 l-9 20 9 28 9 -28 z" fill="#FB8C00" opacity=".85" />
      <path
        d="M51 43 q9 8 18 0"
        fill="none"
        stroke="#E0A800"
        strokeWidth="3"
        strokeLinecap="round"
      />

      <path
        d="M43 54 Q29 47 17 33"
        fill="none"
        stroke="#FFC107"
        strokeWidth="13"
        strokeLinecap="round"
      />
      <path
        d="M77 54 Q91 47 103 33"
        fill="none"
        stroke="#FFC107"
        strokeWidth="13"
        strokeLinecap="round"
      />
      <circle cx="15" cy="30" r="10" fill="url(#pen-keeper-glove)" />
      <circle cx="105" cy="30" r="10" fill="url(#pen-keeper-glove)" />
      <path d="M8 27 q7 -8 14 0" fill="none" stroke="#FFF3E0" strokeWidth="2" strokeLinecap="round" />
      <path d="M98 27 q7 -8 14 0" fill="none" stroke="#FFF3E0" strokeWidth="2" strokeLinecap="round" />

      <rect x="54" y="36" width="12" height="10" rx="5" fill="#F6C387" />
      <circle cx="60" cy="27" r="17" fill="url(#pen-keeper-skin)" />
      <path
        d="M44 24 q2 -17 16 -17 q14 0 16 17 q-6 -8 -16 -8 q-10 0 -16 8z"
        fill="#5D4037"
      />
      <ellipse cx="54" cy="28" rx="2.2" ry="2.8" fill="#111827" />
      <ellipse cx="66" cy="28" rx="2.2" ry="2.8" fill="#111827" />
      <path
        d="M55 35 q5 4 10 0"
        fill="none"
        stroke="#8D4E2A"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="44" cy="30" r="3.5" fill="#F6C387" />
      <circle cx="76" cy="30" r="3.5" fill="#F6C387" />

      <text
        x="60"
        y="77"
        textAnchor="middle"
        fontSize="17"
        fontWeight="800"
        fill="#8A5A00"
        fontFamily="inherit"
      >
        1
      </text>
    </svg>
  );
}

export function BallArt() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="pen-ball-surface" cx="35%" cy="28%" r="80%">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.62" stopColor="#F8FAFC" />
          <stop offset="1" stopColor="#CBD5E1" />
        </radialGradient>
        <clipPath id="pen-ball-clip">
          <circle cx="32" cy="32" r="30" />
        </clipPath>
      </defs>

      <circle cx="32" cy="32" r="30" fill="url(#pen-ball-surface)" />
      <g
        clipPath="url(#pen-ball-clip)"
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
      <g
        clipPath="url(#pen-ball-clip)"
        fill="none"
        stroke="#94A3B8"
        strokeWidth="1"
        opacity="0.75"
      >
        <path d="M32 21.5 32 16M41 29 53 28M37.5 40 47 46M26.5 40 16 60M23 29 15 18" />
      </g>
      <ellipse
        cx="22"
        cy="18"
        rx="12"
        ry="7"
        fill="rgba(255,255,255,.4)"
        transform="rotate(-28 22 18)"
        clipPath="url(#pen-ball-clip)"
      />
      <circle cx="32" cy="32" r="29.2" fill="none" stroke="rgba(15,23,42,.35)" strokeWidth="1.4" />
    </svg>
  );
}
