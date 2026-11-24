/**
 * 💱 Ягона форматкунандаи маблағ барои панели админ.
 *
 * Дар панели админ калимаи «сомонӣ» ба `sm` иваз шудааст:
 *   2.5  → "2,5 sm"
 *   81.5 → "81,5 sm"
 *   0    → "0,00 sm"
 * Арзишҳои API/DB тағйир намеёбанд — танҳо намоиш.
 */
export function formatSm(value: number | string | null | undefined): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0,00 sm";
  const abs = Math.abs(num);
  const text = num.toLocaleString("tj-TJ", {
    minimumFractionDigits: abs < 0.005 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `${text} sm`;
}

/** Танҳо рақам (бе `sm`) — барои шароити дарозонаи ҷадвалҳо. */
export function formatSmNumber(value: number | string | null | undefined): string {
  return formatSm(value).replace(" sm", "");
}
