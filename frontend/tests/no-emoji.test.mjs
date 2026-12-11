/**
 * 🚫 Регрессияи emoji — тести воқеӣ.
 * `node --test tests/` — агар emoji ба сатрҳои РЕНДЕРшавандаи админ илова шавад, ТЕСТ НОКОМ мешавад.
 * Ҳарфи Unicode, агар дар шарҳ (comment) бошад → иҷозат (чоп намешавад).
 * Матни корбар/файлҳои тест/fixture баррасӣ намешаванд.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { findEmoji, EMOJI_RE, stripComments, ROOTS } from "../scripts/no-emoji.mjs";

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), "..");

test("regex matches emoji + pictographs + VS16 (sanity)", () => {
  for (const s of ["⚽", "🔥", "🩸", "💚", "⚙️", "✅", "❌", "⏳", "🔒", "⭐", "🗑", "️"]) {
    assert.ok(new RegExp(EMOJI_RE, "u").test(s), `should match: ${s}`);
  }
  // харф/рақам/тоҷикӣ → НЕ match
  for (const s of ["Панели идора", "Ctrl+F5", "trophy", "gamepad-2", "->", "12"]) {
    assert.ok(!new RegExp(EMOJI_RE, "u").test(s), `should NOT match: ${s}`);
  }
});

test("comments are stripped before scanning", () => {
  const src = `// ⚽ in line comment\n/* 🔥 in block */\n{/* ⚙️ JSX */}\nconst x = "no emoji"; // ✅ trailing\nconst y = 1;`;
  assert.ok(!new RegExp(EMOJI_RE, "u").test(stripComments(src)));
});

test("no rendered emoji in admin panel UI source", () => {
  const offenders = findEmoji(ROOTS, FRONTEND);
  assert.deepEqual(
    offenders,
    [],
    `emoji found in rendered admin UI:\n${offenders
      .map((o) => `  ${o.file}:${o.line} ${o.emoji}`)
      .join("\n")}`,
  );
});
