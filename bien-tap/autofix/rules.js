// Quy tắc Auto fix offline (§8.2 nhóm A, B1–B2). Module thuần: chạy được trong Web Worker và luồng chính.
// Mỗi vấn đề: { rule, sev: "safe"|"review"|"suspect", from, to, orig, sugg: [chuỗi…], reason }
import { isSyllable, restyle, suggest, splitStuck, fromTelex, splitTone, placeTone, VN_LETTERS, VN_MARKED } from "./syllable.js";

export const RULES = {
  A1: { sev: "safe", name: "Khoảng trắng thừa" },
  A2: { sev: "safe", name: "Khoảng trắng quanh dấu câu" },
  A3: { sev: "safe", name: "Dấu ba chấm, dấu câu lặp" },
  A4: { sev: "safe", name: "Dấu ngoặc, ngoặc kép" },
  A5: { sev: "safe", name: "Gạch đầu lời thoại" },
  A6: { sev: "safe", name: "Chuẩn hoá Unicode (NFC)" },
  A7: { sev: "safe", name: "Kiểu đặt dấu thanh" },
  A8: { sev: "safe", name: "Viết hoa đầu câu" },
  A9: { sev: "safe", name: "Hư từ lặp liền nhau" },
  B1: { sev: "review", name: "Âm tiết không hợp lệ" },
  B2: { sev: "review", name: "Chữ dính nhau" },
  B3: { sev: "review", name: "Từ lặp gần nhau" },
  B4: { sev: "review", name: "Âm tiết hiếm, có thể gõ nhầm" },
  C1: { sev: "suspect", name: "Nghi nhầm phụ âm, dấu hỏi ngã" },
  AI: { sev: "review", name: "Gợi ý của AI", ai: true },
};
// Mặc định: lời thoại không bị sửa hư từ lặp (nhấn mạnh, nói lắp), còn lại bật cả hai ngữ cảnh
export function defaultOpts() {
  const rules = {}; for (const k of Object.keys(RULES).filter((k) => !RULES[k].ai)) rules[k] = { p: true, d: k !== "A9" && k !== "B3" };
  return { rules, ellipsis: "...", quote: "curly", dash: "-", tone: "old" };
}
export const FUNC_WORDS = ["của", "và", "là", "những", "các", "để", "thì", "mà", "với", "cho", "đã", "sẽ", "đang", "bị", "được", "rằng", "nhưng", "hoặc", "tại", "vì", "nên", "từng", "cũng", "vẫn", "này", "ấy", "kia", "trong", "ngoài", "trên", "dưới"];
const FUNC = new Set(FUNC_WORDS);
// Tiếng đệm, thán từ, từ tượng thanh hay lặp có chủ ý
const INTERJ = new Set("ha hà há hì hi hí he hê hề hu hú hừ ừ ờ à á ồ ô ơ ối ui úi chà ôi ê hử hả rầm ầm bùm tách cộp lộp bộp đùng oà oa meo gâu ò e xoẹt vù ào".split(" "));
// Cặp dễ nhầm (C1): phụ âm đầu, âm cuối, dấu hỏi / ngã
const ONSET_PAIRS = [["s", "x"], ["ch", "tr"], ["gi", "d"], ["r", "d"], ["gi", "r"], ["l", "n"]];
const VCACHE = new Map();
function variants(lw, style) {
  const key = style + lw; let v = VCACHE.get(key);
  if (!v) { if (VCACHE.size > 30000) VCACHE.clear(); v = variants0(lw, style); VCACHE.set(key, v); }
  return v;
}
function variants0(lw, style) {
  const st = splitTone(lw); if (!st) return [];
  const [b, t] = st, out = new Set(), put = (bb, tt) => { const v = placeTone(bb, tt, style); if (v !== lw && isSyllable(v)) out.add(v); };
  const startsOn = (x, on) => x.startsWith(on) && !(on === "d" && x.startsWith("đ")) && !(on === "n" && /^n[gh]/.test(x)) && !(on === "c" && x.startsWith("ch"));
  for (const [a, c] of ONSET_PAIRS) { if (startsOn(b, a)) put(c + b.slice(a.length), t); if (startsOn(b, c)) put(a + b.slice(c.length), t); }
  if (t === 3) put(b, 4); else if (t === 4) put(b, 3);
  if (/ng$/.test(b)) put(b.slice(0, -1), t); else if (/[^h]n$|^n$/.test(b) && !/nh$/.test(b)) put(b + "g", t);
  if (/[^h]c$/.test(b)) put(b.slice(0, -1) + "t", t); else if (/t$/.test(b)) put(b.slice(0, -1) + "c", t);
  return [...out];
}
const ABBR = new Set(["mr", "mrs", "ms", "dr", "st", "jr", "sr", "tp", "tr", "v.v", "vv", "ths", "ts", "gs", "pgs", "bs", "ks", "no", "vol", "ch", "q", "p", "tx"]);
const WS = "[ \\t\\u00a0\\u3000]";
const TOKEN = /[\p{L}\p{M}]+/gu;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+\.[\w.]+/g;
const DASHES = "-–—―";

