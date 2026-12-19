// Lớp Auto fix trong CodeMirror: lưu vấn đề dưới dạng gạch sóng (Decoration.mark) để vị trí tự dời theo chỉnh sửa,
// bỏ vấn đề ở đoạn vừa bị sửa và báo cho app quét lại đúng các dòng đó; F8 / Shift+F8 nhảy vấn đề kế / trước.
import { StateField, StateEffect, EditorView, Decoration, EditorSelection } from "../vendor/codemirror.js";

const addIssues = StateEffect.define();   // { from, to, list } : xoá vấn đề cũ trong [from,to] rồi thêm list
const dropIssues = StateEffect.define();  // Set các đối tượng issue cần bỏ
const clearAll = StateEffect.define();
const markOf = (i) => Decoration.mark({ class: "afx afx-" + i.sev, issue: i });

export const afxField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    if (tr.docChanged) tr.changes.iterChangedRanges((fA, tA, fB, tB) => { deco = deco.update({ filter: (f, t) => t < fB || f > tB, filterFrom: Math.max(0, fB - 1), filterTo: tB + 1 }); });
    for (const e of tr.effects) {
      if (e.is(clearAll)) deco = Decoration.none;
      else if (e.is(dropIssues)) deco = deco.update({ filter: (f, t, v) => !e.value.has(v.spec.issue) });
      else if (e.is(addIssues)) {
        const { from, to, list } = e.value;
        if (from != null) deco = deco.update({ filter: (f, t, v) => !!v.spec.issue.ai || t <= from || f >= to, filterFrom: from, filterTo: to }); // quét lại offline không xoá gợi ý AI
        const len = tr.state.doc.length;
        const add = list.filter((i) => i.to <= len && i.from < i.to && tr.state.doc.sliceString(i.from, i.to) === i.orig).sort((a, b) => a.from - b.from).map((i) => markOf(i).range(i.from, i.to));
        if (add.length) deco = deco.update({ add, sort: true });
      }
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const hooks = { onChange: () => {}, onEdited: () => {} };
const notify = EditorView.updateListener.of((u) => {
  const a = u.startState.field(afxField, false), b = u.state.field(afxField, false);
  if (a !== b) hooks.onChange(u.view);
  if (u.docChanged) hooks.onChanges?.(u.view, u.changes);
  if (u.docChanged && !u.transactions.some((t) => t.isUserEvent("input.autofix.all"))) {
    // Dòng bị ảnh hưởng (trong tài liệu mới) để quét lại
    let lo = Infinity, hi = -1;
    u.changes.iterChangedRanges((fA, tA, fB, tB) => { lo = Math.min(lo, fB); hi = Math.max(hi, tB); });
    if (hi >= 0) hooks.onEdited(u.view, u.state.doc.lineAt(lo).number, u.state.doc.lineAt(hi).number);
  }
});
export const afxExtension = [afxField, notify];

export function setIssues(view, list, from = null, to = null) { view.dispatch({ effects: addIssues.of({ from, to, list }) }); }
export function clearIssues(view) { view.dispatch({ effects: clearAll.of(null) }); }
export function drop(view, issues) { view.dispatch({ effects: dropIssues.of(new Set(issues)) }); }
// Danh sách hiện tại [{from,to,issue}] theo thứ tự vị trí
export function listIssues(state) {
  const out = [], d = state.field(afxField, false); if (!d) return out;
  d.between(0, state.doc.length, (from, to, v) => { out.push({ from, to, issue: v.spec.issue }); });
  return out;
}
export function count(state) { const d = state.field(afxField, false); return d ? d.size : 0; }
export function locate(state, issue) {
  let r = null; state.field(afxField).between(0, state.doc.length, (from, to, v) => { if (v.spec.issue === issue) { r = { from, to }; return false; } });
  return r;
}
export function select(view, issue) {
  const r = locate(view.state, issue); if (!r) return false;
  view.dispatch({ selection: EditorSelection.range(r.from, r.to), effects: EditorView.scrollIntoView(r.from, { y: "center" }) });
  return true;
}
// Áp dụng một vấn đề với gợi ý thứ k
export function apply(view, issue, k = 0) {
  const r = locate(view.state, issue); if (!r) return false;
  if (view.state.doc.sliceString(r.from, r.to) !== issue.orig) { drop(view, [issue]); return false; }
  view.dispatch({ changes: { from: r.from, to: r.to, insert: issue.sugg[k] ?? "" }, effects: dropIssues.of(new Set([issue])), userEvent: "input.autofix" });
  return true;
}
// Áp dụng nhiều vấn đề trong một transaction (một bước undo). Bỏ các vấn đề chồng nhau. Trả về số chỗ đã sửa.
export function applyMany(view, items) {
  const changes = [], used = new Set(); let end = -1;
  for (const it of [...items].sort((a, b) => a.from - b.from)) {
    if (it.from < end || view.state.doc.sliceString(it.from, it.to) !== it.issue.orig) continue;
    changes.push({ from: it.from, to: it.to, insert: it.issue.sugg[0] ?? "" }); used.add(it.issue); end = it.to;
  }
  if (changes.length) view.dispatch({ changes, effects: dropIssues.of(used), userEvent: "input.autofix.all" });
  return changes.length;
}
export function jumpIssue(view, dir) {
  const list = listIssues(view.state); if (!list.length) return false;
  const head = view.state.selection.main;
  let t = dir > 0 ? list.find((x) => x.from > head.from) || list[0] : [...list].reverse().find((x) => x.from < head.from) || list[list.length - 1];
  view.dispatch({ selection: EditorSelection.range(t.from, t.to), effects: EditorView.scrollIntoView(t.from, { y: "center" }) });
  hooks.onJump?.(view, t.issue);
  return true;
}
