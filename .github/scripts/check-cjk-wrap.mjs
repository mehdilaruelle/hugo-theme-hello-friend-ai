// A hard-wrapped line between two CJK characters renders as a space in Chinese or Japanese.
//
//   node .github/scripts/check-cjk-wrap.mjs <dir>...

import { readFileSync } from "node:fs";
import { walk } from "./_lib.mjs";

const CJK = /[　-ヿ㐀-鿿＀-￯]/u;
// Inline markup at either side of the break: **, _, `, [text](url).
const TAIL = /(?:\*+|_+|`+|\]\([^)]*\)|\])+$/;
const HEAD = /^(?:\*+|_+|`+|\[)+/;
const BLOCK = /^(?:[-*+]\s|\d+[.)]\s|#|>|\||```|~~~|\{\{|<|---|$)/;

const bad = [];
let files = 0;
for (const dir of process.argv.slice(2)) {
  for (const file of walk(dir, ".md")) {
    if (!/\.(?:ja|zh(?:-[a-z]+)?)\.md$/i.test(file)) continue;
    files++;
    const lines = readFileSync(file, "utf8").split("\n");
    let front = 0, fence = null;
    lines.forEach((line, i) => {
      const s = line.trim();
      if (front < 2 && s === "---") return void front++;
      if (front === 1) return;
      const f = s.match(/^(```|~~~)/);
      if (f) return void (fence = fence === f[1] ? null : fence ?? f[1]);
      const prev = lines[i - 1]?.trim() ?? "";
      if (fence || !prev || BLOCK.test(s) || /^(```|~~~)/.test(prev)) return;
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
