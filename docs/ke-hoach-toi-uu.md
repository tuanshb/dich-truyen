# Kế hoạch tối ưu dịch và biên tập sách

Nhánh feature/translation-qa khởi đầu tại f6dec3d. Giữ GitHub Pages, đường dẫn, chức năng cũ, dữ liệu IndexedDB, chế độ offline và lựa chọn duyệt thủ công. Các mục dưới đây là kế hoạch, không phải danh sách tính năng đã phát hành. Thứ tự ưu tiên theo phụ thuộc kỹ thuật.

## 1. Đo hiện trạng và kiểm tra offline

- Đợt đầu giảm số mảng tạm khi tính tiến độ, tránh quét lặp phần mở đầu và chuẩn hóa bản dịch nhiều lần khi so số liệu. Giữ ngưỡng cảnh báo hiện có. Ghi rõ bản EPUB xuất thiếu chương trong tên file.
- Tiếp theo lập chỉ mục chương, cập nhật bộ đếm sau khi lưu thành công, tính lại khi chia đoạn, dịch lại, hoàn tác, nhập hoặc khôi phục sách. Ghi đoạn và tiến độ trong một giao dịch. Không tăng phiên bản DB khi chưa cần.
- Mở rộng đối chiếu đoạn, thoại, phủ định, tên, ngày, tiền, đơn vị, ký tự lạ, câu lặp, dấu câu. Cho phép ngoại lệ tên riêng, dụng ý tác giả và gộp đoạn. Số viết bằng chữ cần xác minh, không tự thay.
- Nghiệm thu bằng sách rỗng, chỉ mở đầu, dịch dở, nhiều chương, 10.000 đoạn và lỗi lưu. Đo thời gian, bộ nhớ và số lần ghi. So với bản gốc trên cùng môi trường.

## 2. Hồ sơ sách và quy ước

- Kiểm tra đầu vào EPUB, TXT, Markdown, thứ tự, đoạn mất/trùng, lỗi OCR nếu có. AI tùy chọn đề xuất thể loại, giọng kể, điểm nhìn, ngôn ngữ, quy tắc tên, tiền tệ, chú thích lần đầu. Dùng lại dịch thử để chốt mẫu.
- Lưu theo sách, xuất nhập JSON và Markdown có phiên bản, loại khóa API. Ưu tiên quy tắc người dùng đã khóa. Giữ tùy chọn chỉ dùng từ điển riêng.
- Lưu tên chuẩn, biến thể cho phép, dạng bị bác, trạng thái đề xuất/xung đột/khóa. Xưng hô hai chiều có mốc chương và ngoại lệ theo cảnh. Quét offline, gom lỗi theo quy tắc và ngữ cảnh.
- Kiểm thử chuyển model, vòng xuất nhập, sách cũ thiếu trường mới, quan hệ đổi giữa hai chương và dịch song song sai thứ tự.

## 3. Prompt và bộ nhớ

- Tách quy tắc nền, kỹ năng tiếng Việt, ngôn ngữ nguồn, thể loại, hội thoại và thuật ngữ liên quan. Chia theo cảnh, câu và giới hạn model. Không gửi toàn bộ tài liệu mẫu.
- Chọn ngữ cảnh theo ngân sách từ hồ sơ, nhân vật/thế giới, phần, chương và đoạn trước. Cố định phiên bản quy ước theo nhiệm vụ, tránh tiết lộ tình tiết tương lai. Tóm tắt thiếu thì dùng ngữ cảnh gần đã xác nhận.
- So sánh cùng model trên mẫu pháp lý, fantasy và đối thoại. Đo token, lỗi nghĩa, nhất quán tên và xưng hô trước khi đổi mặc định.

## 4. Đối chiếu và sửa tự động

Giữ nguyên cơ chế duyệt cũ cho dự án hiện hữu. Khi bật chế độ mới, mặc định chọn Tự động thông minh.

| Loại | Thận trọng | Tự động thông minh | Tự động tối đa |
| --- | --- | --- | --- |
| Kỹ thuật chắc chắn | Sửa theo quy tắc | Như bên trái | Như bên trái |
| Diễn đạt | Duyệt | Sửa sau kiểm tra bảo toàn | Như thông minh |
| Sai nghĩa, thiếu đoạn, xưng hô | Duyệt | Cần xác minh độc lập | Có thể phân xử thêm một lượt |
| Mơ hồ hoặc trái khóa | Duyệt | Gom chờ xử lý | Giữ nguyên và cảnh báo |

