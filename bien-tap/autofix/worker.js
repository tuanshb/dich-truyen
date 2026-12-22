// Web Worker quét Auto fix theo từng khúc dòng, gửi kết quả dần về luồng chính (§8.1, §8.5). Hủy bằng terminate().
import { scanLine } from "./rules.js";
import { loadDict } from "./dict.js";
onmessage = async (e) => {
  const { id, text, base, prev, opts } = e.data;
  opts.dict = await loadDict();
  opts.user = new Set(opts.user || []); opts.ignore = new Set(opts.ignore || []);
  const lines = text.split("\n"), BATCH = 4000;
  let off = base, p = prev, out = [];
  for (let i = 0; i < lines.length; i++) {
    scanLine(lines[i], off, p, opts, out);
    off += lines[i].length + 1; p = lines[i];
    if ((i + 1) % BATCH === 0 || i === lines.length - 1) {
      postMessage({ id, issues: out, done: i === lines.length - 1, pct: (i + 1) / lines.length });
      out = [];
    }
  }
  if (!lines.length) postMessage({ id, issues: [], done: true, pct: 1 });
};
