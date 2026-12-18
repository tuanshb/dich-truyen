# Thuật ngữ cho truyện không phải tiếng Trung

- `en-vi.json`: bảng mồi tên địa lý Anh → Việt (229 mục: quốc gia, vùng, đại dương, tên cũ như Persia → Ba Tư, Siam → Xiêm). Ứng dụng chỉ dùng bảng này để **đề xuất** (vào "Thuật ngữ đề xuất" khi tên xuất hiện ≥2 lần), không tự thêm vào bảng thuật ngữ.
- Nguồn: Unicode CLDR `cldr-localenames-full` 49.0.0 (giấy phép Unicode-3.0), `i18n-iso-countries` 7.14.0 (MIT), cộng danh sách tay trong `build_en.py`.
- Dựng lại: `python3 thuatngu/build_en.py <cldr-localenames-full>/package <i18n-iso-countries>/package`

Tên riêng trong truyện tiếng Anh, Nhật, Hàn… được học dần vào kho thuật ngữ chung (`hanviet/learned.json`) với khoá có tiền tố ngôn ngữ (`en:Hogwarts`, `ja:…`). Quy tắc giống tiếng Trung: tên đã dùng ở ≥2 truyện khác thì tự thêm vào bảng thuật ngữ, 1 truyện thì đưa vào đề xuất để duyệt.
