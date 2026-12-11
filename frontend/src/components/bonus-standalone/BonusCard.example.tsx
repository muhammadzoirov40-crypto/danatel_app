import BonusCard from "./BonusCard";
import type { BonusCardProps } from "./BonusCard.types";

/**
 * Small usage example.
 * NOTE: wrapping example only — it is NOT wired into the app.
 */
export function BonusCardExample() {
  const props: BonusCardProps = {
    tiers: [
      { min: 100, bonus: 10 },
      { min: 300, bonus: 30 },
      { min: 500, bonus: 50 },
    ],
    days: [
      { label: "2 рӯз пеш", amount: 500 },
      { label: "Дирӯз", amount: 0 },
      { label: "Имрӯз", amount: 1000 },
    ],
    onTopUp: () => {
      // open top-up sheet
      console.log("open top-up");
    },
  };

  return <BonusCard {...props} />;
}

export default BonusCardExample;
