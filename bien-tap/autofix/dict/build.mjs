// Dựng dữ liệu từ điển cho Auto fix giai đoạn 7 (chạy tay, kết quả được commit):
//   node bien-tap/autofix/dict/build.mjs <vi_full.txt của FrequencyWords> <Viet74K.txt>
// freq.txt  : âm tiết hợp lệ + số lần xuất hiện (FrequencyWords, OpenSubtitles 2018, CC BY-SA 4.0)
// words.txt : từ nhiều âm tiết (Viet74K của Hồ Ngọc Đức, GPL-2.0), mỗi dòng một từ, các âm tiết cách nhau bằng dấu cách
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isSyllable } from "../syllable.js";
const here = dirname(fileURLToPath(import.meta.url));
const [fw, vk] = process.argv.slice(2);
const freq = new Map();
for (const line of readFileSync(fw, "utf8").split("\n")) {
  const [w, n] = line.trim().split(/\s+/); if (!w || !n) continue;
  const s = w.normalize("NFC").toLowerCase();
  if (+n >= 3 && isSyllable(s)) freq.set(s, (freq.get(s) || 0) + +n);
}
const fl = [...freq].sort((a, b) => b[1] - a[1]);
writeFileSync(join(here, "freq.txt"), fl.map(([w, n]) => w + "\t" + n).join("\n") + "\n");
const words = new Set();
for (const line of readFileSync(vk, "utf8").split("\n")) {
  for (const e of line.split(",")) {
    const w = e.normalize("NFC").toLowerCase().trim().replace(/-/g, " ").replace(/\s+/g, " ");
    const parts = w.split(" ");
    if (parts.length >= 2 && parts.length <= 4 && parts.every(isSyllable)) words.add(w);
  }
}
const wl = [...words].sort();
writeFileSync(join(here, "words.txt"), wl.join("\n") + "\n");
console.log("syllables", fl.length, "words", wl.length);
