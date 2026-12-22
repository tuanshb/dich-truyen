// Từ điển tầng 2 (§8.3) cho Auto fix: tần suất âm tiết (FrequencyWords, CC BY-SA 4.0) và từ nhiều âm tiết
// (Viet74K của Hồ Ngọc Đức, GPL-2.0). Tải một lần, dùng chung cho luồng chính và Worker. Không có thì các quy tắc tầng 2 tự tắt.
let cached = null;
export function loadDict() {
  if (!cached) cached = (async () => {
    const base = new URL("./dict/", import.meta.url);
    const get = (n) => fetch(new URL(n, base)).then((r) => (r.ok ? r.text() : "")).catch(() => "");
    const [f, w, e] = await Promise.all([get("freq.txt"), get("words.txt"), get("en-telex.txt")]);
    if (!f || !w) return null;
    const freq = new Map(); let rank = 0;
    for (const line of f.split("\n")) { const i = line.indexOf("\t"); if (i > 0) freq.set(line.slice(0, i), +line.slice(i + 1)); }
    const top = new Set(); for (const k of freq.keys()) { if (rank++ >= 300) break; top.add(k); }
    const words = new Set(w.split("\n").filter(Boolean));
    // Từ tiếng Anh thông dụng trùng dạng lỗi gõ Telex (bus → bú), lấy từ FrequencyWords tiếng Anh
    const en = new Set(e.split("\n").filter(Boolean));
    return { freq, words, top, en };
  })().catch(() => null);
  return cached;
}
