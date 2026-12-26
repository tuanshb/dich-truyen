# v41 · Tách mã và kiểm tra trước phát hành

Bản vá dựa trên v40, commit `8b4ea1789852a36e9ced46bf0e52a8a8a7840d9e`. Đường dẫn mở ứng dụng vẫn là `dich-truyen.html`. Phát hành cùng lúc HTML, thư mục `translation/`, các tệp gốc và `sw.js`. Không cần bundler hoặc lệnh build. Chép riêng tệp HTML sẽ thiếu mã thực thi.

## Sơ đồ mã

Các tệp trong `translation/` là script cổ điển có `defer`. Trình duyệt tải song song và thực thi theo thứ tự ghi trong trang. Chúng vẫn chia sẻ biến toàn cục để giữ tương thích với API cũ, các bảng điều khiển và khung biên tập. Chưa cô lập phạm vi biến như ES module. Giữ thứ tự khai báo khi di chuyển hàm, đặc biệt với lệnh chạy ngay khi tải tệp.

| Nhóm | Tệp trong translation/ |
| --- | --- |
| Giao dịch IndexedDB, cấu hình và tiến độ | storage.js, state.js, progress.js |
| Xử lý đầu vào và chia đoạn | text.js, segments.js |
| Thuật ngữ, Hán Việt và quét trước | terminology.js, dictionary.js, glossary-scan.js |
| Nhà cung cấp API, lời nhắc, ngữ cảnh và dịch | api.js, prompt.js, translate.js |
| Hàng đợi, điều khiển và đối chiếu | queue.js, run.js, qa.js |
| Phạm vi xuất, TXT, EPUB, sao lưu | export.js, epub.js, backup.js |
| Giao diện dịch, cấu hình, tạo truyện | workspace.js, settings.js, new-book.js |
| Biên tập | editor-input.js, editor-tools.js, editor-review.js, editor-ui.js |
| Điều hướng và thao tác với ô nhập | tabs.js, field-controls.js |

Các thành phần đã tách trước đây như `translation-memory.js`, `api-ops.js`, `review-engine.js` và `epub-check.js` giữ nguyên đường dẫn. HTML vẫn quản lý khởi động, phiên bản và đăng ký service worker. Trang đợi các script mới, mở DB phiên bản 3, đọc các danh sách rồi mới cho thao tác và lên lịch kiểm tra model. Khi một script mới không tải được hoặc không mở được DB, trang hiển thị nút tải lại.

## Nâng cấp và ngoại tuyến

- Service worker cài trang Dịch và các script đi cùng bằng một lần `Cache.addAll`. Tải thiếu một tệp bắt buộc làm hỏng lần cài mới. Cache cũ chỉ được dọn khi worker mới kích hoạt. Ảnh bìa, font và cache khác vẫn được giữ.
- Khi worker v41 đã kiểm soát trang, các URL chính xác thuộc nhóm này ưu tiên cache cùng phiên bản. Tài nguyên tùy chọn vẫn được lưu riêng. Đổi phiên bản ở cả HTML và worker trong mỗi lần phát hành. Trang đang mở có thể cần tải lại sau khi đổi worker.
- Trước khi thử mất mạng lần đầu, chờ cài xong và tải lại trang. Worker v40 đang hoạt động vẫn áp dụng quy tắc cũ trong lần chuyển tiếp. Không xóa dữ liệu trang khi xử lý lỗi cache.

## Kiểm tra tự động

Từ thư mục gốc chạy `node --test`, `node --check sw.js`, `node tests/phase1.bench.mjs dich-truyen.html 10000 0` và lặp lại với đối số cuối là `5000`. Kiểm tra lời nhắc bằng `node tests/prompt.bench.mjs` và đối chiếu bằng `node tests/review.bench.mjs`. Dùng Node 24 và Python 3 cho phần phân tích XML. Các lệnh này chạy cục bộ.

- 136 kiểm thử đạt. Bảy ca mới chạy mã từ trang, kiểm tra danh sách tệp, lỗi khởi động, luồng nhập–dịch–QA–biên tập, xuất, sao lưu, khôi phục, cài đặt lỗi và nâng cache ngoại tuyến.
- Dùng dữ liệu mẫu, mô phỏng DOM, IndexedDB, Cache Storage và phản hồi AI. Với trình biên tập trong iframe, chỉ kiểm tra dữ liệu chuyển vào. Các bài kiểm tra hàm cũ đọc tệp theo thứ tự HTML qua `tests/app-source.mjs`. Kiểm thử tích hợp chạy từng script riêng để phát hiện phụ thuộc thứ tự.
- Với 10.000 đoạn, v40 và v41 cùng ghi 20.001 lần trong 10.001 giao dịch khi dịch từ đầu. Khi đã dịch 5.000 đoạn, cả hai cùng ghi 10.001 lần trong 5.001 giao dịch. Đoạn mã đo dịch và QA trùng nhau theo byte. Thời gian dao động theo tải máy, chưa có cơ sở kết luận tăng tốc. Kết quả kiểm tra prompt và đối chiếu bằng dữ liệu mẫu khớp v40.

## Còn phải thử trước khi phát hành

Dùng hồ sơ thử riêng trên trình duyệt máy tính và điện thoại, với bản sao dữ liệu đã bỏ khóa API.

1. Mở v40, nhập bản sao, ghi nhận danh sách truyện, tiến độ, các chương đã sửa và dự án biên tập. Nâng lên v41 trên cùng origin và đường dẫn, kiểm tra lại từng mục và thông báo cập nhật.
2. Thử ngắt mạng giữa lúc cài, tải lại khi có mạng rồi thử đóng và mở lại ngoại tuyến sau khi cài thành công. Kiểm tra cả cache Hán Việt, bìa và font cần dùng.
3. Thử nhập TXT, Markdown, EPUB, chuyển truyện từ tab Cào truyện, dịch tiếp, dừng, quét, đọc, chuyển qua hai trình biên tập, xuất TXT và EPUB theo khoảng. Xem giao diện khi xoay điện thoại, tăng cỡ chữ, dùng bàn phím và thao tác trên ô nhập.
4. Sao lưu, sửa bản thử, khôi phục rồi mở lại. Kiểm tra sách, số đoạn, thuật ngữ, lịch sử và ngoại lệ. Xác nhận khóa API không có trong bản sao lưu mặc định.

## Quay lại

Trước khi commit có thể dùng `git apply --reverse --check` rồi `git apply --reverse` với bản vá trên cây mã vừa áp. Sau khi commit, hoàn nguyên cả commit v41 trên nhánh thử bằng `git revert`. Phát hành đồng bộ cả HTML và worker cũ, chờ kích hoạt rồi tải lại. Không hạ phiên bản DB, không xóa IndexedDB. Kiểm tra lại tiến độ và mở thử bản đã sao lưu trước khi cân nhắc hợp nhất.
