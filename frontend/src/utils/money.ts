/**
 * 💱 Ягона форматкунандаи маблағ барои панели админ.
 *
 * Барои нишон додани маблағ танҳо рақам бармегардад; воҳиди «сомонӣ»
 * дар худи интерфейс як бор ва ошкоро илова мешавад.
 * Арзишҳои API/DB тағйир намеёбанд — танҳо намоиш.
 */
export function formatSm(value: number | string | null | undefined): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0,00";
  const abs = Math.abs(num);
  const text = num.toLocaleString("tj-TJ", {
    minimumFractionDigits: abs < 0.005 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return text;
}

/** Намоиши рақамӣ бе воҳид — барои ҷадвалҳо ва ҷойҳое, ки воҳид алоҳида аст. */
export function formatSmNumber(value: number | string | null | undefined): string {
  return formatSm(value);
}
