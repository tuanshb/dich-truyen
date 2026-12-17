"""Trích tên riêng và thành ngữ từ CVDICT (https://github.com/ph0ngp/CVDICT, CC BY-SA 4.0) thành hanviet/terms.json.
Dùng: python3 build_terms.py đường/dẫn/CVDICT.u8 terms.json"""
import re, json, sys
src, dst = sys.argv[1], sys.argv[2]
HAN = re.compile(r'^[\u3400-\u9fff\uf900-\ufaff·]+$')
N, Y = {}, {}
def first(d):
    g = d.split('/')[0]
    g = re.sub(r'\s*[（(][^)）]*[)）]', '', g)
    g = re.sub(r'\s*\[[^\]]*\]', '', g)
    return g.strip()
for l in open(src, encoding='utf-8'):
    if l.startswith('#'): continue
    m = re.match(r'(\S+) (\S+) \[([^\]]*)\] /(.*)/\s*$', l)
    if not m: continue
    tr, sm, py, d = m.groups()
    if d.startswith(('biến thể', 'xem ', 'dạng cổ', 'họ ')) or 'biến thể của' in d.split('/')[0]: continue
    g = first(d)
    if not g: continue
    if re.match(r'[A-Z]', py):
        if len(sm) < 2: continue
        g = re.split(r'[,;:]', g)[0].strip()
        w, al = [], g.split()
        for x in al:
            if not x[:1].isupper() or re.search(r'[\u3400-\u9fff\d]', x): break
            w.append(x)
        if not (1 <= len(w) <= 6): continue
        pz = re.sub(r'[^a-z]', '', re.sub(r'\d', '', py.lower()).replace('u:', 'v'))
        if re.sub(r'[^a-z]', '', g.lower()) == pz: continue  # chỉ là pinyin, để phiên âm Hán-Việt lo
        if len(w) < len(al) and len(w) < len(sm.replace('·', '')): continue  # bị cắt giữa chừng (vd "Ủy ban ...")
        g = ' '.join(w)
        for k in {sm, tr}:
            if HAN.match(k) and k not in N: N[k] = g
    elif len(sm) == 4 and HAN.match(sm) and '(thành ngữ)' in d.split('/')[0]:
        g = re.sub(r'^nghĩa đen[:,]?\s*', '', g.replace('(thành ngữ)', '')).strip(' ,;')
        if re.search(r'[\u3400-\u9fff]', g): continue
        if 2 <= len(g) <= 80:
            for k in {sm, tr}:
                if k not in Y: Y[k] = g
json.dump({'src': 'CVDICT (CC BY-SA 4.0)', 'n': N, 'y': Y}, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(N), len(Y))
