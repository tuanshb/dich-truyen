"""Dựng thuatngu/en-vi.json: tên quốc gia, vùng lãnh thổ, châu lục Anh → Việt.
Nguồn: CLDR (cldr-localenames-full, giấy phép Unicode-3.0) và i18n-iso-countries (MIT), cộng một ít tên địa lý bổ sung tay.
Dùng: python3 build_en.py THU_MUC_CLDR THU_MUC_I18N  (thư mục 'package' đã giải nén của hai gói npm)"""
import json, sys, os
C, I = sys.argv[1], sys.argv[2]
H = os.path.dirname(os.path.abspath(__file__))
E = json.load(open(f'{C}/main/en/territories.json'))['main']['en']['localeDisplayNames']['territories']
V = json.load(open(f'{C}/main/vi/territories.json'))['main']['vi']['localeDisplayNames']['territories']
N = {}
def add(en, vi):
    en, vi = en.strip(), vi.strip()
    if en and vi and en != vi and en[0].isupper() and en not in N: N[en] = vi
for k, v in E.items():
    if k in V and '-alt-' not in k: add(v, V[k])
for k, v in E.items():  # tên phụ của CLDR (UK, US, Czechia…)
    b = k.split('-alt-')[0]
    if '-alt-' in k and b in V: add(v, V[b])
ie = json.load(open(f'{I}/langs/en.json'))['countries']; iv = json.load(open(f'{I}/langs/vi.json'))['countries']
for code, en in ie.items():
    vi = iv.get(code); vi = vi[0] if isinstance(vi, list) else vi
    if not vi: continue
    for x in (en if isinstance(en, list) else [en]): add(x, V.get(code, vi))
# Bổ sung tay: tên địa lý quen dùng tiếng Việt mà CLDR không có
for en, vi in {'England': 'Anh', 'Britain': 'Anh', 'Wales': 'xứ Wales', 'Holland': 'Hà Lan', 'Persia': 'Ba Tư', 'Prussia': 'Phổ',
               'Siam': 'Xiêm', 'Burma': 'Miến Điện', 'Mediterranean': 'Địa Trung Hải', 'Mediterranean Sea': 'Địa Trung Hải',
               'Pacific Ocean': 'Thái Bình Dương', 'Atlantic Ocean': 'Đại Tây Dương', 'Indian Ocean': 'Ấn Độ Dương', 'Arctic Ocean': 'Bắc Băng Dương',
               'Arctic': 'Bắc Cực', 'Antarctic': 'Nam Cực', 'Himalayas': 'dãy Himalaya', 'Alps': 'dãy Alps', 'Red Sea': 'Biển Đỏ',
               'Black Sea': 'Biển Đen', 'Dead Sea': 'Biển Chết', 'Middle East': 'Trung Đông', 'Far East': 'Viễn Đông', 'Soviet Union': 'Liên Xô',
               'Ottoman Empire': 'Đế quốc Ottoman', 'Roman Empire': 'Đế quốc La Mã', 'Byzantine Empire': 'Đế quốc Byzantine', 'Rome': 'Rome'}.items():
    add(en, vi)
json.dump({'src': 'CLDR (Unicode-3.0) + i18n-iso-countries (MIT)', 'n': N}, open(os.path.join(H, 'en-vi.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(len(N))
