/**
 * 🧹 Утилҳои UI барои Player ID / номи бозигар.
 * ────────────────────────────────────────────────────────────────
 * · Танҳо UI — ҳеҷ тағйири логика/API/state.
 * · `onlyDigits` — танҳо рақамҳоро нигоҳ медорад (барои майдонҳои
 *   `inputMode="numeric"`; бозиҳои бо матнии ID (`needs_text_id`) аз
 *   он истифода НАМЕБАРАНД).
 * · `sanitizePlayerName` — тоза кардани номи бозигар аз combining
 *   characters (U+0300–U+036F, масалан combining-circumflex + diaeresis),
 *   контрол-символҳо, zero-width ва фосилаҳои зиёд. Агар пас аз
 *   тозакунӣ холӣ ё хеле кӯтоҳ (<2 ҳарф) шавад → `""` (намоиш дода
 *   намешавад).
 * · Бе emoji.
 */

/** Танҳо рақамҳоро нигоҳ медорад. NFKC → рақамҳои пурра-астро ба ASCII. */
export function onlyDigits(value: string): string {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(/\D+/g, "");
}

/** Тоза кардани номи бозигар барои намоиш → ё рост, ё `""`. */
export function sanitizePlayerName(name: unknown): string {
  if (typeof name !== "string" || !name) return "";

  const cleaned = name
    .normalize("NFC")
    // combining marks (U+0300–U+036F)
    .replace(/[\u0300-\u036f]/g, "")
    // control characters (бе \n \t \r)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "")
    // zero-width / bidi marks / BOM
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // Ҳарф/рақамҳои ҳақиқӣ — агар камтар аз 2 бошад, ном нест
  const meaningful = cleaned.replace(/[^\p{L}\p{N}]/gu, "");
  return meaningful.length < 2 ? "" : cleaned;
}
