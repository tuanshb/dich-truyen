# Hồ sơ sách và quy ước dịch · v36

Mỗi truyện có hồ sơ riêng. Sách cũ tiếp tục dùng bảng thuật ngữ, nhân vật, văn phong và cấu hình có sẵn cho tới khi bạn lưu hồ sơ. Cấu trúc các kho IndexedDB và phiên bản cơ sở dữ liệu 3 không đổi.

## Nhập và kiểm tra nguyên tác

1. Trong **Thêm truyện mới**, chọn **Mở TXT / MD / EPUB** hoặc dán văn bản. Kiểm tra chương đầu, chương cuối, số chương, cảnh báo trống, trùng, thiếu số, đảo thứ tự và lỗi ký tự.
2. Kiểm tra lại các phần mở đầu, trang ảnh và mục lục. Chọn phạm vi, sau đó bấm **Tạo truyện**.
3. Trong **Kiểm tra cấu trúc chương**, chọn **Đối chiếu với file gốc** để kiểm tra văn bản đã lưu. Khi nội dung khác, ứng dụng chỉ ra đoạn khác đầu tiên trong các chương được liệt kê. Kiểm tra không phụ thuộc cách chia khối dịch.

EPUB được đọc tại máy theo thứ tự spine. Mỗi tài liệu XHTML tuyến tính có thể trở thành một chương, dù sách chia một chương thành nhiều tệp. Ứng dụng bỏ mục điều hướng, phần phi tuyến, mã lệnh, hình và kiểu trình bày. Kiểm tra cảnh báo trước khi dịch. Không hỗ trợ DRM, ZIP64 hoặc nội dung cần giải nén vượt 64 MiB. Trình duyệt cần hỗ trợ DecompressionStream với deflate-raw để đọc mục nén. Bộ dò OCR chỉ đánh dấu dấu hiệu bất thường, không nhận dạng chữ từ ảnh. Khi chưa có tệp đối chiếu, không thể xác nhận đoạn đã mất ngay trong bản nguồn.

## Chốt hồ sơ

- Mở **Hồ sơ sách và quy ước dịch** dưới tiêu đề sách. Nhập thể loại, giọng kể, điểm nhìn, ngôn ngữ, tên, tiền và chú thích. **Khóa** giữ một trường khi nhập quy ước khác hoặc nhận đề xuất. Mở khóa để sửa.
- **AI đề xuất hồ sơ** là tùy chọn. Sau khi bạn xác nhận, ứng dụng gửi tối đa 5.000 ký tự từ bốn đoạn đầu cho nhà cung cấp đã cấu hình. Có thể phát sinh phí. Kết quả nằm trong bản nháp. Chọn **Nạp lại bản đã lưu** để bỏ bản nháp.
- Từ màn hình đọc, chọn **Dịch thử so sánh** rồi **Chọn làm mẫu văn** dưới kết quả phù hợp. Thao tác chọn mẫu không gọi lại AI và không thay bản dịch. Có thể sửa mẫu tối đa 4.000 ký tự. Chỉ 700 ký tự đầu được gửi làm ví dụ khi dịch.
- Chọn **Lưu hồ sơ** trước khi chuyển thiết bị hoặc đóng trang. Nếu lưu lỗi, bản nháp vẫn có thể sửa trong phiên hiện tại. **Đối chiếu lại** cập nhật báo cáo QA cũ.

## Tên và xưng hô

Ví dụ tên gốc Anne, tên chuẩn An, biến thể được phép Anna và dạng bị bác Ân. Nhập mỗi biến thể một dòng. Các dòng **Đề xuất** và **Xung đột** để người dùng rà soát. Chọn **Đã khóa** để dùng trong yêu cầu dịch và kiểm tra. Tên khóa được ưu tiên khi mục tương ứng trong bảng cũ có nội dung khác. Tùy chọn **Chỉ dùng bảng thuật ngữ riêng** được giữ theo sách và không bị thay đổi khi nhập hồ sơ.

Dùng số thứ tự ở màn hình đọc. Ví dụ Anne gọi Sam là “anh”, Sam gọi Anne là “em” ở chương 1–4. Từ chương 5, thêm dòng mới với “ông” và “bà”, để trống mốc cuối. Thêm ngoại lệ trong cùng khoảng bằng một cụm từ gốc chỉ xuất hiện ở cảnh cần thay đổi. Dòng áp dụng khi đoạn gốc có cả hai tên và đúng mốc. Nếu nhiều dấu hiệu cảnh cùng khớp, ứng dụng báo để kiểm tra và không tự chọn một dòng.

**Quét ngoại tuyến** kiểm tra các đoạn dịch theo bản nháp hiện tại. Kết quả gom theo quy tắc và chương, kèm tối đa ba ví dụ mỗi nhóm. Mở chương để xem ngữ cảnh. Kiểm tra xưng hô chỉ gợi ý khi không thấy cả hai cách gọi trong một đoạn có dấu thoại. Không xác định chắc chắn người nói, không tự sửa văn bản. Các quy ước trong yêu cầu dịch không bảo đảm model luôn tuân thủ.

## Chuyển hồ sơ sang sách khác

**Xuất JSON** hoặc **Xuất Markdown** lưu bản đang hiển thị. Hai dạng đều dùng lược đồ phiên bản 1. Khi sửa Markdown để nhập lại, chỉnh khối JSON ở cuối. Chọn **Nhập JSON / Markdown**, xem thông báo các mục giữ nguyên, kiểm tra bản nháp và lưu. Các mốc chồng lấn cần điều chỉnh trước khi ghép. Tệp hồ sơ chỉ gồm các trường quy ước, tên, cặp và trạng thái khóa. Cấu hình AI và khóa API không thuộc tệp hồ sơ. Kiểm tra nội dung tự nhập trước khi chia sẻ, nhất là đoạn mẫu. Tùy chọn sao lưu khóa của chức năng sao lưu toàn ứng dụng vẫn độc lập.

## Kiểm thử

Chạy từ thư mục gốc bằng Node.js 24.

```sh
node --test tests/qa.test.mjs tests/profile.test.mjs
node --check book-input.js
node --check book-profile.js
node --check book-profile-ui.js
node --check sw.js
```

Đã chạy 52 kiểm thử trên Node.js, bao gồm 35 kiểm thử từ giai đoạn 1. Các thử nghiệm dùng mô phỏng cho giao diện, phản hồi model, IndexedDB và bộ nhớ đệm. Đã thử đọc lại ba EPUB mẫu với bộ phân tích XML thay thế trong môi trường cục bộ. Chưa chạy trên trình duyệt thật hoặc API có phí. Khi nghiệm thu trên điện thoại và máy tính, dùng bản sao sách, thử nâng cấp từ v35, nạp lại khi mất mạng, kiểm tra lưu hồ sơ và đổi model. Các tệp JS mới được liệt kê trong bộ nhớ đệm v36.
