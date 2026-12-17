/* Tra âm Hán-Việt ngay trên máy, không gọi API.
   Dữ liệu (thư mục này): chars.json = chữ → các âm, âm thường dùng nhất đứng đầu;
   words.json = {w: từ có âm khác cách ghép từng chữ (chữ đa âm), s: âm khi là họ}.
   terms.json = tên riêng (n) và thành ngữ (y) lấy từ CVDICT, tải riêng khi cần bằng loadTerms().
   names.json = bộ tên Names.txt của cộng đồng convert (rỗng = dùng phiên âm), tải riêng bằng loadNames().
   Dùng: await HanViet.load(); HanViet.name("林动") → "Lâm Động"; HanViet.convert("修炼") → "tu luyện". */
(function () {
  "use strict";
  const here = document.currentScript && document.currentScript.src;
  const BASE = here ? new URL("./", here).href : "hanviet/";
  const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;
  let C = null, W = null, S = null, maxW = 1, loading = null, T = null, tLoading = null, N = null, nLoading = null;

  function load() {
    if (C) return Promise.resolve(true);
    if (!loading) loading = Promise.all(["chars", "words"].map(n =>
      fetch(BASE + n + ".json").then(r => { if (!r.ok) throw new Error("Không tải được bảng Hán-Việt (" + n + ")"); return r.json(); })
    )).then(([c, w]) => {
      C = c; W = w.w || {}; S = w.s || {};
      for (const k in W) if (k.length > maxW) maxW = k.length;
      return true;
    }).catch(e => { loading = null; throw e; });
    return loading;
  }
  const ready = () => !!C;
  const isHan = ch => HAN.test(ch);
  const readings = ch => (C && C[ch] ? C[ch].split("|") : []);
  const cap = s => s.replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

  /* Tách theo từ dài nhất có trong bảng từ (để chọn đúng âm của chữ đa âm), còn lại tra từng chữ.
     Chữ không phải chữ Hán được giữ nguyên. */
  function convert(text, opt) {
    if (!C) throw new Error("Chưa tải bảng Hán-Việt: gọi HanViet.load() trước");
    const t = String(text || ""), tk = [];
    let i = 0;
    if (opt && opt.name) for (const L of [2, 1]) { const s = t.slice(0, L); if (s.length === L && S[s]) { tk.push({ s: S[s], h: 1 }); i = L; break; } }
    while (i < t.length) {
      if (!isHan(t[i])) { let j = i; while (j < t.length && !isHan(t[j])) j++; tk.push({ s: t.slice(i, j), h: 0 }); i = j; continue; }
      let L = Math.min(maxW, t.length - i);
      while (L >= 2 && !W[t.slice(i, i + L)]) L--;
      if (L >= 2) { tk.push({ s: W[t.slice(i, i + L)], h: 1 }); i += L; }
      else { tk.push({ s: readings(t[i])[0] || t[i], h: 1 }); i++; }
    }
    let out = "";
    tk.forEach((b, k) => {
      const a = tk[k - 1];
      if (a && ((a.h && b.h) || (a.h && /^[\p{L}\p{N}]/u.test(b.s)) || (b.h && /[\p{L}\p{N}]$/u.test(a.s)))) out += " ";
      out += b.s;
    });
    return out;
  }
  /* Tên riêng: viết hoa đầu mỗi âm, chữ đầu đọc theo âm họ nếu có */
  const name = text => cap(convert(text, { name: true }));
  /* Âm họ của chữ (hoặc hai chữ) đầu, rỗng nếu không phải họ thường gặp */
  const surname = text => { if (!S) return ""; const t = String(text || ""); return S[t.slice(0, 2)] ? t.slice(0, 2) : S[t[0]] ? t[0] : ""; };

  /* Tên riêng và thành ngữ có sẵn bản dịch (CVDICT). Khoảng 850 KB, chỉ tải khi dịch truyện tiếng Trung */
  function loadTerms() {
    if (T) return Promise.resolve(true);
    if (!tLoading) tLoading = fetch(BASE + "terms.json").then(r => { if (!r.ok) throw new Error("Không tải được bảng tên riêng"); return r.json(); })
      .then(j => { T = { n: j.n || {}, y: j.y || {} }; return true; }).catch(e => { tLoading = null; throw e; });
    return tLoading;
  }
  const termsReady = () => !!T;
  /* Bản dịch có sẵn của một tên riêng (曹操 → Tào Tháo) hoặc thành ngữ, rỗng nếu không có */
  const term = w => (T && (T.n[w] || "")) || "";
  const idiom = w => (T && (T.y[w] || "")) || "";
  const termKeys = () => (T ? Object.keys(T.n) : []);

  /* Bộ tên của cộng đồng convert (~5 MB, nén còn ~1,3 MB): dùng làm nguồn gợi ý, không tự đưa vào bảng */
  function loadNames() {
    if (N) return Promise.resolve(true);
    if (!nLoading) nLoading = Promise.all([load(), fetch(BASE + "names.json").then(r => { if (!r.ok) throw new Error("Không tải được bộ tên"); return r.json(); })])
      .then(([, j]) => { N = j.n || {}; return true; }).catch(e => { nLoading = null; throw e; });
    return nLoading;
  }
  const namesReady = () => !!N;
  const hasName = w => !!N && Object.prototype.hasOwnProperty.call(N, w);
  /* Tên theo bộ Names: bản dịch có sẵn, hoặc phiên âm Hán-Việt khi bộ tên ghi rỗng; không có thì trả về rỗng */
  const nameOf = w => (hasName(w) ? N[w] || name(w) : "");

  window.HanViet = { loadNames, namesReady, hasName, nameOf, load, ready, convert, name, readings, surname, isHan, loadTerms, termsReady, term, idiom, termKeys };
})();
