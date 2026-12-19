// Bookmark dòng (§6.5): chấm xanh cạnh số dòng, bám theo vị trí khi chèn/xoá phía trên,
// Ctrl+F2 bật/tắt, F2 / Shift+F2 kế tiếp / trước (vòng lặp), nhãn tuỳ chọn, lưu bền vững theo tài liệu
// bằng số dòng + băm 64 ký tự đầu dòng; không khớp lại được thì giữ ở dạng "mồ côi" thay vì xoá im lặng.
import { StateField, StateEffect, RangeSet, EditorSelection, EditorView, GutterMarker, gutter } from "./vendor/codemirror.js";

class BM extends GutterMarker {
  constructor(label = "", kind = "") { super(); this.label = label; this.kind = kind; }
  eq(o) { return o.label === this.label && o.kind === this.kind; }
  toDOM() {
    const s = document.createElement("span");
    s.className = "bm-dot" + (this.kind ? " bm-" + this.kind : "");
    s.title = this.label || (this.kind === "ai" ? "Điểm dừng AI" : "Bookmark (bấm để bỏ)");
    if (this.kind === "ai") s.textContent = "⏸";
    return s;
  }
}
const bmSet = StateEffect.define();   // [{ pos, label, kind }] thay toàn bộ
const bmToggle = StateEffect.define(); // pos (đầu dòng)
const bmAdd = StateEffect.define();    // [pos] thêm nhiều (bỏ qua dòng đã có)
const bmLabel = StateEffect.define();  // { pos, label }
const bmRemove = StateEffect.define(); // pos

const build = (list) => RangeSet.of(list.map((b) => new BM(b.label, b.kind).range(b.pos)), true);
export function listOf(state) {
  const out = [], seen = new Set();
  state.field(bmField).between(0, state.doc.length, (from, _to, v) => {
    const line = state.doc.lineAt(from);
    if (seen.has(line.number + v.kind)) return; seen.add(line.number + v.kind);
    out.push({ pos: line.from, line: line.number, label: v.label, kind: v.kind, text: line.text });
  });
  return out.sort((a, b) => a.pos - b.pos);
}
export const bmField = StateField.define({
  create: () => RangeSet.empty,
  update(set, tr) {
    set = set.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(bmSet)) set = build(e.value);
      else if (e.is(bmToggle) || e.is(bmRemove) || e.is(bmLabel)) {
        const line = tr.state.doc.lineAt(e.is(bmLabel) ? e.value.pos : e.value);
        let had = null;
        set.between(line.from, line.to, (f, _t, v) => { if (!v.kind) had = v; });
        set = set.update({ filter: (f, _t, v) => !!v.kind || f < line.from || f > line.to });
        if (e.is(bmLabel)) set = set.update({ add: [new BM(e.value.label).range(line.from)], sort: true });
        else if (e.is(bmToggle) && !had) set = set.update({ add: [new BM().range(line.from)], sort: true });
      } else if (e.is(bmAdd)) {
        const have = new Set(listOf({ field: () => set, doc: tr.state.doc }).filter((b) => !b.kind).map((b) => b.line));
        const add = [];
        for (const p of e.value) { const l = tr.state.doc.lineAt(p); if (!have.has(l.number)) { have.add(l.number); add.push(new BM().range(l.from)); } }
        set = set.update({ add, sort: true });
      }
    }
    return set;
  },
});

export const hooks = { onChange: () => {} };
const bmGutter = gutter({
  class: "cm-bm-gutter",
  markers: (v) => v.state.field(bmField),
  initialSpacer: () => new BM(),
  domEventHandlers: {
    mousedown(view, block) { view.dispatch({ effects: bmToggle.of(block.from) }); return true; },
  },
});
const notify = EditorView.updateListener.of((u) => { if (u.startState.field(bmField) !== u.state.field(bmField)) hooks.onChange(u.view); });

/* ---------- Lệnh ---------- */
export function toggleBookmark(view) { view.dispatch({ effects: bmToggle.of(view.state.selection.main.head) }); return true; }
export function jumpBookmark(view, dir) {
  const list = listOf(view.state).filter((b) => !b.kind || b.kind === "ai");
  if (!list.length) { hooks.toast?.("Chưa có bookmark."); return true; }
  const cur = view.state.doc.lineAt(view.state.selection.main.head).number;
  let t = dir > 0 ? list.find((b) => b.line > cur) : [...list].reverse().find((b) => b.line < cur);
  if (!t) t = dir > 0 ? list[0] : list[list.length - 1];
  goto(view, t.pos); return true;
}
export function goto(view, pos) { view.dispatch({ selection: EditorSelection.cursor(pos), effects: EditorView.scrollIntoView(pos, { y: "center" }) }); view.focus(); }
export const setLabel = (view, pos, label) => view.dispatch({ effects: bmLabel.of({ pos, label }) });
export const removeBookmark = (view, pos) => view.dispatch({ effects: bmRemove.of(pos) });
export function addBookmarks(view, positions) { const before = listOf(view.state).length; view.dispatch({ effects: bmAdd.of(positions) }); return listOf(view.state).length - before; }
// Điểm dừng AI (giai đoạn 8): một marker đặc biệt, null để gỡ
export function setAiStop(view, pos) {
  const keep = listOf(view.state).filter((b) => b.kind !== "ai");
  if (pos != null) keep.push({ pos: view.state.doc.lineAt(pos).from, label: "⏸ Điểm dừng AI", kind: "ai" });
  view.dispatch({ effects: bmSet.of(keep.sort((a, b) => a.pos - b.pos)) });
}

/* ---------- Lưu bền vững: số dòng + băm 64 ký tự đầu dòng ---------- */
export function hash64(s) { let h = 2166136261; const t = s.slice(0, 64); for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
export function serialize(state) { return listOf(state).filter((b) => !b.kind).map((b) => ({ line: b.line, h: hash64(b.text), label: b.label || "" })); }
// Đặt lại từ dữ liệu đã lưu. Trả về danh sách mồ côi (không khớp được dòng nào)
export function restore(view, saved) {
  const doc = view.state.doc, placed = [], orphans = [];
  for (const b of saved || []) {
    if (b.orphan) { orphans.push(b); continue; }
    let ln = 0;
    if (b.line >= 1 && b.line <= doc.lines && hash64(doc.line(b.line).text) === b.h) ln = b.line;
    else for (let d = 1; d <= 300 && !ln; d++) {
      for (const c of [b.line - d, b.line + d]) if (c >= 1 && c <= doc.lines && hash64(doc.line(c).text) === b.h) { ln = c; break; }
    }
    if (ln) placed.push({ pos: doc.line(ln).from, label: b.label || "" });
    else orphans.push({ ...b, orphan: true });
  }
  view.dispatch({ effects: bmSet.of(placed.sort((a, b) => a.pos - b.pos)) });
  return orphans;
}

export const bookmarkExtension = [bmField, bmGutter, notify];
export const bookmarkKeys = [
  { key: "Mod-F2", run: toggleBookmark },
  { key: "F2", run: (v) => jumpBookmark(v, 1) },
  { key: "Shift-F2", run: (v) => jumpBookmark(v, -1) },
];
