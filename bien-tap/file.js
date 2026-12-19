// Mở / lưu file văn bản: nhận diện encoding và kiểu xuống dòng, lưu lại đúng như gốc.
// Trình duyệt có File System Access API (Chrome/Edge máy tính) thì lưu đè đúng file đã mở;
// không có (điện thoại, Safari, Firefox) thì mở bằng hộp chọn file và lưu bằng cách tải về.

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/g;

export function decode(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return { text: new TextDecoder("utf-8").decode(b.subarray(3)), enc: "UTF-8 BOM" };
  if (b[0] === 0xff && b[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(b.subarray(2)), enc: "UTF-16 LE" };
  if (b[0] === 0xfe && b[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(b.subarray(2)), enc: "UTF-16 BE" };
  try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(b), enc: "UTF-8" }; } catch (e) { /* không phải UTF-8 */ }
  // File cũ: tiếng Trung (GB18030) hoặc tiếng Việt Windows-1258. Chọn theo tỉ lệ chữ Hán khi đọc thử bằng GB18030.
  const gb = new TextDecoder("gb18030").decode(b);
  const han = (gb.slice(0, 200000).match(CJK) || []).length;
  if (han > Math.min(gb.length, 200000) * 0.15) return { text: gb, enc: "GB18030" };
  return { text: new TextDecoder("windows-1258").decode(b), enc: "Windows-1258" };
}

export function eolOf(text) {
  const sample = text.length > 4e6 ? text.slice(0, 4e6) : text;
  const crlf = (sample.match(/\r\n/g) || []).length, lf = (sample.match(/\n/g) || []).length - crlf;
  if (!crlf && !lf) return { eol: "LF", mixed: false };
  return { eol: crlf >= lf ? "CRLF" : "LF", mixed: crlf > 0 && lf > 0 };
}

function utf16(text, le) {
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = le ? 0xff : 0xfe; out[1] = le ? 0xfe : 0xff;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i), j = 2 + i * 2;
    if (le) { out[j] = c & 255; out[j + 1] = c >> 8; } else { out[j] = c >> 8; out[j + 1] = c & 255; }
  }
  return out;
}

// Trả về { bytes, enc } — encoding thực sự đã dùng (GB18030/Windows-1258 không ghi được trong trình duyệt → UTF-8).
export function encode(text, enc, eol) {
  if (eol === "CRLF") text = text.replace(/\r?\n/g, "\r\n");
  if (enc === "UTF-16 LE") return { bytes: utf16(text, true), enc };
  if (enc === "UTF-16 BE") return { bytes: utf16(text, false), enc };
  const u = new TextEncoder().encode(text);
  if (enc === "UTF-8 BOM") { const o = new Uint8Array(u.length + 3); o.set([0xef, 0xbb, 0xbf]); o.set(u, 3); return { bytes: o, enc }; }
  return { bytes: u, enc: "UTF-8" };
}

const PICK = { types: [{ description: "Văn bản", accept: { "text/plain": [".txt", ".md"] } }], excludeAcceptAllOption: false };
export const canWriteBack = typeof window.showOpenFilePicker === "function";

// Mở file: trả về { file, handle } hoặc null nếu người dùng huỷ.
export async function pickFile(inputEl) {
  if (canWriteBack) {
    try { const [h] = await window.showOpenFilePicker(PICK); return { file: await h.getFile(), handle: h }; }
    catch (e) { if (e.name === "AbortError") return null; /* bị chặn trong iframe → dùng hộp chọn thường */ }
  }
  return new Promise((ok) => {
    inputEl.value = "";
    inputEl.onchange = () => ok(inputEl.files[0] ? { file: inputEl.files[0], handle: null } : null);
    inputEl.click();
  });
}

export async function readFile(file) {
  const { text, enc } = decode(await file.arrayBuffer());
  const { eol, mixed } = eolOf(text);
  return { text, enc, eol, mixed };
}

// Lưu: có handle thì ghi đè (trình duyệt ghi ra file tạm rồi thay, không hỏng file khi lỗi giữa chừng); không thì tải về.
export async function saveFile(doc, { name, handle, enc, eol }) {
  const r = encode(doc, enc, eol);
  if (handle && handle.createWritable) {
    if ((await handle.queryPermission?.({ mode: "readwrite" })) !== "granted" && (await handle.requestPermission?.({ mode: "readwrite" })) !== "granted") throw new Error("Chưa được cấp quyền ghi vào file.");
    const w = await handle.createWritable();
    await w.write(r.bytes); await w.close();
    return { how: "write", enc: r.enc };
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([r.bytes], { type: "text/plain" }));
  a.download = name || "van-ban.txt";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return { how: "download", enc: r.enc };
}
