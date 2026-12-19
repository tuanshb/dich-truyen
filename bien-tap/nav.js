// Tiện ích điều hướng (§6.6, §6.7, §6.9): nhận diện chương, đồng bộ cuộn hai panel, tô dòng khác nhau (diff).
import { StateField, StateEffect, EditorView, Decoration, EditorSelection } from "./vendor/codemirror.js";

/* ---------- Chương ---------- */
export const DEFAULT_CH_RE = [
  "^\\s*(Chương|CHƯƠNG)\\s+\\d+",
  "^\\s*(Chapter|CHAPTER)\\s+\\d+",
  "^#{1,3}\\s+",
  "^\\s*(Phần|PHẦN)\\s+\\S+",
  "^\\s*第\\s*[0-9零〇一二三四五六七八九十百千两]+\\s*[章节回卷]",
];
export function compileChRe(list) {
  const ok = [], bad = [];
  for (const s of list) { if (!s.trim()) continue; try { new RegExp(s, "u"); ok.push("(?:" + s + ")"); } catch (e) { bad.push(s); } }
  return { re: ok.length ? new RegExp(ok.join("|"), "u") : null, bad };
}
// Quét chương theo từng lát thời gian; gọi done(list) khi xong. Trả về hàm huỷ.
export function scanChapters(doc, re, done) {
  if (!re) { done([]); return () => {}; }
  let n = 1, cancelled = false;
  const out = [], total = doc.lines;
  const step = () => {
    if (cancelled) return;
    const t0 = performance.now();
    while (n <= total) {
      const line = doc.line(n);
      if (line.length && line.length <= 200 && re.test(line.text)) out.push({ line: n, pos: line.from, title: line.text.trim().slice(0, 120) });
      n++;
      if ((n & 1023) === 0 && performance.now() - t0 > 12) break;
    }
    if (n > total) done(out); else setTimeout(step, 0);
  };
  step();
  return () => { cancelled = true; };
}
export function chapterAt(list, lineNo) { let lo = 0, hi = list.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m].line <= lineNo) { r = m; lo = m + 1; } else hi = m - 1; } return r; }

/* ---------- Đồng bộ cuộn: theo tỉ lệ phần trăm, cờ syncing để tránh vòng lặp ---------- */
export function setupSyncScroll(views, isOn) {
  let syncing = false;
  views.forEach((v, i) => {
    v.scrollDOM.addEventListener("scroll", () => {
      if (!isOn() || syncing) return;
      const o = views[1 - i], s = v.scrollDOM, t = o.scrollDOM;
      const r = s.scrollTop / Math.max(1, s.scrollHeight - s.clientHeight);
      syncing = true;
      t.scrollTop = r * (t.scrollHeight - t.clientHeight);
      requestAnimationFrame(() => requestAnimationFrame(() => { syncing = false; }));
    }, { passive: true });
  });
  // "Gióng cùng dòng": đưa panel kia tới đúng số dòng đang ở đầu panel này
  return (from) => {
    const to = views[from === views[0] ? 1 : 0];
    const top = from.lineBlockAtHeight(from.scrollDOM.scrollTop), ln = from.state.doc.lineAt(top.from).number;
    const n = Math.min(ln, to.state.doc.lines), pos = to.state.doc.line(n).from;
    syncing = true;
    to.dispatch({ effects: EditorView.scrollIntoView(pos, { y: "start" }) });
    setTimeout(() => { syncing = false; }, 100);
    return n;
  };
}

/* ---------- Diff: tô dòng khác nhau ---------- */
const setDiff = StateEffect.define(); // { lines: [số dòng], cls } | null
const delLine = Decoration.line({ class: "cm-diff-del" }), insLine = Decoration.line({ class: "cm-diff-ins" });
export const diffField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(setDiff)) {
      if (!e.value) deco = Decoration.none;
      else {
        const d = tr.state.doc, mark = e.value.cls === "ins" ? insLine : delLine;
        deco = Decoration.set(e.value.lines.filter((n) => n >= 1 && n <= d.lines).map((n) => mark.range(d.line(n).from)), true);
      }
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});
let worker = null, seq = 0;
export function runDiff(va, vb) {
  if (!worker) worker = new Worker(new URL("./diff-worker.js", import.meta.url));
  const id = ++seq;
  return new Promise((ok) => {
    const on = (e) => { if (e.data.id !== id) return; worker.removeEventListener("message", on); ok(e.data); };
    worker.addEventListener("message", on);
    worker.postMessage({ id, a: va.state.doc.toString(), b: vb.state.doc.toString(), maxD: 4000 });
  });
}
export function showDiff(va, vb, r) {
  va.dispatch({ effects: setDiff.of(r ? { lines: r.delA, cls: "del" } : null) });
  vb.dispatch({ effects: setDiff.of(r ? { lines: r.insB, cls: "ins" } : null) });
}
export function hasDiff(v) { return v.state.field(diffField).size > 0; }
// Nhảy tới dòng khác kế tiếp / trước
export function jumpDiff(v, dir) {
  const set = v.state.field(diffField), head = v.state.doc.lineAt(v.state.selection.main.head);
  const all = []; set.between(0, v.state.doc.length, (f) => { all.push(f); });
  if (!all.length) return false;
  let t = dir > 0 ? all.find((p) => p > head.to) : [...all].reverse().find((p) => p < head.from);
  if (t == null) t = dir > 0 ? all[0] : all[all.length - 1];
  v.dispatch({ selection: EditorSelection.cursor(t), effects: EditorView.scrollIntoView(t, { y: "center" }) });
  return true;
}
export const navExtension = [diffField];
