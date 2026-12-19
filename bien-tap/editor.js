// Tạo EditorView CodeMirror 6 cho mỗi panel: cột số dòng (đặt bên phải bằng CSS), số dòng hiện tại màu cam,
// lịch sử undo, thanh tìm/thay riêng (search.js), wrap và chỉ-đọc bật tắt được.
import {
  EditorState, Compartment, Prec,
  EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightActiveLine, drawSelection, dropCursor, highlightSpecialChars,
  defaultKeymap, history, historyKeymap, selectNextOccurrence,
} from "./vendor/codemirror.js";
import { searchExtension, searchKeys } from "./search.js";
import { bookmarkExtension, bookmarkKeys } from "./bookmarks.js";
import { navExtension, jumpDiff } from "./nav.js";
import { afxExtension, jumpIssue } from "./autofix/afx.js";

// Chữ tiếng Việt cho các thành phần có sẵn của CodeMirror (thanh tìm kiếm…)
const VI = {
  "Find": "Tìm", "Replace": "Thay bằng", "next": "kế tiếp", "previous": "trước", "all": "tất cả",
  "match case": "phân biệt hoa/thường", "by word": "nguyên từ", "regexp": "regex",
  "replace": "thay", "replace all": "thay tất cả", "close": "đóng",
  "current match": "kết quả hiện tại", "on line": "ở dòng", "replaced match on line $": "đã thay ở dòng $",
  "replaced $ matches": "đã thay $ chỗ", "Go to line": "Đi đến dòng", "go": "đi",
  "Control character": "Ký tự điều khiển", "Selection deleted": "Đã xoá vùng chọn",
};

export function createEditor(host, { onUpdate, onFocus, keys = [] }) {
  const wrapC = new Compartment(), roC = new Compartment();
  const base = (wrap, ro) => [
    lineNumbers(), highlightActiveLineGutter(), highlightActiveLine(), highlightSpecialChars(),
    history(), drawSelection(), dropCursor(),
    EditorState.phrases.of(VI),
    searchExtension, bookmarkExtension, navExtension, afxExtension,
    Prec.highest(keymap.of([...keys, ...searchKeys, ...bookmarkKeys, { key: "F7", run: (v) => jumpDiff(v, 1) }, { key: "Shift-F7", run: (v) => jumpDiff(v, -1) }, { key: "F8", run: (v) => jumpIssue(v, 1) }, { key: "Shift-F8", run: (v) => jumpIssue(v, -1) }])),
    keymap.of([...defaultKeymap, ...historyKeymap, { key: "Mod-d", run: selectNextOccurrence, preventDefault: true }]),
    wrapC.of(wrap ? EditorView.lineWrapping : []),
    roC.of([EditorState.readOnly.of(ro), EditorView.editable.of(!ro)]),
    EditorView.contentAttributes.of({ spellcheck: "false", autocorrect: "off", autocapitalize: "off", lang: "vi" }),
    EditorView.updateListener.of((u) => onUpdate(u)),
    EditorView.domEventHandlers({ focus: () => { onFocus(); return false; } }),
  ];
  let wrap = true, ro = false;
  const view = new EditorView({ parent: host, state: EditorState.create({ doc: "", extensions: base(wrap, ro) }) });
  return {
    view,
    // Nạp văn bản mới: tạo state mới để lịch sử undo bắt đầu lại từ đầu
    load(text) { view.setState(EditorState.create({ doc: text, extensions: base(wrap, ro) })); },
    setWrap(v) { wrap = v; view.dispatch({ effects: wrapC.reconfigure(v ? EditorView.lineWrapping : []) }); },
    setReadOnly(v) { ro = v; view.dispatch({ effects: roC.reconfigure([EditorState.readOnly.of(v), EditorView.editable.of(!v)]) }); },
    get wrap() { return wrap; }, get readOnly() { return ro; },
  };
}

// Đếm từ và ký tự (không tính ký tự xuống dòng) bằng một vòng lặp qua các khúc của văn bản, không tạo chuỗi lớn.
export function countText(text) {
  let words = 0, chars = 0, inWord = false;
  const it = text.iter();
  while (!it.next().done) {
    const s = it.value;
    if (it.lineBreak) { inWord = false; continue; }
    chars += s.length;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      const ws = c === 32 || c === 9 || c === 160 || c === 12288 || (c >= 8192 && c <= 8202);
      if (ws) inWord = false; else if (!inWord) { inWord = true; words++; }
    }
  }
  return { words, chars };
}
