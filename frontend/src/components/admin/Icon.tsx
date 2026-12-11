/**
 * 🔣 <Icon name="..." /> — ягона обер (wrapper) барои ҲАР ИКОНА дар панел.
 * ═══════════════════════════════════════════════════════════
 * ✅ Танҳо Lucide. Намоянда `name` аз манбаъи ягона `ADMIN_ICONS`.
 * ✅ inline SVG, 18–20px, stroke=2, currentColor (мутобиқи матн/тема).
 * ✅ Ҳеҷ emoji. Ҳарвақт фолбэки бехатар.
 *
 *   <Icon name="trophy" />
 *   <Icon name="accept" size={20} className="text-emerald-600" />
 *
 * Агар калид ёфт нашавад → бехатар `Inbox` (ҳеҷ гоҳ glyph-и emoji нест).
 */
import type { LucideIcon } from "lucide-react";
import { adminIcon, type AdminIconKey } from "./icons";

export function Icon({
  name,
  size = 18,
  strokeWidth = 2,
  className = "",
  label,
}: {
  name: AdminIconKey | string;
  size?: number;
  strokeWidth?: number;
  className?: string;
  /** Агар дода шавад → барои screen reader ном дорад; вагарна aria-hidden */
  label?: string;
}) {
  const Ico: LucideIcon = adminIcon(name);
  return (
    <Ico
      size={size}
      strokeWidth={strokeWidth}
      className={`shrink-0 ${className}`}
      aria-hidden={label ? undefined : true}
      role={label ? "img" : undefined}
      aria-label={label}
      focusable="false"
    />
  );
}

export default Icon;
