"""Soát âm chars.json và dựng names.json từ các nguồn cộng đồng (chạy sau build_hv.py).
Dùng: python3 build_sources.py THU_MUC_NGUON
THU_MUC_NGUON cần có:
  ChinesePhienAmWords.txt, Names.txt  — github.com/duongden/script-vietphrase-translator (GPL-3.0)
  TudienThienChuu.txt                  — github.com/catusf/tudien, dict/TudienThienChuu.txt
  han-viet-thanh-son-le-3.04.txt       — github.com/garfieldnate/uniunihan-db, data/included/vi/raw (GPL-3.0, Thanh Sơn Lê)
Quy tắc soát âm: âm đứng đầu (xếp theo tần suất dùng hiện đại) chỉ bị thay khi nó không có trong Thiều Chửu lẫn Thanh Sơn Lê
(thường là âm Nôm như 妈 má, 箱 rương) và PhienAm chọn một âm có trong hai bảng đó; âm cũ vẫn giữ lại phía sau.
Chữ chưa có trong bảng được bổ sung từ PhienAm, Thiều Chửu và Thanh Sơn Lê."""
import json, re, sys, os, collections, unicodedata
D = sys.argv[1]
H = os.path.dirname(os.path.abspath(__file__))
C = json.load(open(os.path.join(H, 'chars.json'), encoding='utf-8'))
WJ = json.load(open(os.path.join(H, 'words.json'), encoding='utf-8'))

TONES = {'\u0300', '\u0301', '\u0303', '\u0309', '\u0323'}
def split_tone(s):
    d = unicodedata.normalize('NFD', s); t = ''.join(c for c in d if c in TONES)
    return unicodedata.normalize('NFC', ''.join(c for c in d if c not in TONES)), t
def put_tone(base, t, i):
    return unicodedata.normalize('NFC', base[:i + 1] + t + base[i + 1:]) if t else base
def style(s, old=True):
    """oa/oe/uy không có phụ âm cuối: kiểu cũ đặt dấu ở chữ sau (hoà, huỷ), kiểu mới ở chữ trước (hòa, hủy)"""
    b, t = split_tone(s)
    m = re.search(r'(oa|oe|uy)$', b)
    if not t or not m or (b.startswith('qu') and m.group(1) == 'uy' and len(b) == 3) or b.startswith('gi') and False:
        return s
    j = m.start() + (1 if old else 0)
    return put_tone(b, t, j)
def norm(s):
    s = style(s.lower().strip(), old=False)
    b, t = split_tone(s)
    m = re.fullmatch(r'([bcdđghklmnprstvx]+)y', b)
    if m: s = put_tone(m.group(1) + 'i', t, len(m.group(1)))
    return s

PA = {}
for l in open(os.path.join(D, 'ChinesePhienAmWords.txt'), encoding='utf-8-sig'):
    if '=' in l:
        k, v = l.rstrip('\n').split('=', 1)
        if len(k) == 1 and v.strip(): PA[k] = v.strip().lower().split('/')[0].strip()
TC = {}
for l in open(os.path.join(D, 'TudienThienChuu.txt'), encoding='utf-8-sig'):
    p = l.split('\t')
    if len(p) >= 2 and len(p[0]) == 1: TC[p[0]] = [x.strip().lower() for x in p[1].split('|') if x.strip()]
TS = collections.defaultdict(list)
for l in open(os.path.join(D, 'han-viet-thanh-son-le-3.04.txt'), encoding='utf-8'):
    m = re.match(r'U\+([0-9A-F]+)\t(\S+)', l)
    if m: TS[chr(int(m.group(1), 16))].append(m.group(2).lower())

promo = added = extra = 0
for ch in set(C) | set(PA):
    rs = C[ch].split('|') if ch in C else []
    ns = [norm(x) for x in rs]
    pa = PA.get(ch); tc = (TC.get(ch) or [None])[0]
    def mine(x):  # dùng đúng cách viết đã có trong bảng nếu trùng
        n = norm(x)
        return rs[ns.index(n)] if n in ns else style(x)
    if rs:
        known = {norm(x) for x in TC.get(ch, []) + TS.get(ch, [])}
        if pa and tc and known and ns[0] not in known and norm(pa) in known and norm(pa) != ns[0]:
            v = mine(pa); rs = [v] + [x for x in rs if x != v]; promo += 1
        elif pa and norm(pa) not in ns:
            rs.append(style(pa)); extra += 1
    else:
        for x in ([pa] if pa else []) + TC.get(ch, []) + TS.get(ch, []):
            if x and norm(x) not in [norm(y) for y in rs]: rs.append(style(x))
        if rs: added += 1
    if rs: C[ch] = '|'.join(rs)
json.dump(C, open(os.path.join(H, 'chars.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('chars', len(C), 'promoted', promo, 'added', added, 'extra', extra)

# Tên riêng: bỏ bản dịch trùng với cách phiên âm tự động (ứng dụng tự tính được), chỉ giữ khoá
W, S = WJ['w'], WJ['s']; maxW = max(map(len, W))
def first(c): return (C.get(c) or c).split('|')[0]
def name(t):
    out, i = [], 0
    for L in (2, 1):
        if t[:L] in S and len(t) >= L: out.append(S[t[:L]]); i = L; break
    while i < len(t):
        L = min(maxW, len(t) - i)
        while L >= 2 and t[i:i + L] not in W: L -= 1
        if L >= 2: out.append(W[t[i:i + L]]); i += L
        else: out.append(first(t[i])); i += 1
    return ' '.join(x[:1].upper() + x[1:] for x in ' '.join(out).split(' '))
N = {}; same = 0
for l in open(os.path.join(D, 'Names.txt'), encoding='utf-8-sig'):
    if '=' not in l: continue
    k, v = l.rstrip('\n').split('=', 1); k = k.strip(); v = v.split('/')[0].strip()
    if not re.fullmatch(r'[\u3400-\u9fff\uf900-\ufaff]{2,8}', k): continue
    if not v or re.search(r'[\u3400-\u9fff]', v) or len(v.split()) > 6 or len(v) > 50: continue
    if v == name(k): v = ''; same += 1
    N[k] = v
json.dump({'src': 'Names.txt (cộng đồng convert, qua duongden/script-vietphrase-translator, GPL-3.0); "" = dùng phiên âm Hán-Việt', 'n': N},
          open(os.path.join(H, 'names.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('names', len(N), 'same-as-auto', same)
