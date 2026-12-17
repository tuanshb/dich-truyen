import json,re,sys,collections,os
HV='/tmp/hv2/hanviet-pinyin-words-2.1.7/package/src/hanvietData.js'
CE='/tmp/hv2/cedict-json-1.3.20251213/package/cedict.json'
out=sys.argv[1]
s=open(HV,encoding='utf-8').read();s=s[s.index('{'):s.rindex('}')+1]
hv=json.loads(s)
ce=json.load(open(CE,encoding='utf-8'))
isH=lambda c:'\u3400'<=c<='\u9fff' or '\uf900'<=c<='\ufaff'
def syl(p):return p.lower().replace('ü','u:').replace('v','u:') if False else p.lower()
def hv_of(t,py):
    d=hv.get(t)
    if not d:return None
    if '*' in d:return d['*']
    if py in d and d[py]:return d[py]
    if py.endswith('5'):
        for tn in '1234':
            if d.get(py[:-1]+tn):return d[py[:-1]+tn]
    return None
# Đếm cách đọc thực tế của từng chữ (giản thể và phồn thể) trên toàn CEDICT, qua chữ phồn thể tương ứng và pinyin
cnt=collections.defaultdict(collections.Counter)
for e in ce:
    T,S=e['traditional'],e['simplified'];P=e['pinyin'].split()
    if len(T)!=len(P) or len(S)!=len(T):continue
    for t,sc,p in zip(T,S,P):
        if not isH(t):continue
        h=hv_of(t,syl(p))
        if not h:continue
        for c in {t,sc}:cnt[c][h[0]]+=1
chars={}
for c in set(hv)|set(cnt):
    order=[r for r,_ in cnt[c].most_common()]
    for v in (hv.get(c) or {}).values():
        for r in v:
            if r and r not in order:order.append(r)
    if order:chars[c]=order
simp=sum(1 for c in chars if c not in hv)
first={c:r[0] for c,r in chars.items()}
# words: keep only those whose pinyin-based reading differs from char-by-char default
words={}
for e in ce:
    P=[syl(p) for p in e['pinyin'].split()]
    for W in {e['simplified'],e['traditional']}:
        if len(W)<2 or len(W)!=len(P) or not all(isH(c) for c in W):continue
        T=e['traditional']
        rs=[]
        for t,p in zip(T,P):
            h=hv_of(t,p);rs.append(h[0] if h else None)
        if None in rs:continue
        dflt=[first.get(c) for c in W]
        if rs!=dflt and W not in words:words[W]=' '.join(rs)
os.makedirs(out,exist_ok=True)
json.dump({c:'|'.join(r) for c,r in chars.items()},open(out+'/chars.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
sur={}
for e in ce:
    if not any(x.lower().startswith('surname') for x in e['english']):continue
    P=[syl(p) for p in e['pinyin'].split()]
    for W in {e['simplified'],e['traditional']}:
        if len(W)>2 or len(W)!=len(P) or not all(isH(c) for c in W) or W in sur:continue
        rs=[(hv_of(t,p) or [None])[0] for t,p in zip(e['traditional'],P)]
        if None not in rs:sur[W]=' '.join(rs)
print('surnames',len(sur))
json.dump({'w':words,'s':sur},open(out+'/words.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('chars',len(chars),'simplified added',simp,'words',len(words))
