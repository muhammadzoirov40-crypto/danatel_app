import type { LucideIcon } from "lucide-react";
import { StatCard as PrimitiveStatCard, type Tone } from "./Primitives";

export interface StatCardProps {
  label: string;
  value: string;
  sub?: string;
  icon?: LucideIcon;
  tone?: Tone;
}

/** Нусхаи ҷудогонаи StatCard барои истифодаи мустақим дар экранҳои Admin. */
export default function StatCard(props: StatCardProps) {
  return <PrimitiveStatCard {...props} />;
}
