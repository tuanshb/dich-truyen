# Thư viện và dữ liệu bên thứ ba

| Thành phần | Dùng ở | Phiên bản | Giấy phép |
| --- | --- | --- | --- |
| CodeMirror 6 (`@codemirror/state`, `view`, `commands`, `search`) và phụ thuộc (`@lezer/common`, `@marijn/find-cluster-break`, `crelt`, `style-mod`, `w3c-keyname`) | `bien-tap/vendor/codemirror.js` | state 6.7.6, view 6.44.3, commands 6.11.2, search 6.7.3 | MIT, © Marijn Haverbeke và cộng sự |
| hanviet-pinyin-words | `hanviet/` | xem `hanviet/README.md` | MIT |
| CC-CEDICT (qua cedict-json), CVDICT | `hanviet/` | xem `hanviet/README.md` | CC BY-SA 4.0 |
| Unicode CLDR `cldr-localenames-full` | `thuatngu/en-vi.json` | 49.0.0 | Unicode-3.0 |
| i18n-iso-countries | `thuatngu/en-vi.json` | 7.14.0 | MIT |

Auto fix giai đoạn 6 không dùng dữ liệu ngoài: bảng âm tiết tiếng Việt được sinh bằng luật ngữ âm ngay trong `bien-tap/autofix/syllable.js`. Nguồn từ điển cho giai đoạn 7 sẽ được bổ sung vào bảng này kèm giấy phép sau khi được duyệt.
