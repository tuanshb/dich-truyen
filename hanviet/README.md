# Bảng Hán-Việt

Dùng để tra âm Hán-Việt ngay trên máy (0 token): gợi ý tên nhân vật, địa danh, thuật ngữ từ truyện tiếng Trung.

| File | Nội dung |
| --- | --- |
| `chars.json` | 13.087 chữ (phồn thể và giản thể) → các âm Hán-Việt, ngăn bởi `|`, âm thường dùng nhất đứng đầu |
| `words.json` | `w`: 6.593 từ có âm khác với cách ghép từng chữ (chữ đa âm, ví dụ 长老 → trưởng lão); `s`: 944 họ (ví dụ 曾 → tằng, 单 → thiện) |
| `hanviet.js` | `HanViet.load()`, `convert()`, `name()`, `readings()` |

Cách dựng: với mỗi từ trong CC-CEDICT, lấy pinyin của từng chữ rồi tra âm Hán-Việt tương ứng với pinyin đó trong hanviet-pinyin-words. Thứ tự âm của một chữ theo số lần xuất hiện trong CC-CEDICT. Chữ giản thể dùng âm của chữ phồn thể tương ứng.

## Nguồn và giấy phép

- Âm Hán-Việt theo pinyin: [hanviet-pinyin-words](https://github.com/ph0ngp/hanviet-pinyin-wordlist) của Phong Phan, giấy phép MIT.
- Từ, pinyin, giản thể/phồn thể, họ: [CC-CEDICT](https://cc-cedict.org/) (qua gói `cedict-json`), giấy phép [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

Vì dùng dữ liệu CC-CEDICT, `words.json` và `chars.json` được phân phối theo CC BY-SA 4.0: được dùng, sửa và chia sẻ, kể cả thương mại, với điều kiện ghi nguồn như trên và chia sẻ bản sửa đổi dưới cùng giấy phép.

Dữ liệu tổng hợp tự động, có thể còn sai. Sửa trực tiếp trong JSON hoặc ghi đè bằng bảng thuật ngữ của từng truyện.
