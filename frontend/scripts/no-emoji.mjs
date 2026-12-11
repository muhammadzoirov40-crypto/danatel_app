#!/usr/bin/env node
/**
 * 🚫 no-emoji — scans ADMIN PANEL UI source for emoji / Unicode pictographs.
 * ═══════════════════════════════════════════════════════════
 * Regex (Unicode flag):
 *   /\p{Extended_Pictographic}|[\u{1F300}-\u{1FAFF}]|[\u2600-\u27BF]|\uFE0F/u
 *
 * ✅ Comments (block / line / JSX `{/* *​/}`) are STRIPPED — not rendered.
 * ✅ EXCLUDES: node_modules, dist, build output, test fixtures (`*.test.*`,
 *    `*.spec.*`, `__fixtures__`, `fixtures`, `tests/`), and this file.
 * ✅ USER-GENERATED content (names, reviews, comments, `game.emoji` DATA,
 *    i18n *values typed by users*) is NOT scanned — only UI source files.
 *    Backend data with `emoji`/`icon` fields is never rendered raw; see
 *    `<GameIcon>` / `<Icon>`. We never edit backend data.
 *
 * Usage: node scripts/no-emoji.mjs   (exit 1 if any rendered emoji found)
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname, sep } from "node:path";

export const EMOJI_RE =
  /\p{Extended_Pictographic}|[\u{1F300}-\u{1FAFF}]|[\u2600-\u27BF]|\uFE0F/u;

const EXT = new Set([".tsx", ".ts", ".jsx", ".js", ".css", ".html", ".vue"]);

/** ADMIN PANEL UI source roots (relative to `frontend/`). */
export const ROOTS = [
  "src/pages/admin",
  "src/components/admin",
  "src/components/BonusTiers.tsx",
  "src/components/TopupBonusAdmin.tsx",
  "src/components/GameLogo.tsx",
  "src/styles/admin-tokens.css",
];

const SKIP_DIR = new Set([
  "node_modules",
  "dist",
  "build",
  ".git",
  "__fixtures__",
  "fixtures",
  "tests",
]);
const SELF = "no-emoji.mjs";

function isTestFile(p) {
  return /\.(test|spec)\.[tj]sx?$/.test(p) || p.includes(`${sep}tests${sep}`);
}

/** Strip block, line, and JSX comments (keeps length≈, replaces with spaces). */
export function stripComments(src) {
  let out = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  out = out.replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => m.replace(/[^\n]/g, " "));
  out = out.replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, p) => p + " ".repeat(m.length - p.length));
  return out;
}

function* walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const e of entries) {
    const p = join(dir, e);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (!SKIP_DIR.has(e)) yield* walk(p);
    } else if (EXT.has(extname(p)) && p.endsWith(SELF) !== true) {
      yield p;
    }
  }
}

/** Collect every rendered emoji occurrence. Returns [{file,line,emoji,raw}]. */
export function findEmoji(roots = ROOTS, cwd = process.cwd()) {
  const files = [];
  for (const r of roots) {
    const abs = join(cwd, r);
    let st;
    try {
      st = statSync(abs);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      for (const f of walk(abs)) files.push(f);
    } else if (EXT.has(extname(abs)) && !abs.endsWith(SELF)) {
      files.push(abs);
    }
  }

  const offenders = [];
  for (const file of files) {
    if (isTestFile(file)) continue;
    let raw;
    try {
      raw = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const clean = stripComments(raw);
    const rawLines = raw.split(/\r?\n/);
    const cleanLines = clean.split(/\r?\n/);
    cleanLines.forEach((cl, i) => {
      const re = new RegExp(EMOJI_RE, "gu");
      const found = [];
      let m;
      while ((m = re.exec(cl)) !== null) found.push(m[0]);
      if (found.length) {
        offenders.push({
          file: file.replace(cwd + sep, ""),
          line: i + 1,
          emoji: found.join(" "),
          raw: (rawLines[i] || "").trim().slice(0, 72),
        });
      }
    });
  }
  offenders.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  return offenders;
}

// ── CLI ───────────────────────────────────────────────────
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith(SELF)) {
  const bad = findEmoji();
  if (bad.length === 0) {
    console.log("✅ no-emoji: no rendered emoji / Unicode pictograph in admin panel UI");
    process.exit(0);
  }
  console.error(`❌ no-emoji: ${bad.length} rendered emoji occurrence(s):`);
  for (const b of bad) console.error(`  ${b.file}:${b.line}  ${b.emoji}  ${b.raw}`);
  process.exit(1);
}
