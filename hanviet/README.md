# Bảng Hán-Việt

Dùng để tra âm Hán-Việt ngay trên máy (0 token): gợi ý tên nhân vật, địa danh, thuật ngữ từ truyện tiếng Trung.

| File | Nội dung |
| --- | --- |
| `chars.json` | 17.483 chữ (phồn thể và giản thể) → các âm Hán-Việt, ngăn bởi `|`, âm thường dùng nhất đứng đầu |
| `words.json` | `w`: 6.593 từ có âm khác với cách ghép từng chữ (chữ đa âm, ví dụ 长老 → trưởng lão); `s`: 944 họ (ví dụ 曾 → tằng, 单 → thiện) |
| `terms.json` | `n`: 4.640 tên riêng Hán-Việt có sẵn bản dịch (曹操 → Tào Tháo, 长安 → Trường An, 峨眉山 → Núi Nga Mi); `y`: 7.618 thành ngữ bốn chữ (一石二鸟 → một mũi tên trúng hai đích). Chỉ tải khi dịch truyện tiếng Trung |
| `names.json` | 184.177 tên từ bộ Names.txt của cộng đồng convert (林动 → Lâm Động, 唐三 → Đường Tam). Giá trị rỗng = dùng phiên âm Hán-Việt. Chỉ dùng để gợi ý và sửa chữ Hán sót, không tự đưa vào bảng thuật ngữ |
| `flagged.json` | Các cặp từng được gợi ý nhầm (từ thường như 老板 → Robam, 现代 → Hyundai, 成功 → Trấn Thành Công; tên thương hiệu; đơn vị hành chính). Ứng dụng tự gỡ chúng khỏi bảng thuật ngữ và kho chung |
| `learned.json` | Kho thuật ngữ chung do ứng dụng tự ghi: chữ Hán → bản dịch → các truyện đã dùng. Đồng bộ từ trình duyệt bằng token GitHub |
| `hanviet.js` | `HanViet.load()`, `convert()`, `name()`, `readings()`, `loadTerms()`, `term()`, `idiom()` |
| `build_hv.py`, `build_terms.py`, `build_sources.py`, `build_filter.py` | Dựng `chars.json`/`words.json`, `terms.json`, soát âm và dựng `names.json`, rồi lọc từ thường / thương hiệu và ghi `flagged.json` |

Cách dựng: với mỗi từ trong CC-CEDICT, lấy pinyin của từng chữ rồi tra âm Hán-Việt tương ứng với pinyin đó trong hanviet-pinyin-words. Thứ tự âm của một chữ theo số lần xuất hiện trong CC-CEDICT. Chữ giản thể dùng âm của chữ phồn thể tương ứng.

## Nguồn và giấy phép

- Âm Hán-Việt theo pinyin: [hanviet-pinyin-words](https://github.com/ph0ngp/hanviet-pinyin-wordlist) của Phong Phan, giấy phép MIT.
- Tên riêng và thành ngữ (`terms.json`): [CVDICT](https://github.com/ph0ngp/CVDICT) của Phong Phan (CC-CEDICT dịch sang tiếng Việt), giấy phép [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Lấy nghĩa đầu tiên; với tên riêng chỉ giữ phần tên viết hoa, bỏ mục chỉ là pinyin.
- Bộ tên `names.json` và âm PhienAm dùng để soát: Names.txt, ChinesePhienAmWords.txt của cộng đồng convert truyện, lấy qua [duongden/script-vietphrase-translator](https://github.com/duongden/script-vietphrase-translator) (GPL-3.0).
- Soát âm: Từ điển Thiều Chửu (qua [catusf/tudien](https://github.com/catusf/tudien)) và bảng Hán-Việt của Thanh Sơn Lê (qua [garfieldnate/uniunihan-db](https://github.com/garfieldnate/uniunihan-db), GPL-3.0). Âm đứng đầu chỉ bị thay khi nó không có trong cả hai bảng này (thường là âm Nôm như 跌 trượt → điệt, 卷 cuốn → quyển); 4.396 chữ hiếm được bổ sung.
- Từ, pinyin, giản thể/phồn thể, họ: [CC-CEDICT](https://cc-cedict.org/) (qua gói `cedict-json`), giấy phép [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

Vì dùng dữ liệu CC-CEDICT và CVDICT, `words.json`, `chars.json` và `terms.json` được phân phối theo CC BY-SA 4.0: được dùng, sửa và chia sẻ, kể cả thương mại, với điều kiện ghi nguồn như trên và chia sẻ bản sửa đổi dưới cùng giấy phép.

Dữ liệu tổng hợp tự động, có thể còn sai. Sửa trực tiếp trong JSON hoặc ghi đè bằng bảng thuật ngữ của từng truyện.
