// Âm tiết tiếng Việt (§8.3 tầng 1): sinh bằng quy tắc ngữ âm, không cần nguồn ngoài.
// Dùng chung cho luồng chính và Web Worker (module thuần, không đụng DOM).

// Mỗi nguyên âm với 6 thanh: ngang, huyền, sắc, hỏi, ngã, nặng
const VOWELS = ["aàáảãạ", "ăằắẳẵặ", "âầấẩẫậ", "eèéẻẽẹ", "êềếểễệ", "iìíỉĩị", "oòóỏõọ", "ôồốổỗộ", "ơờớởỡợ", "uùúủũụ", "ưừứửữự", "yỳýỷỹỵ"];
const BASE = new Map(), TONE = new Map(), WITH = new Map();
for (const row of VOWELS) {
  const chars = [...row];
  chars.forEach((c, t) => { BASE.set(c, chars[0]); TONE.set(c, t); WITH.set(chars[0] + t, c); });
}
export const VN_LETTERS = new Set([..."bcdđghklmnpqrstvx", ...BASE.keys()]);
// Chữ có dấu riêng của tiếng Việt (để nhận ra dòng/từ là tiếng Việt)
export const VN_MARKED = new Set([...BASE.keys(), "đ"].filter((c) => !"aeiouy".includes(c)));

const ONSETS = ["ngh", "ng", "nh", "ch", "gh", "gi", "kh", "ph", "qu", "th", "tr", "b", "c", "d", "đ", "g", "h", "k", "l", "m", "n", "p", "r", "s", "t", "v", "x", ""];
const RHYMES = new Set(`a ai ao au ay an ang anh am ac ach ap at
ăn ăng ăm ăc ăp ăt âu ây ân âng âm âc âp ât
e eo en eng em ec ep et ê êu ên ênh êm êch êp êt
i ia iu in inh im ic ich ip it iêu iên iêng iêm iêc iêp iêt
o oi on ong om oc op ot oong ooc ô ôi ôn ông ôm ôc ôp ôt ơ ơi ơn ơm ơp ơt
u ua ui un ung um uc up ut uôi uôn uông uôm uôc uôt uân uâng uât uây
uy uya uyu uyn uynh uyt uych uyên uyêt uê uênh uêch uơ
ư ưa ưi ưu ưn ưng ưm ưc ưt ươi ươu ươn ương ươm ươc ươp ươt
y yêu yên yêm yêt
oa oai oay oan oang oanh oam oac oach oap oat oe oeo oen oet oăn oăng oăm oăc oăt`.split(/\s+/));
const FRONT = new Set(["e", "ê", "i", "y"]);
const STOP = /(p|t|c|ch)$/;

// Tách thanh: trả về [chữ không thanh, số thanh] hoặc null nếu có từ 2 dấu thanh
export function splitTone(s) {
  let t = 0, out = "";
  for (const c of s) {
    const k = TONE.get(c);
    if (k) { if (t) return null; t = k; out += BASE.get(c); } else out += c;
  }
  return [out, t];
}

const cache = new Map();
// s: một âm tiết viết thường, dạng NFC
export function isSyllable(s) {
  let r = cache.get(s);
  if (r === undefined) { r = check(s); if (cache.size > 50000) cache.clear(); cache.set(s, r); }
  return r;
}
function check(s) {
  if (!s || s.length > 8) return false;
  const st = splitTone(s); if (!st) return false;
  const [b, t] = st;
  for (const on of ONSETS) {
    if (!b.startsWith(on)) continue;
    let rh = b.slice(on.length); const rh0 = rh;
    if (!rh) continue;
    if (on === "gi" && rh[0] === "ê" && !RHYMES.has(rh)) rh = "i" + rh; // giếng, giêng
    if (on === "qu" && rh[0] === "y" && rh.length > 1 && !rh.startsWith("yê")) rh = "u" + rh; // quýt, quỳnh
    if (!RHYMES.has(rh)) continue;
    const f = rh[0];
    if (on === "c" && FRONT.has(f)) continue;
    if (on === "k" && !FRONT.has(f)) continue;
    if ((on === "gh" || on === "ngh") && !FRONT.has(f)) continue;
    if ((on === "g" && (f === "e" || f === "ê")) || (on === "ng" && FRONT.has(f))) continue;
    if (on === "qu" && (rh0[0] === "u" || rh0[0] === "o")) continue;
    if (rh.startsWith("iê") && !on) continue;
    if (rh.startsWith("yê") && on && on !== "qu") continue;
    if (STOP.test(rh) && t !== 0 && t !== 2 && t !== 5) continue;
    if (STOP.test(rh) && t === 0) continue;
    return true;
  }
  return false;
}