// Giữ kiểu hoa/thường của chữ gốc khi thay bằng gợi ý
function keepCase(orig, sug) {
  if (orig === orig.toUpperCase() && orig.length > 1) return sug.toUpperCase();
  if (orig[0] !== orig[0].toLowerCase()) return sug[0].toUpperCase() + sug.slice(1);
  return sug;
}

// Phạm vi lời thoại trong một dòng: dòng mở bằng gạch thoại, hoặc phần nằm trong ngoặc kép
function dialogueMask(line) {
  if (new RegExp(`^${WS}*[${DASHES}]`).test(line)) return () => true;
  const spans = []; let open = -1, straight = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "“" || c === "«") open = i;
    else if ((c === "”" || c === "»") && open >= 0) { spans.push([open, i]); open = -1; }
    else if (c === '"') { if (straight < 0) straight = i; else { spans.push([straight, i]); straight = -1; } }
  }
  if (open >= 0) spans.push([open, line.length]);
  if (!spans.length) return () => false;
  return (pos) => spans.some(([a, b]) => pos > a && pos <= b);
}

// Quét một mảng dòng. off: vị trí đầu dòng đầu tiên trong tài liệu; prev: dòng ngay trước (null nếu là đầu văn bản)
// Tên riêng, địa danh, thuật ngữ: chữ viết hoa giữa câu (hoặc đã gặp viết hoa giữa câu ở chỗ khác trong tài liệu)
// thì không bắt lỗi chính tả tiếng Việt. Đầu câu là đầu dòng hoặc sau dấu kết câu, ngoặc kép, gạch thoại.
const START_GAP = /[.!?…:;“”"«»()\[\]\u2013\u2014-]/;
const atStart = (line, toks, i) => i === 0 || START_GAP.test(line.slice(toks[i - 1].b, toks[i].a));
export function collectNames(lines, set = new Set()) {
  for (const line of lines) {
    if (!line || !/\p{Lu}/u.test(line)) continue;
    const toks = []; for (const m of line.matchAll(TOKEN)) toks.push({ t: m[0], a: m.index, b: m.index + m[0].length });
    for (let i = 1; i < toks.length; i++) {
      const t = toks[i].t, lw = t.toLowerCase();
      if (t[0] !== lw[0] && !(t.length > 1 && t === t.toUpperCase()) && !atStart(line, toks, i)) set.add(lw);
    }
  }
  return set;
}
// Từ trong bảng thuật ngữ của truyện (dòng "gốc = dịch"): lấy các chữ ở vế dịch, và chữ Latin ở vế gốc
export function glossaryTerms(text, set = new Set()) {
  for (const l of String(text || "").split(/\r?\n/)) {
    const i = l.indexOf("="); if (i <= 0) continue;
    const left = l.slice(0, i), right = l.slice(i + 1).replace(/^\s*giữ nguyên\b/i, "");
    for (const m of (right + " " + (/[a-z]/i.test(left) ? left : "")).matchAll(/[\p{L}\p{M}]+/gu)) set.add(m[0].toLowerCase().normalize("NFC"));
  }
  return set;
}

export function scanLines(lines, off, prev, o, out = []) {
  for (const line of lines) { scanLine(line, off, prev, o, out); off += line.length + 1; prev = line; }
  return out;
}

const EMPTY = new Set();
export function scanLine(line, off, prev, o, out) {
  if (!line) return out;
  const found = [];
  const dlg = dialogueMask(line);
  const on = (rule, pos) => { const r = o.rules[rule]; return r && (dlg(pos) ? r.d : r.p); };
  const add = (rule, from, to, sugg, reason, sev) => {
    const orig = line.slice(from, to);
    if (!on(rule, from)) return;
    if (o.ignore && o.ignore.has(rule + "|" + orig.toLowerCase())) return;
    found.push({ rule, sev: sev || RULES[rule].sev, from, to, orig, sugg: Array.isArray(sugg) ? sugg : [sugg], reason });
  };
  // A6: chưa ở dạng NFC thì chỉ báo A6 cho dòng này, các quy tắc khác chạy lại sau khi sửa
  if (line.normalize("NFC") !== line) {
    for (const m of line.matchAll(TOKEN)) { const t = m[0], n = t.normalize("NFC"); if (n !== t) add("A6", m.index, m.index + t.length, n, "Chữ đang ở dạng tổ hợp (dấu tách rời), chuyển về dạng dựng sẵn NFC để tìm kiếm và hiển thị đúng"); }
    return flush();
  }
  const urls = []; for (const m of line.matchAll(URL_RE)) urls.push([m.index, m.index + m[0].length]);
  const inUrl = (i) => urls.some(([a, b]) => i >= a && i < b);

  // A1 khoảng trắng thừa
  const lead = line.match(new RegExp(`^${WS}+`));
  if (lead && lead[0].length < line.length) add("A1", 0, lead[0].length, "", "Khoảng trắng đầu dòng");
  const trail = line.match(new RegExp(`${WS}+$`));
  if (trail) add("A1", trail.index, line.length, "", lead && lead[0].length === line.length ? "Dòng chỉ có khoảng trắng" : "Khoảng trắng cuối dòng");
  for (const m of line.matchAll(new RegExp(`(?<=\\S)(?:[ \\u00a0\\u3000]{2,}|[ \\u00a0\\u3000]*\\t${WS}*)(?=\\S)`, "g")))
    add("A1", m.index, m.index + m[0].length, " ", m[0].includes("\t") ? "Ký tự tab giữa dòng" : "Nhiều khoảng trắng liên tiếp");

  // A2 khoảng trắng quanh dấu câu
  for (const m of line.matchAll(/(?<=[\p{L}\p{N}”’)\]])[ \u00a0]+(?=[,.;:!?…])/gu)) {
    const nx = line.slice(m.index + m[0].length);
    if (/^\.\d/.test(nx) || inUrl(m.index)) continue;
    add("A2", m.index, m.index + m[0].length, "", "Không đặt khoảng trắng trước dấu câu");
  }
  for (const m of line.matchAll(/(?<=[\p{L}][”’)]?)([,;:])(?=[“«"]?\p{L})/gu)) {
    if (inUrl(m.index)) continue;
    add("A2", m.index, m.index + 1, m[1] + " ", "Thiếu khoảng trắng sau dấu câu");
  }
  for (const m of line.matchAll(/(?<=[\p{Ll}][”’)]?)(\.\.\.|[.!?…]+)(?=\p{Lu})/gu)) {
    if (inUrl(m.index)) continue;
    const w = line.slice(0, m.index).match(/([\p{L}.]+)[”’)]?$/u);
    const wl = w ? w[1].toLowerCase().replace(/^\.+/, "") : "", last = wl.split(".").pop();
    if (w && (ABBR.has(wl) || ABBR.has(last) || last.length === 1)) continue;
    add("A2", m.index, m.index + m[1].length, m[1] + " ", "Thiếu khoảng trắng sau dấu kết câu");
  }

  // A3 dấu ba chấm, dấu câu lặp
  const ell = o.ellipsis === "…" ? "…" : "...";
  for (const m of line.matchAll(/\.(?:[ ]?\.){2,}|…+/g)) if (m[0] !== ell) add("A3", m.index, m.index + m[0].length, ell, `Thống nhất dấu ba chấm thành "${ell}"`);
  for (const m of line.matchAll(/([!?,;:])\1+/g)) add("A3", m.index, m.index + m[0].length, m[1], "Dấu câu lặp");
  for (const m of line.matchAll(/(?<![.\d])\.\.(?![.\d])/g)) add("A3", m.index, m.index + 2, ".", "Hai dấu chấm liền nhau");

  // A4 ngoặc
  for (const m of line.matchAll(/([(\[])[ \u00a0]+(?=\S)/g)) add("A4", m.index + 1, m.index + m[0].length, "", "Không có khoảng trắng ngay sau dấu mở ngoặc");
  for (const m of line.matchAll(/(?<=\S)[ \u00a0]+(?=[)\]])/g)) add("A4", m.index, m.index + m[0].length, "", "Không có khoảng trắng ngay trước dấu đóng ngoặc");
  if (o.quote === "curly" || o.quote === "straight") {
    const [qo, qc] = o.quote === "curly" ? ["“", "”"] : ['"', '"'];
    const st = [...line.matchAll(/"/g)];
    if (o.quote === "curly" && st.length >= 2 && st.length % 2 === 0) st.forEach((m, i) => add("A4", m.index, m.index + 1, i % 2 ? qc : qo, "Thống nhất kiểu ngoặc kép “…”"));
    for (const m of line.matchAll(o.quote === "curly" ? /[«»]/g : /[“”«»]/g)) add("A4", m.index, m.index + 1, /[“«]/.test(m[0]) ? qo : qc, `Thống nhất kiểu ngoặc kép ${qo}…${qc}`);
    for (const m of line.matchAll(/([“«])[ \u00a0]+(?=\S)/g)) add("A4", m.index + 1, m.index + m[0].length, "", "Không có khoảng trắng ngay sau ngoặc kép mở");
    for (const m of line.matchAll(/(?<=\S)[ \u00a0]+(?=[”»])/g)) add("A4", m.index, m.index + m[0].length, "", "Không có khoảng trắng ngay trước ngoặc kép đóng");
  }

  // A5 gạch đầu lời thoại
  const dm = line.match(new RegExp(`^(${WS}*)([${DASHES}])(${WS}*)(?=[^\\s\\d${DASHES}])`));
  if (dm && DASHES.includes(o.dash)) {
    const want = o.dash + " ", got = dm[2] + dm[3];
    if (got !== want) add("A5", dm[1].length, dm[0].length, want, `Thống nhất gạch đầu lời thoại thành "${o.dash}" và một khoảng trắng`);
  }

  // Chữ trong dòng
  const toks = [];
  for (const m of line.matchAll(TOKEN)) toks.push({ t: m[0], a: m.index, b: m.index + m[0].length });
  const user = o.user || new Set();
  const func = o.func ? (o._fs || (o._fs = new Set(o.func))) : FUNC;
  const D = o.dict || null, style = o.tone === "new" ? "new" : "old";
  const names = o.names || EMPTY, terms = o.terms || EMPTY;
  const nonVN = (x) => x && /^[a-z]+$/i.test(x.t) && !isSyllable(x.t.toLowerCase());
  const sp = (x, y) => /^[ \u00a0]+$/.test(line.slice(x.b, y.a));
  const prevW = (i) => (i > 0 && sp(toks[i - 1], toks[i]) ? toks[i - 1].t.toLowerCase() : "");
  const nextW = (i) => (i + 1 < toks.length && sp(toks[i], toks[i + 1]) ? toks[i + 1].t.toLowerCase() : "");
  // Các cách sửa một chữ sai (một âm tiết, hoặc tách đôi, có thể kèm sửa một chữ cái ở một nửa) mà ghép với chữ bên cạnh
  // thành từ có trong từ điển. Xếp theo số cụm khớp rồi theo tần suất.
  function byContext(lw, i) {
    const pw = prevW(i), nw = nextW(i), W = D.words, F = D.freq;
    const hits = (c) => {
      const ps = c.split(" "), f = ps[0], l = ps[ps.length - 1];
      return (ps.length > 1 && W.has(c) ? 1 : 0) + (pw && W.has(pw + " " + f) ? 1 : 0) + (nw && W.has(l + " " + nw) ? 1 : 0);
    };
    const pool = new Set(suggest(lw, style, 40, F));
    const dd = lw.replace(/(.)\1+/gu, "$1"); if (dd !== lw && isSyllable(dd)) pool.add(dd);
    const cs = [...lw];
    for (let j = 1; j < cs.length; j++) {
      const a = cs.slice(0, j).join(""), b = cs.slice(j).join(""), va = isSyllable(a), vb = isSyllable(b);
      if (va && vb && a.length + b.length >= 3) pool.add(a + " " + b);
      if (va && b.length >= 2) for (const x of suggest(b, style, 30)) if (W.has(a + " " + x)) pool.add(a + " " + x);
      if (vb && a.length >= 1) for (const x of suggest(a, style, 30)) if (W.has(x + " " + b)) pool.add(x + " " + b);
    }
    const fr = (c) => Math.min(...c.split(" ").map((w) => F.get(w) || 0));
    // Số chỗ phải sửa: tách đúng chỗ hoặc bỏ chữ gõ thừa = 0, còn lại = 1. Tách ra chữ một ký tự ít gặp cũng tính 1.
    const edits = (c) => (c === dd || (c.replace(/ /g, "") === lw && !c.split(" ").some((w) => [...w].length === 1 && !"ởàạừơôêáảýồ".includes(w))) ? 0 : 1);
    const sc = [...pool].map((c) => [c, hits(c) * 2 - edits(c)]).filter((x) => hits(x[0]) > 0);
    if (!sc.length) return [];
    // Chỉ giữ các cách sửa có điểm cao nhất, để không đề xuất cách tách / sửa ra cụm vô nghĩa
    const best = Math.max(...sc.map((x) => x[1]));
    return sc.filter((x) => x[1] === best).sort((x, y) => fr(y[0]) - fr(x[0])).slice(0, 4).map((x) => x[0]);
  }
  const marked = toks.filter((k) => [...k.t.toLowerCase()].some((c) => VN_MARKED.has(c))).length;
  const vnLine = marked >= 3 && marked / toks.length >= 0.4;

  // A8 viết hoa đầu câu
  const capAt = (i, why) => {
    const k = toks.find((x) => x.a === i); if (!k || user.has(k.t) || inUrl(i)) return;
    add("A8", i, i + 1, line[i].toUpperCase(), why);
  };
  const first = line.match(new RegExp(`^${WS}*(?:[${DASHES}]${WS}*)?[“"«(]?(\\p{Ll})`, "u"));
  if (first && (prev == null || !prev.trim() || /[.!?…:”"»)]\s*$/.test(prev))) capAt(first[0].length - 1, "Viết hoa chữ đầu đoạn");
  for (const m of line.matchAll(/:\s*[“"«](\p{Ll})/gu)) capAt(m.index + m[0].length - 1, "Viết hoa chữ đầu lời dẫn trong ngoặc kép");
  for (const m of line.matchAll(/(?<!\.)([.!?])([”"’)»]?)(\s+)([“"«(]?)(\p{Ll})/gu)) {
    const before = line.slice(0, m.index).match(/([\p{L}.]+)$/u);
    if (before && (ABBR.has(before[1].toLowerCase()) || before[1].length === 1)) continue;
    capAt(m.index + m[0].length - 1, "Viết hoa sau dấu kết câu");
  }

  // A7, A9, B1, B2
  for (let i = 0; i < toks.length; i++) {
    const k = toks[i], lw = k.t.toLowerCase();
    // A9 hư từ lặp liền nhau
    if (i > 0) {
      const p = toks[i - 1];
      if (p.t.toLowerCase() === lw && func.has(lw) && /^[ \u00a0]+$/.test(line.slice(p.b, k.a))) add("A9", p.b, k.b, "", `Hư từ "${lw}" lặp liền nhau, xoá một lần`);
    }
    const raw = rawAround(line, k.a, k.b);
    if (/[\d@\/\\_]/.test(raw) || inUrl(k.a) || user.has(k.t) || user.has(lw)) continue;
    if (/[fjwz]/.test(lw) || [...lw].some((c) => !VN_LETTERS.has(c) && c !== "đ")) continue;
    if (k.t.length > 1 && k.t === k.t.toUpperCase()) continue;
    const hasMark = [...lw].some((c) => VN_MARKED.has(c));
    // A7 kiểu đặt dấu
    if (o.tone === "old" || o.tone === "new") {
      const r = restyle(lw, o.tone);
      if (r !== lw && isSyllable(lw)) add("A7", k.a, k.b, keepCase(k.t, r), o.tone === "old" ? "Đặt dấu kiểu cũ (hòa, thúy)" : "Đặt dấu kiểu mới (hoà, thuý)");
    }
    // B2c chữ thường liền chữ hoa giữa từ: bạnAnh
    const up = [...k.t].findIndex((c, j) => j > 0 && c !== c.toLowerCase() && k.t[j - 1] === k.t[j - 1].toLowerCase());
    // Chỉ khi chữ đầu viết thường (bạnAnh); viết hoa kiểu DeDe, McDonald là tên riêng
    if (up > 0 && k.t[0] === lw[0] && (hasMark || vnLine)) {
      const a = k.t.slice(0, up), b = k.t.slice(up);
      if (isSyllable(a.toLowerCase()) && isSyllable(b.toLowerCase())) { add("B2", k.a, k.b, a + " " + b, "Chữ thường dính liền chữ hoa, có thể thiếu khoảng trắng"); continue; }
    }
    // Tên riêng, địa danh, thuật ngữ, phiên âm có gạch nối (Mát-xcơ-va): không bắt lỗi chính tả tiếng Việt
    if (terms.has(lw) || /\p{L}-\p{L}/u.test(raw)) continue;
    if (k.t[0] !== lw[0] && (names.has(lw) || !atStart(line, toks, i))) continue;
    if (isSyllable(lw)) {
      // Tầng 2 (cần từ điển): B4 âm tiết hiếm gần âm phổ biến, C1 nghi nhầm theo cặp từ trong từ điển
      if (D && k.t === lw && (hasMark || vnLine)) {
        const gap = (x, y) => /^[ \u00a0]+$/.test(line.slice(x.b, y.a));
        const pw = i > 0 && gap(toks[i - 1], k) ? toks[i - 1].t.toLowerCase() : "", nw = i + 1 < toks.length && gap(k, toks[i + 1]) ? toks[i + 1].t.toLowerCase() : "";
        const inWord = (w) => (pw && D.words.has(pw + " " + w)) || (nw && D.words.has(w + " " + nw));
        if (!inWord(lw)) {
          if ((D.freq.get(lw) || 0) < 5 && variants(lw, style).length >= 0) {
            const c = suggest(lw, style, 12, D.freq).filter((s) => (D.freq.get(s) || 0) >= 2000).slice(0, 3);
            if (c.length) { add("B4", k.a, k.b, c, `"${lw}" rất hiếm gặp, có thể gõ nhầm`); continue; }
          }
          if (pw || nw) for (const v of variants(lw, style)) if (inWord(v)) { add("C1", k.a, k.b, [v], `Có thể nhầm: "${pw && D.words.has(pw + " " + v) ? pw + " " + v : v + " " + nw}" là từ có trong từ điển`); break; }
        }
      }
      continue;
    }
    if (!hasMark) {
      // Chữ không dấu: chỉ bắt lỗi gõ Telex còn sót trên dòng rõ ràng là tiếng Việt (tránh báo nhầm tiếng Anh)
      if (!vnLine) continue;
      // Từ tiếng Anh trùng dạng lỗi Telex (bus, max, Thor), hoặc nằm cạnh chữ nước ngoài khác: bỏ qua
      if ((D && D.en && D.en.has(lw)) || nonVN(toks[i - 1]) || nonVN(toks[i + 1])) continue;
      const tx = fromTelex(lw, o.tone === "new" ? "new" : "old");
      if (tx) add("B1", k.a, k.b, keepCase(k.t, tx), "Có vẻ là lỗi gõ Telex còn sót");
      continue;
    }
    // Có từ điển: chọn cách sửa theo cụm từ với chữ đứng trước, đứng sau (că ghét → căm ghét, lànhiệm vụ → là nhiệm vụ).
    // Có cách sửa tạo thành từ có nghĩa thì chỉ đề xuất những cách đó.
    if (D) {
      const ctx = byContext(lw, i);
      if (ctx.length) {
        const multi = ctx[0].includes(" ");
        add(multi ? "B2" : "B1", k.a, k.b, ctx.map((s) => keepCase(k.t, s)), multi ? (ctx.length > 1 ? "Chữ dính nhau, chọn cách tách theo cụm từ" : "Chữ dính nhau, tách theo cụm từ") : ctx.length > 1 ? "Sai chính tả, chọn cách sửa theo cụm từ" : "Sai chính tả, sửa theo cụm từ");
        continue;
      }
    }
    // Bỏ cách tách ra chữ một ký tự ít dùng (quáii → "quái i")
    let splits = splitStuck(lw).filter((x) => !x.split(" ").some((w) => [...w].length === 1 && !"ởàạừơôêáảýồ".includes(w)));
    if (D && splits.length > 1) { const sc = (s) => { const [a, b] = s.split(" "); return (D.words.has(s) ? 1e12 : 0) + Math.min(D.freq.get(a) || 0, D.freq.get(b) || 0); }; splits = splits.sort((x, y) => sc(y) - sc(x)); }
    const sg = suggest(lw, style, 5, D ? D.freq : null).map((s) => keepCase(k.t, s));
    // Chỉ sai dấu (cùng khung chữ không dấu) thì ưu tiên sửa dấu hơn là tách chữ
    const sameFrame = sg.filter((s) => plain(s) === plain(k.t));
    // Gõ thừa một chữ lặp (mớii, ngườii, đii): bỏ chữ lặp là cách sửa hợp lý nhất
    const dedup = lw.replace(/(.)\1+/gu, "$1");
    if (dedup !== lw && isSyllable(dedup)) { add("B1", k.a, k.b, [keepCase(k.t, dedup), ...splits.map((s) => { const j = s.indexOf(" "); return k.t.slice(0, j) + " " + k.t.slice(j); })], "Gõ thừa chữ"); continue; }
    if (sameFrame.length) { add("B1", k.a, k.b, sameFrame, sameFrame.length === 1 ? "Sai dấu, có một cách sửa" : "Sai dấu, chọn cách sửa"); continue; }
    if (splits.length) {
      add("B2", k.a, k.b, splits.map((s) => { const j = s.indexOf(" "); return k.t.slice(0, j) + " " + k.t.slice(j); }), splits.length > 1 ? "Hai âm tiết dính nhau, có nhiều cách tách" : "Hai âm tiết dính nhau");
      continue;
    }
    if (sg.length) add("B1", k.a, k.b, sg, sg.length === 1 ? "Âm tiết không hợp lệ, có một cách sửa" : "Âm tiết không hợp lệ trong tiếng Việt, chọn cách sửa");
    else add("B1", k.a, k.b, [], "Âm tiết không hợp lệ, không có gợi ý", "suspect");
  }
  // B3 từ lặp gần nhau trong cùng câu (cần từ điển để bỏ qua từ láy hợp lệ)
  if (D) for (let i = 1; i < toks.length; i++) {
    const w = toks[i].t.toLowerCase();
    if (user.has(toks[i].t) || toks[i].t[0] !== w[0] || !isSyllable(w)) continue;
    if (i >= 3 && /^[ \u00a0]+$/.test(line.slice(toks[i - 1].b, toks[i].a)) && /^[ \u00a0]+$/.test(line.slice(toks[i - 2].b, toks[i - 1].a)) && /^[ \u00a0]+$/.test(line.slice(toks[i - 3].b, toks[i - 2].a))
      && toks[i - 3].t.toLowerCase() === toks[i - 1].t.toLowerCase() && toks[i - 2].t.toLowerCase() === w && toks[i - 3].t.toLowerCase() !== w) {
      add("B3", toks[i - 2].b, toks[i].b, "", `Cụm "${toks[i - 1].t.toLowerCase()} ${w}" lặp liền nhau`); continue;
    }
    if (func.has(w)) continue;
    for (let dist = 1; dist <= 3 && i - dist >= 0; dist++) {
      const p = toks[i - dist]; if (p.t.toLowerCase() !== w) continue;
      if (/[.!?…;:”"»\n]/.test(line.slice(p.b, toks[i].a)) || (dist > 1 && line.slice(p.b, toks[i].a).includes(","))) break;
      // Kiểu láy AABB (đi đi lại lại): bỏ qua
      const lo = (j) => (toks[j] ? toks[j].t.toLowerCase() : "");
      if (dist === 1 && (lo(i + 1) === lo(i + 2) && lo(i + 1) || lo(i - 2) === lo(i - 3) && lo(i - 2))) break;
      // Từ ghép lặp (bánh mì … bánh mì): chỉ xét ở mức từ, không báo từng âm tiết
      if (dist > 1 && (D.words.has(lo(i - 1) + " " + w) || D.words.has(w + " " + lo(i + 1)))) break;
      if (dist === 1 && (D.words.has(w + " " + w) || INTERJ.has(w) || !/^[ \u00a0]+$/.test(line.slice(p.b, toks[i].a)))) break;
      if (dist > 1 && (D.top.has(w) || INTERJ.has(w))) break;
      if (dist === 1) add("B3", p.b, toks[i].b, "", `"${w}" lặp liền nhau`);
      else add("B3", toks[i].a, toks[i].b, [], `"${w}" lặp lại sau ${dist - 1} chữ, cân nhắc bỏ hoặc thay từ khác`);
      break;
    }
  }
  return flush();

  function flush() {
    // Bỏ các vấn đề chồng nhau trong cùng dòng (giữ cái được báo trước), rồi đổi sang vị trí trong tài liệu
    found.sort((x, y) => x.from - y.from || x.to - y.to);
    let end = -1;
    for (const f of found) {
      if (f.from < end || (f.from === end && f.from === f.to)) continue;
      end = f.to; f.from += off; f.to += off; out.push(f);
    }
    return out;
  }
}
const plain = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
// Chuỗi liền mạch (không khoảng trắng) chứa chữ, để nhận ra mã, số, đường dẫn
function rawAround(line, a, b) {
  while (a > 0 && !/\s/.test(line[a - 1])) a--;
  while (b < line.length && !/\s/.test(line[b])) b++;
  return line.slice(a, b);
}
