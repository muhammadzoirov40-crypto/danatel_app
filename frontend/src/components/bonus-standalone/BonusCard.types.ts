/** 🎁 Top-up bonus card — types */

/** A bonus tier. `min` = minimum amount in sm to qualify; `bonus` = bonus in sm added. */
export interface BonusTier {
  /** Minimum top-up amount (sm) to qualify for this tier. */
  min: number;
  /** Bonus amount (sm) granted when `min` is reached. */
  bonus: number;
}

/** One day cell in the tracker. `amount` = confirmed top-up for that day (sm). */
export interface BonusDay {
  /** Day label (already Tajik, e.g. "2 рӯз пеш" / "Дирӯз" / "Имрӯз"). */
  label: string;
  /** Confirmed top-up amount for that day in sm. 0 → "off". */
  amount: number;
}

/** Props for <BonusCard />. Everything is computed from props; no hardcoded numbers. */
export interface BonusCardProps {
  /** Bonus tiers, e.g. [{min:100,bonus:10},{min:300,bonus:30},{min:500,bonus:50}]. */
  tiers: BonusTier[];
  /** Days in the tracker (e.g. 3: 2 рӯз пеш, Дирӯз, Имрӯз). */
  days: BonusDay[];
  /** Called when "Пур кардан" is pressed. */
  onTopUp: () => void;
}

/** Per-day computed values. */
export interface BonusDayComputed extends BonusDay {
  /** Highest tier bonus for this day (0 if none). */
  bonus: number;
  /** amount > 0 → reached. */
  reached: boolean;
}

/** Aggregated totals. */
export interface BonusCardTotals {
  /** Sum of day amounts (sm). */
  total: number;
  /** Sum of per-day bonuses (sm). */
  totalBonus: number;
  /** Per-day computed breakdown. */
  days: BonusDayComputed[];
  /** Number of days shown (for "Дар N рӯз пур кардед"). */
  daysCount: number;
}
