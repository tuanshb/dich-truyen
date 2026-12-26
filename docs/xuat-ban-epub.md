# Xuất EPUB hoàn chỉnh · v40

## Cách dùng

1. Trong tab Dịch truyện hoặc Biên tập, chọn toàn bộ hoặc một khoảng chương như khi xuất TXT. Các nút xuất nhanh vẫn hoạt động độc lập và cho phép xuất nháp.
2. Chọn **Kiểm tra EPUB hoàn chỉnh**. Ứng dụng dùng văn bản đang mở, áp dụng các quy tắc thay thế và trình bày của truyện hoặc chọn bản sửa đã được chấp nhận ở tab Biên tập.
3. Xem lỗi và cảnh báo. **Tải báo cáo kiểm tra** lưu tệp TXT ngay cả khi không xuất được sách. Báo cáo có thể chứa trích đoạn từ QA, hãy xem trước khi chia sẻ.
4. Khi hết lỗi chặn, **Tải EPUB hoàn chỉnh** lưu đúng tệp đã kiểm tra. Đổi phạm vi hoặc sửa nội dung trong phiên hiện tại sẽ yêu cầu kiểm tra lại. Nếu chỉnh ở tab khác, mở lại dự án trước khi xuất.

Chế độ hoàn chỉnh chỉ áp dụng cho phạm vi trong dự án. Quy tắc bỏ phần “Mở đầu” khi có chương khác vẫn như bản trước. Nếu ban đầu chỉ nạp một phần của bản gốc, báo cáo nhắc lại phạm vi đó. Khi phát hiện số đoạn, số chương hoặc chỉ số lưu trữ không khớp, ứng dụng dừng vì vị trí chương có thể đã dịch chuyển.

## Những gì được kiểm tra

- Chặn xuất khi thiếu bản dịch, đoạn trống, chương mất nội dung sau xử lý, thiếu tiêu đề hoặc không tạo và kiểm tra được tệp. Các lỗi trước khi đóng gói được tổng hợp theo chương. Khi tệp đã đóng có lỗi cấu trúc, báo cáo dừng ở lỗi đầu tiên.
- Cảnh báo về QA, đề xuất AI còn chờ, kết quả đã cũ, chương cần xem lại, tác giả, ngôn ngữ và bìa không tạo được. Gói Xuất bản cũng báo khi còn đoạn chưa kiểm định AI. Thao tác này không gửi yêu cầu AI, không thay đổi bản dịch hay trạng thái duyệt. Tạo bìa có thể tải ảnh mẫu của ứng dụng.
- Đọc lại dữ liệu ZIP đã tạo, kiểm tra các bản ghi và CRC, mimetype, container, OPF, metadata, danh mục tài nguyên, thứ tự spine, mục lục NAV và NCX, tiêu đề và từng đoạn văn. Kiểm tra đường dẫn, điểm neo, liên kết CSS, ảnh JPEG và font nhúng nếu có. Khi thiết bị thiếu bộ giải mã, báo cáo ghi giới hạn tương ứng.
- Để tạo chú thích, viết ký hiệu như `[^1]` trong câu và đặt `[^1]: Nội dung ghi chú` trên một dòng riêng trong cùng chương. Mỗi lần trỏ có một đường quay lại. Khóa gồm 1–64 chữ cái ASCII, chữ số, dấu gạch ngang hoặc gạch dưới. Không hỗ trợ chú thích lồng nhau hay xuyên chương. Giữ nguyên số trong ngoặc, ký hiệu khác và văn bản có dấu XML. Nút xuất nhanh vẫn xuất ký hiệu dạng chữ.

## Giới hạn và kiểm thử

Ứng dụng nhập văn bản theo thứ tự spine. Tệp xuất dựng lại từ nội dung dự án, không phục hồi ảnh minh họa, CSS, font hay liên kết đã mất khi nhập. Bìa được tạo lại. CSS mặc định dùng font hệ thống. Công cụ chỉ kiểm tra dạng ZIP không nén do ứng dụng tạo, chưa thay thế EPUBCheck hoặc việc đọc thử. Việc kiểm tra cần bộ nhớ cho bản xuất và dữ liệu đọc lại. Với sách rất lớn có thể xuất theo từng khoảng.

Chạy `node --test` ở thư mục gốc. Kiểm thử xuất bản cần Node có Blob và Web Crypto, cùng Python 3 với thư viện XML chuẩn để mô phỏng DOMParser. Ứng dụng chạy trực tiếp trong trình duyệt như trước.

Khi thử trên thiết bị đọc, kiểm tra bìa, dấu tiếng Việt và trang tên, mở chương đầu và cuối qua mục lục, tăng cỡ chữ rồi đi tới chú thích và quay về đúng lần trỏ. Thử lại với bản xuất một phần và sách chưa dịch xong. Kiểm tra cả khi mở ngoại tuyến sau khi cache v40 đã cài thành công.

Bản này không thay đổi lược đồ IndexedDB. Khi cần quay lại v39, hoàn nguyên trọn bộ thay đổi gồm cả service worker, sau đó tải lại ứng dụng để cập nhật cache.