- Chuỗi xử lý gồm quét offline, đối chiếu nguồn, biên tập tiếng Việt, xác minh sau sửa. Chỉ nhận bản vá có vị trí và văn bản trước/sau. Từ chối bản vá chồng lấn, sai phiên bản, mất số liệu, tên, phủ định, đổi người nói hoặc vi phạm khóa chưa được giải quyết. Không quyết định chỉ bằng điểm tin cậy của AI.
- Lưu nhật ký và bản vá đảo ngược cùng giao dịch trước khi công nhận sửa. Giữ nguyên tác, bản AI đầu, mốc kỹ thuật, đối chiếu, văn học và bản người dùng. Hoàn tác theo lỗi, loại, chương hoặc sách mà không đè chỉnh sửa mới. Kiểm tra dung lượng trước khi chạy.
- Hàng đợi không chặn chương khác. Mặc định chỉ hiện việc tồn, cho mở toàn bộ lịch sử. Hiện gốc, trước/sau, lý do và vị trí. Duyệt nhóm, sửa tay, từ chối, ghi nhớ theo sách hoặc bộ khi người dùng chọn. Tách ngoại lệ khỏi nhóm.
- Kiểm thử AI trả JSON hỏng, hai lần bất đồng, mất mạng, chạy lại, sửa tay đồng thời, hết dung lượng. Mục tiêu xử lý tự động ít nhất 95%, duyệt tối đa 5%, mọi sửa đổi có nhật ký và hoàn tác. Đo cả lỗi sửa sai và bỏ sót trên mẫu người biên tập gán nhãn. Không hạ chuẩn để đạt tỷ lệ.

## 5. Chi phí và vận hành

- Bốn cấu hình độc lập với mức duyệt. Tiết kiệm dùng QA offline. Tiêu chuẩn mặc định thêm hồ sơ và AI xét đoạn nghi vấn. Chất lượng cao đối chiếu toàn văn và biên tập. Xuất bản thêm kiểm định đầy đủ, báo cáo và duyệt ngoại lệ quan trọng.
- Phân model theo độ khó. Giới hạn token, chi phí, đồng thời, số lần thử và thời gian chờ. Giữ xoay khóa, tạm tắt khóa, dừng và tiếp tục. Cache theo nguồn, bản dịch, ngữ cảnh, model và phiên bản quy tắc. Chỉ gửi đoạn cần thiết, không ghi khóa vào log.
- Mô phỏng 429, gián đoạn và vượt ngân sách. Không gọi lại đoạn còn hiệu lực, không tự vượt trần để phân xử.

## 6. Xuất bản

- Duy trì xuất nháp và xuất theo phạm vi. Chế độ hoàn chỉnh yêu cầu đủ chương trong phạm vi và báo các vấn đề chưa xử lý.
- Mở lại dữ liệu EPUB đã đóng để đối chiếu nội dung, thứ tự spine, mục lục, metadata, bìa, ảnh, CSS, font, liên kết và chú thích hai chiều. Tách lỗi bắt buộc khỏi cảnh báo. Kèm báo cáo và kiểm tra trực quan trên thiết bị đọc.
- Thử file thiếu chương, hỏng ảnh, chú thích mất đích, xuất một phần hợp lệ và sách hoàn chỉnh.

## 7. Tách module và phát hành

- Tách lần lượt lưu trữ, điều phối API, dịch, prompt, thuật ngữ, ngữ cảnh, QA, EPUB và giao diện. Giữ entry point, không yêu cầu build. Cập nhật SHELL, CACHE và phiên bản khi đổi giao diện.
- Mỗi đợt chạy kiểm thử tương thích nhập, dịch, quét, biên tập, đọc, thư viện, sao lưu/khôi phục, TXT, EPUB và offline trên máy tính và điện thoại. Thử nâng cấp từ cache cũ với bản sao DB. Chỉ hợp nhất sau khi rà diff, báo cáo kết quả và có phương án quay lại bản trước.