// Đặt dấu thanh cho một âm tiết không thanh. style: "old" (hòa, thúy) | "new" (hoà, thuý)
export function placeTone(b, t, style = "old") {
  if (!t) return b;
  const chars = [...b];
  let start = 0;
  if (b.startsWith("qu")) start = 2; else if (b.startsWith("gi") && chars.length > 2 && "aăâeêoôơuưy".includes(chars[2])) start = 2;
  const isV = (c) => BASE.has(c);
  let i = start; while (i < chars.length && !isV(chars[i])) i++;
  let j = i; while (j < chars.length && isV(chars[j])) j++;
  if (i >= chars.length) { // "gi" + thanh (gì): đặt lên i
    const k = chars.lastIndexOf("i"); if (k < 0) return b; chars[k] = WITH.get("i" + t); return chars.join("");
  }
  const cl = chars.slice(i, j).join(""), coda = j < chars.length;
  let pos;
  const mark = cl.search(/[ăâêôơư]/);
  if (cl.includes("ươ")) pos = i + cl.indexOf("ươ") + 1;
  else if (mark >= 0) pos = i + mark + (cl[mark] === "ư" && cl.length > mark + 1 && cl[mark + 1] === "ơ" ? 1 : 0);
  else if (coda) pos = j - 1;
  else if (cl.length >= 3) pos = i + 1;
  else if (cl.length === 2) pos = (style === "new" && /^(oa|oe|uy)$/.test(cl)) ? i + 1 : i;
  else pos = i;
  chars[pos] = WITH.get(chars[pos] + t) || chars[pos];
  return chars.join("");
}

// Kiểu đặt dấu (A7): trả về dạng theo style nếu chữ thuộc nhóm oa/oe/uy không có âm cuối, ngược lại trả về chính nó
export function restyle(s, style) {
  const st = splitTone(s); if (!st || !st[1]) return s;
  const [b, t] = st;
  if (b.startsWith("qu") || !/(oa|oe|uy)$/.test(b)) return s;
  return placeTone(b, t, style);
}

// Gõ Telex còn sót: dd→đ, aa→â, aw→ă, ee→ê, oo→ô, ow→ơ, uw→ư, chữ thanh s f r x j ở cuối
const TELEX_TONE = { s: 2, f: 1, r: 3, x: 4, j: 5 };
export function fromTelex(s, style) {
  let t = 0, b = s;
  const last = b[b.length - 1];
  if (b.length > 1 && TELEX_TONE[last] && /[aeiouyăâêôơư]/.test(b.slice(0, -1))) { t = TELEX_TONE[last]; b = b.slice(0, -1); }
  b = b.replace(/dd/g, "đ").replace(/aa/g, "â").replace(/aw/g, "ă").replace(/ee/g, "ê").replace(/oo/g, "ô").replace(/ow/g, "ơ").replace(/uw/g, "ư");
  const st = splitTone(b); if (!st) return null;
  if (st[1] && t) return null;
  const r = placeTone(st[0], t || st[1], style);
  return r !== s && isSyllable(r) ? r : null;
}

// Gợi ý sửa một âm tiết sai (khoảng cách chỉnh sửa 1, ưu tiên giữ khung chữ không dấu)
const ALPHA = [..."abcdđeghiklmnopqrstuvxy", ...[...BASE.keys()].filter((c) => !"aeiouy".includes(c))];
const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
export function suggest(s, style, max = 5, freq = null) {
  const out = new Set(), cs = [...s];
  const tx = fromTelex(s, style); if (tx) out.add(tx);
  // Sai luật chính tả phụ âm đầu: c/k, g/gh, ng/ngh
  const sp = [s.replace(/^c/, "k"), s.replace(/^k(?!h)/, "c"), s.replace(/^gh/, "g"), s.replace(/^g(?![hi])/, "gh"), s.replace(/^ngh/, "ng"), s.replace(/^ng(?!h)/, "ngh")].filter((w) => w !== s && isSyllable(w));
  sp.forEach((w) => out.add(w));
  const add = (w) => { if (w !== s && isSyllable(w)) out.add(w); };
  for (let i = 0; i < cs.length; i++) {
    add([...cs.slice(0, i), ...cs.slice(i + 1)].join(""));
    if (i < cs.length - 1) add([...cs.slice(0, i), cs[i + 1], cs[i], ...cs.slice(i + 2)].join(""));
    for (const a of ALPHA) if (a !== cs[i]) add([...cs.slice(0, i), a, ...cs.slice(i + 1)].join(""));
  }
  for (let i = 0; i <= cs.length; i++) for (const a of ALPHA) add([...cs.slice(0, i), a, ...cs.slice(i)].join(""));
  // Sắp xếp: Telex trước, rồi bản giữ nguyên khung chữ (chỉ khác dấu), rồi cùng độ dài
  const p = plain(s), t0 = (splitTone(s) || [0, 0])[1];
  // Có bảng tần suất: âm tiết càng phổ biến càng được ưu tiên (mỗi bậc 10 lần ≈ 1,2 điểm)
  const fr = (w) => (freq ? -Math.log10((freq.get(w) || 0) + 1) * 1.2 : 0);
  return [...out].map((w, k) => [w, (w === tx || sp.includes(w) ? 0 : 10) + (plain(w) === p ? 0 : 3) + ((splitTone(w) || [0, 0])[1] === t0 ? 0 : 2) + (w.length === s.length ? 0 : 1) + fr(w) + k / 1000])
    .sort((a, b) => a[1] - b[1]).slice(0, max).map((x) => x[0]);
}

// Tách chữ dính thành hai âm tiết hợp lệ (B2b): trả về danh sách phương án "a b"
export function splitStuck(s) {
  const cs = [...s], res = [];
  for (let i = 1; i < cs.length; i++) {
    const a = cs.slice(0, i).join(""), b = cs.slice(i).join("");
    if (a.length + b.length >= 3 && isSyllable(a) && isSyllable(b)) res.push(a + " " + b);
  }
  return res;
}
