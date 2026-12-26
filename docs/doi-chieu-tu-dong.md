# Giai đoạn 4 · Đối chiếu và tự sửa v38

## Bắt đầu

Chọn truyện đã dịch một phần hoặc toàn bộ trong tab **Dịch truyện**. Mở **Đối chiếu và tự sửa** ngay sau báo cáo đối chiếu. Chọn mức tự động, phạm vi rồi bấm **Chạy / tiếp tục**. Dự án cũ không tự chạy. Muốn tự động đối chiếu sau khi hoàn thành bản dịch, đánh dấu tùy chọn tương ứng và bấm **Lưu tùy chọn** cho từng sách.

Bản sửa tác động lên các đoạn dịch của sách đang mở, kể cả khi xuất TXT, EPUB hoặc chuyển sang biên tập sau đó. Hai trình biên tập và các bản sao đã tạo trong đó giữ nguyên. Nên sao lưu trước khi thử. Khi mở bản sao lưu để đánh giá, có thể bỏ chọn sao lưu khóa API.

| Mức | Kỹ thuật | Diễn đạt, sai nghĩa, thiếu ý, xưng hô |
|---|---|---|
| Thận trọng | Tự sửa | Chờ duyệt. Diễn đạt đã được ghi nhớ vẫn phải qua xác minh |
| Tự động thông minh (mặc định khi sử dụng) | Tự sửa | Xác minh riêng theo lô và kiểm tra bảo toàn trước khi áp dụng |
| Tự động tối đa | Tự sửa | Như thông minh, thêm tối đa một lần phân xử nếu lượt kiểm tra phản đối |

- **Chỉ quét và sửa kỹ thuật** chạy tại máy. Xử lý BOM đầu dòng, khoảng trắng thừa giữa chữ, cuối dòng hoặc trước một số dấu câu. Giữ nguyên xuống dòng, thụt lề và khoảng trắng phân cách chữ số.
- **AI xét đoạn có cảnh báo** là phạm vi ban đầu. Quét số liệu, tiền, đơn vị, ngày, phủ định, lặp, ký tự lạ, thiếu đoạn và quy ước sách. Cách này giảm lượt gọi nhưng có thể bỏ sót sai nghĩa không biểu hiện qua các dấu hiệu trên.
- **AI xét mọi đoạn đã dịch** dùng khi cần so nghĩa và văn phong trên toàn bản dịch tiếng Việt. Hai lượt cơ bản gồm đối chiếu và biên tập. Mỗi bước có đề xuất đủ điều kiện có thể cần thêm một lượt kiểm tra theo lô, và mức tối đa có thể thêm một lượt phân xử mỗi lô. Lượt thử lại của kết nối AI tính riêng. Chế độ AI gửi nguyên tác, bản dịch và quy ước liên quan cho nhà cung cấp đã cấu hình.

## Khi nào cần can thiệp

AI phải nêu phiên bản, số dòng, một chuỗi trước sửa duy nhất trên dòng, nội dung sau sửa, loại lỗi và lý do. Nếu thiếu ý, đề xuất phải kèm một cụm gốc còn tồn tại để xác định vị trí. JSON hỏng, sai phiên bản, vị trí mơ hồ hay chồng lấn đều làm bước đó thất bại. Các chương khác tiếp tục chạy. Dùng **Chạy / tiếp tục** để thử lại từ bước còn thiếu. **Xét lại từ đầu** chủ động chạy lại và thay đề xuất chưa duyệt, có thể phát sinh phí.

Lượt xác minh nhận văn bản và thay đổi dự kiến, không nhận điểm tin cậy hay kết luận của lượt trước. Ưu tiên model dự phòng khác model chính nếu đã cấu hình. Nếu chỉ có một model thì dùng yêu cầu mới với cùng model. Cơ chế chuyển model của ứng dụng vẫn hoạt động. Phản hồi đồng ý phải trích dẫn đúng chuỗi trong nguyên tác. Đây là kiểm tra hỗ trợ, không bảo đảm mọi quyết định AI đều đúng.

Ứng dụng chặn thay đổi đáng ngờ về số, tiền, ngày, đơn vị, phủ định, tên, dấu thoại, người nói, quy ước khóa và cảnh báo mới. Trường hợp mơ hồ giữ nguyên để người dùng xem. Người dùng có thể sửa tay để khôi phục số đúng nguyên tác hoặc giải quyết vi phạm tên khóa. Nếu quy ước đổi, cần xét lại trước khi duyệt.

