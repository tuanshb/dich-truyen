# dich-truyen

Ứng dụng web tĩnh (GitHub Pages) để dịch truyện bằng AI, đọc sách và biên tập bản dịch. Mọi dữ liệu (sách, bản dịch, khoá API) nằm trong trình duyệt của bạn; không có máy chủ riêng.

## Các trang

| Trang | Việc |
| --- | --- |
| `dich-truyen.html` | Trang chính: tab Dịch truyện, Cào truyện, Biên tập. Đây là đường dẫn mà các file khác liên kết tới, không đổi tên. |
| `bien-tap.html` | Trình biên tập (nhúng trong tab Biên tập, hoặc mở ở tab riêng). |
| `reader.html`, `library.html`, `cao-truyen.html` | Đọc sách, thư viện, cào truyện. |
| `hanviet/`, `thuatngu/` | Bảng Hán-Việt và thuật ngữ, kèm script dựng lại. |

**Markdown**: tab Cào truyện tải được file `.md` với `# Tên truyện`, `## Quyển/Phần` (nếu có) và `### Chương` (hoặc `## Chương` khi không chia phần). Tab Dịch truyện nhận file `.md` khi tạo truyện: cấp tiêu đề có nhiều mục nhất là chương, các cấp nông hơn là phần; tên phần được ghép vào tiêu đề chương đầu của phần ("Quyển 1 · Chương 1").

**Bảng thuật ngữ riêng**: khi tạo truyện có thể dán bảng thuật ngữ và tick "Chỉ dùng bảng thuật ngữ riêng". Truyện đó không tự lấy thuật ngữ từ kho chung / từ điển đã lưu, không bị dọn mục "gợi ý nhầm", và không đóng góp vào kho chung. Bật/tắt lại được ở mục Bảng thuật ngữ của truyện.

**Tạm tắt khoá**: trong danh sách khoá API, nút Tắt / Bật cho từng khoá. Khoá tắt được giữ nguyên tên và thống kê nhưng không dùng khi dịch hay khi soát lỗi bằng AI (lưu ở `cfg.off`, có trong bản sao lưu).

## Trình biên tập

Hai panel (trên-dưới khi màn hình đứng, song song khi xoay ngang), cột số dòng bên phải với dòng hiện tại màu cam, file 30 MB vẫn mượt. Tự lưu nháp 5 giây một lần, giữ 5 bản sao lưu, mở lại đúng phiên làm việc. Mở / lưu file thật trên Chrome và Edge máy tính; trình duyệt khác thì tải về.

### Phím tắt

| Phím | Việc |
| --- | --- |
| Ctrl+O / Ctrl+S | Mở / lưu file |
| Ctrl+G | Đi đến dòng |
| Ctrl+F / Ctrl+H | Tìm / tìm và thay (regex, phân biệt hoa thường, nguyên từ, trong vùng chọn) |
| F3 / Shift+F3 | Kết quả tìm kế / trước |
| Ctrl+Enter (trong ô thay) | Thay tất cả (một bước hoàn tác) |
| Ctrl+D | Chọn thêm chỗ giống chữ đang chọn |
| Ctrl+F2 | Đặt / gỡ bookmark ở dòng hiện tại |
| F2 / Shift+F2 | Bookmark kế / trước |
| F7 / Shift+F7 | Chỗ khác nhau kế / trước (khi bật So sánh hai panel) |
| F8 / Shift+F8 | Lỗi Auto fix kế / trước |
| Ctrl + / Ctrl − / Ctrl 0 | Cỡ chữ |
| Esc | Đóng thanh tìm, thoát toàn màn hình |

Menu ⋯ có thêm: wrap, khoá chỉ đọc, giao diện sáng / tối, mục lục chương (sửa được mẫu nhận diện), đồng bộ cuộn, so sánh hai panel, tìm trong thư mục, tài liệu gần đây, bản sao lưu, mở dự án từ Biên tập AI cũ.

### Auto fix

