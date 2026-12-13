// A hard-wrapped line between two CJK characters renders as a space in Chinese or Japanese.
//
//   node .github/scripts/check-cjk-wrap.mjs <dir>...

import { readFileSync } from "node:fs";
import { walk } from "./_lib.mjs";

const CJK = /[　-ヿ㐀-鿿＀-￯]/u;
// Inline markup at either side of the break: **, _, `, [text](url).
const TAIL = /(?:[*_`]|\]\([^)]*\)|\])+$/;
const HEAD = /^[*_`[]+/;
const BLOCK = /^(?:[-*+]\s|\d+[.)]\s|#|>|\||\{\{|<|---|$)/;

const bad = [];
let files = 0;
for (const dir of process.argv.slice(2)) {
  for (const file of walk(dir, ".md")) {
    if (!/\.(?:ja|zh(?:-[a-z]+)?)\.md$/i.test(file)) continue;
    files++;
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    const fm = lines[0].trim();
    const start = fm === "---" || fm === "+++" ? lines.findIndex((l, j) => j && l.trim() === fm) + 1 : 0;
    let fence = null;
    lines.forEach((line, i) => {
      if (i < start) return;
      const s = line.trim();
      // A fence closes on the same character, at least as long, with no info string.
      const f = s.match(/^(`{3,}|~{3,})(.*)/);
      if (f && (!fence || (f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()))) return void (fence = fence ? null : f[1]);
      const raw = lines[i - 1] ?? "", prev = raw.trim();
      // Skip headings and hard breaks (two trailing spaces or a backslash) on the line before.
      if (fence || !prev || BLOCK.test(s) || prev[0] === "#" || /(?: {2}|\\)$/.test(raw)) return;
      const left = prev.replace(TAIL, ""), right = s.replace(HEAD, "");
      if (CJK.test(left.at(-1) ?? "") && CJK.test(right[0] ?? "")) bad.push(`${file}:${i + 1}:${left.slice(-12)}⏎${right.slice(0, 12)}`);
    });
  }
}
if (!files) { console.error("  BAD  no Chinese or Japanese Markdown file found"); process.exit(1); }
if (bad.length) {
  console.error(`  BAD  ${bad.length} line(s) break between two CJK characters; join them:\n${bad.join("\n")}`);
  process.exit(1);
}
console.log(`  ${files} Chinese or Japanese files, no line breaks between two CJK characters`);