- Hàng đợi ban đầu chỉ hiện việc tồn. Mở nhóm để xem nguyên tác, ngữ cảnh, vị trí, trước và sau, lý do. Bỏ chọn ngoại lệ rồi duyệt hoặc từ chối các vị trí còn lại. Có thể sửa tay hoặc từ chối riêng. Cảnh báo offline còn tồn có nút xác nhận đã kiểm tra.
- Ghi nhớ là tùy chọn. Chỉ dùng cho cùng loại lỗi, cụm trước và sau. Nhập và lưu cùng tên bộ ở các sách trước khi dùng chung. Sách chỉ dùng từ điển riêng không chia sẻ quyết định theo bộ. Quyết định xung đột cần xem lại. Thông tin được nhớ không vượt qua kiểm tra khóa và xác minh.
- **Mở toàn bộ lịch sử** để xem bản đầu, các mốc và hoàn tác theo lỗi, loại, chương hoặc sách. Hoàn tác rộng bỏ qua sửa tay mới và vị trí xung đột. Muốn bỏ một lần sửa tay, chọn đúng mục đó. Bản sửa ở ngoài hàng đợi tạo mốc mới khi quét lại. Không tự khôi phục qua mốc này.

## Dữ liệu và phục hồi

Lịch sử nằm trong trường review của từng đoạn. Bản đầu là bản dịch có trước lần đối chiếu đầu tiên, ưu tiên bản raw nếu đã có. Các mốc sau được dựng lại từ nhật ký. Thiết lập và quyết định ghi nhớ nằm trong reviewPrefs của sách. Chức năng sao lưu/khôi phục sẵn có mang theo các trường này. Không đổi phiên bản IndexedDB.

Khi trình duyệt hỗ trợ, kiểm tra dung lượng ước tính trước khi chạy. Kiểm tra lại nguồn, nội dung, phiên bản lịch sử và quy ước trong cùng giao dịch ghi. Lưu bản dịch, nhật ký, bản vá đảo và cập nhật sách trước khi công bố thay đổi lên giao diện. Nếu hết chỗ hoặc tab khác vừa sửa, giao dịch bị hủy. Đoạn đã lưu trước đó được giữ. Mở lại sách khi có xung đột. Bản dịch thay đổi làm mất hiệu lực tóm tắt cũ và báo cáo cũ. Có thể bấm **Đối chiếu lại** để lập báo cáo mới.

## Kiểm thử và đo chất lượng

Chạy từ thư mục gốc trên Node.js 24.

```sh
node --test
node tests/review.bench.mjs
node tests/review.bench.mjs nhan.json sao-luu.json
```

Lệnh thứ hai chạy 11 mẫu mô phỏng có cả đáp án sai, bất đồng và một lỗi cố tình không được AI đề xuất. Lệnh cuối đọc nhãn của biên tập viên và bản sao lưu sau lần chạy đầu tiên, trước duyệt tay. Cả hai lệnh đều chạy tại máy. Mỗi mẫu nên có một lỗi hoặc một quyết định giữ nguyên. Dùng một sách thử riêng chưa có lịch sử để tránh lẫn sửa đổi trước đó. Tệp nhãn là mảng JSON, mỗi ID chỉ xuất hiện một lần và phải khớp dữ liệu trong bản sao lưu.

```json
[{"id":"b1:000000","src":"Wait!","tr":"Chờ !","expected":"Chờ!"}]
```

Báo cáo đếm sửa tự động đúng, sửa sai, lỗi bị bỏ sót không có cảnh báo, mẫu chờ duyệt, sửa có nhật ký và đảo ngược được. Tỷ lệ tự sửa đúng chia cho số mẫu thực sự cần sửa. Tỷ lệ chờ duyệt chia cho tổng số mẫu. Mỗi mẫu chỉ tính chờ một lần dù có nhiều đề xuất, cảnh báo, lỗi chạy, kết quả kiểm định đã cũ hoặc vấn đề kiểm định chưa duyệt. Ngoại lệ đã duyệt không làm tăng tỷ lệ này nếu kiểm định còn hiệu lực. So khớp văn bản chính xác có thể tính cách diễn đạt tương đương là sai, cần đọc lại các khác biệt. Mục tiêu 95% tự xử lý và tối đa 5% duyệt chỉ được đánh giá trên dữ liệu thực đã gán nhãn. Không dùng bài mô phỏng để kết luận đã đạt mục tiêu.
