"""Lọc terms.json và names.json (chạy sau build_terms.py và build_sources.py).
Dùng: python3 build_filter.py đường/dẫn/CVDICT.u8
Bỏ khỏi terms.json (tên riêng CVDICT):
  - chữ cũng là từ thường (CVDICT có mục pinyin viết thường: 老板 ông chủ, 现代 hiện đại, 孙子 cháu nội…)
  - bản dịch không có chữ Việt (tên thương hiệu, tên nước ngoài: Robam, Hyundai, Milano) — Gemini tự dịch tốt hơn
  - đơn vị hành chính (Quận/Huyện/Trấn/Tỉnh/Khu…): trong truyện gần như luôn là nghĩa thường
Bỏ khỏi names.json: chữ cũng là từ thường (杜鹃 → Cuckoo, 流氓 → Boggart).
Mục bị bỏ được ghi vào flagged.json để ứng dụng dọn khỏi bảng thuật ngữ và kho chung đã lỡ nhận chúng."""
import re, json, sys, os
H = os.path.dirname(os.path.abspath(__file__))
low = set()
for l in open(sys.argv[1], encoding='utf-8'):
    if l.startswith('#'): continue
    m = re.match(r'(\S+) (\S+) \[([^\]]*)\] /', l)
    if m and not re.match(r'[A-Z]', m.group(3)): low.update((m.group(1), m.group(2)))
VN = re.compile(r'[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]', re.I)
ADM = re.compile(r'^(Quận|Huyện|Trấn|Tỉnh|Khu|Thị trấn|Thành phố|Hương|Thôn|Xã|Phường|Làng)\b')
fp = os.path.join(H, 'flagged.json')
F = json.load(open(fp, encoding='utf-8'))['f'] if os.path.exists(fp) else {}
def flag(k, v):
    L = F.setdefault(k, [])
    if v not in L: L.append(v)
tp = os.path.join(H, 'terms.json'); T = json.load(open(tp, encoding='utf-8'))
n0 = len(T['n'])
for k, v in list(T['n'].items()):
    if k in low or not VN.search(v) or ADM.match(v): flag(k, v); del T['n'][k]
json.dump(T, open(tp, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
np_ = os.path.join(H, 'names.json'); N = json.load(open(np_, encoding='utf-8'))
m0 = len(N['n'])
for k in [k for k in N['n'] if k in low]: flag(k, N['n'].pop(k))  # "" = phiên âm Hán-Việt của chính khoá
json.dump(N, open(np_, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump({'note': 'Mục từng được gợi ý nhầm (từ thường, thương hiệu, đơn vị hành chính). "" = phiên âm Hán-Việt của khoá. Ứng dụng dọn các cặp này khỏi bảng thuật ngữ và kho chung.', 'f': F},
          open(fp, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('terms', n0, '->', len(T['n']), '| names', m0, '->', len(N['n']), '| flagged keys', len(F))