Soát offline, không gửi dữ liệu đi đâu. Nhóm **Chắc chắn** (áp dụng hàng loạt được, một bước hoàn tác): A1 khoảng trắng thừa, A2 khoảng trắng quanh dấu câu, A3 dấu ba chấm và dấu câu lặp, A4 ngoặc và ngoặc kép, A5 gạch thoại, A6 chuẩn hoá Unicode NFC, A7 kiểu đặt dấu thanh (hòa / hoà), A8 viết hoa đầu câu, A9 hư từ lặp. Nhóm **Nên xem**: B1 âm tiết không hợp lệ (bảng âm tiết sinh bằng luật ngữ âm, gợi ý xếp theo tần suất), B2 chữ dính, B3 từ lặp gần nhau trong cùng câu (bỏ qua từ láy có trong từ điển, kiểu "đi đi lại lại", thán từ), B4 âm tiết rất hiếm nằm cạnh một âm tiết phổ biến. Gợi ý sửa B1, B2 được chọn theo cụm từ với chữ đứng trước và đứng sau ("că ghét" → "căm ghét", "lànhiệm vụ" → "là nhiệm vụ", "suyuyển" → "suy suyển"); khi có cách sửa tạo thành từ có nghĩa thì chỉ đề xuất những cách đó. Nút ⛶ mở panel Auto fix toàn màn hình (bấm "Thoát toàn màn hình" hoặc Esc để về chế độ thường). Mỗi lỗi chính tả có ô nhập từ thay thế: bấm "Thay + từ điển" (hoặc Enter) để thay và thêm từ đó vào từ điển riêng. Tên riêng, địa danh và từ nước ngoài không bị bắt lỗi chính tả: chữ viết hoa giữa câu, chữ từng được viết hoa giữa câu ở chỗ khác trong tài liệu (nên tên đứng đầu câu cũng được bỏ qua), phiên âm có gạch nối (Mát-xcơ-va), chữ có trong bảng thuật ngữ của truyện khi mở từ tab Dịch truyện, và từ tiếng Anh thông dụng trùng dạng lỗi Telex (bus, max). Nhóm **Nghi ngờ** (chỉ đánh dấu): C1 nhầm s/x, ch/tr, d/gi/r, l/n, hỏi/ngã, -c/-t, -n/-ng khi bản sửa tạo thành từ có trong từ điển (ví dụ "sử lý" → "xử lý"). Mỗi quy tắc bật / tắt riêng cho văn xuôi và lời thoại; từ điển riêng để tên nhân vật, từ ngoại lai không bị báo.

Tick ô **AI** để soát thêm bằng AI, dùng chung khoá và mô hình với tab Dịch truyện. AI chỉ gợi ý, không tự sửa; có ước lượng token trước khi chạy, nhật ký, theo dõi khoá, và chạy tiếp được sau khi đóng trang hay mất mạng. Tick thêm **Chỉ AI** để bỏ qua bộ soát offline. Trong ⚙ chọn cỡ đoạn gửi AI (3.000 / 6.000 / 10.000 ký tự, mặc định 6.000; đoạn càng lớn càng ít lượt gọi) và phạm vi AI soát (toàn bộ, hoặc chỉ các đoạn bộ soát offline có nghi vấn).

## Phát hành

Mỗi lần đổi giao diện: tăng `APP_VER` / `APP_DATE` trong `dich-truyen.html` và `CACHE` trong `sw.js`, thêm file mới vào `SHELL` của `sw.js`. Thư viện CodeMirror được đóng gói sẵn ở `bien-tap/vendor/codemirror.js` (cách dựng lại ghi ở đầu `bien-tap/vendor/build.mjs`); repo không có bước build.

## Bảo mật

Không đưa file sao lưu (`dich-truyen-sao-luu-*.json`) lên Git hay chia sẻ: file chứa khoá API dạng văn bản thường. Nếu lỡ chia sẻ, hãy thu hồi và tạo khoá mới.

## Nguồn dữ liệu bên thứ ba

Xem [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
