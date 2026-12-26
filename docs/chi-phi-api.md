# Giai đoạn 5 · Chi phí và vận hành API v39

## Bật và chọn phạm vi

Mở **Chi phí và ngân sách API** trên trang Dịch truyện, chọn **Bật kiểm soát API cho trang này**, điền các giới hạn và bấm **Áp dụng**. Cấu hình ban đầu tắt để dự án cũ giữ cách chạy hiện tại. Khi bật lần đầu, gói được chọn là **Tiêu chuẩn**. Các trường chưa áp dụng chưa có hiệu lực.

Cấu hình chi phí dùng chung cho trang này. Mức duyệt Thận trọng, Tự động thông minh hoặc Tự động tối đa và lựa chọn tự chạy sau khi dịch xong vẫn do từng sách quyết định. Đổi gói không tự gửi nội dung đến AI. Vào **Đối chiếu và tự sửa** để chạy hoặc lưu tùy chọn tự chạy của sách.

| Gói | Phạm vi đối chiếu |
|---|---|
| Tiết kiệm | Quét và sửa kỹ thuật trên máy, không gọi AI ở bước đối chiếu |
| Tiêu chuẩn | Áp dụng hồ sơ và quy ước đã lưu, chỉ dùng AI cho đoạn có cảnh báo |
| Chất lượng cao | Đối chiếu nguồn và biên tập tiếng Việt trên mọi đoạn đã dịch |
| Xuất bản | Như Chất lượng cao, thêm một lượt kiểm định riêng trên bản cuối mỗi đoạn, báo cáo và duyệt ngoại lệ quan trọng |

Chọn **Tải báo cáo kiểm định** để xem đoạn chưa kiểm tra, đề xuất tồn và bất thường còn lại. Lượt kiểm định cuối không tự sửa nội dung. Xem song ngữ trước khi xác nhận ngoại lệ. Sửa hoặc hoàn tác sau kiểm định làm mất hiệu lực kết quả cũ. Chạy tiếp để kiểm tra lại phần thay đổi. Báo cáo này đánh giá nội dung, không kiểm định cấu trúc EPUB.

Các tính năng dịch, quét trước, lập hồ sơ AI, dịch thử, dịch tiêu đề và sửa chữ Hán vẫn theo lựa chọn riêng. Chúng có thể phát sinh phí kể cả khi chọn Tiết kiệm. Để giảm lượt gọi, có thể tắt quét trước và dùng chế độ bộ nhớ v37. Không tự lập hồ sơ bằng AI hoặc thay thiết lập duyệt của người dùng.

## Phân bổ model và giới hạn

- Nhập tên model đoạn dễ và model đoạn khó của cùng nhà cung cấp. Để trống để dùng model chính. Đoạn dài trên 3.500 ký tự, có dấu thoại, số thập phân, tiền hoặc cần dịch lại sau lỗi được ưu tiên cho model khó. Khi đối chiếu, đoạn có cảnh báo hoặc dài cũng được ưu tiên. Xác minh ưu tiên model khác trong danh sách dự phòng nếu đã đặt. Phân xử và kiểm định dùng model khó khi có. Dịch thử theo model chỉ định giữ nguyên lựa chọn.
- Trần token tính cả đầu vào và đầu ra. Trần tiền dùng đơn vị do bạn chọn. Giá nhập cho **một triệu token**, mỗi dòng theo mẫu `tên-model | giá-vào | giá-ra`. Dùng dấu chấm thập phân. Khai báo đủ mọi model có thể được dùng, kể cả model chính, dự phòng và model kiểm tra. Chỉ nhập giá bằng 0 nếu thực sự miễn phí. Bảng này độc lập với ô dự báo chi phí của v36.
- Đặt 0 ở trần tiền hoặc trần token để bỏ riêng giới hạn đó. Khi có trần tiền, ứng dụng dừng trước lượt gửi thiếu giá. Nếu trước đó trong ngày đã phát sinh lượt chưa có giá, sổ không biết được số tiền còn lại. Nên nhập giá trước lần gọi đầu tiên. Với danh sách OpenRouter, dự trù theo đơn giá vào và ra cao nhất trong các lựa chọn.
- Giới hạn đồng thời áp dụng cho các lượt gửi trong một tab. Giới hạn số chương dịch song song, thời gian nghỉ, xoay khóa, khóa tạm tắt và hạn mức theo khóa vẫn hoạt động. Số lần gửi gồm lượt đầu và các lần thử lại của cùng yêu cầu, kể cả 429, 5xx và lỗi mạng. Yêu cầu dịch lại vì nội dung lỗi, chia nhỏ đoạn hoặc phân xử là yêu cầu mới, cùng chịu ngân sách ngày. Thời gian chờ mỗi lần gửi dùng mức nhỏ hơn giữa hai ô thời gian chờ dương. Thời gian chờ hạn mức và nghỉ giữa lượt được tính riêng.
- Có thể dừng và tiếp tục. Sau khi đạt trần ở bước đối chiếu, các bước đã hoàn tất được lưu cùng đoạn. Ứng dụng không tự tăng trần hoặc chuyển sang model thiếu giá để phân xử. Nếu cần, thay đổi giới hạn rồi bấm **Chạy / tiếp tục**.

## Sổ chi phí và cache

Sổ dùng kho kv của IndexedDB hiện có, chung cho các tab cùng nguồn và hồ sơ trình duyệt. Mốc ngày theo UTC của bộ đếm cũ, tương ứng 07 giờ Việt Nam. Cần bật và dùng cùng cấu hình ở các tab. Số lượt có tính đến bộ đếm lượt gọi cũ. Số token và tiền chỉ theo dõi các yêu cầu từ lúc bật. Không tự nhập chi phí phát sinh bên ngoài. Việc xóa dữ liệu trang hoặc đổi trình duyệt tạo sổ khác. Sổ và cache không nằm trong tệp sao lưu sách.

Trước mỗi lần gọi, ứng dụng giữ chỗ trong một giao dịch đọc và ghi. Dự toán đầu vào bằng số byte UTF-8 của hai phần prompt cộng 256 cho khung yêu cầu. Dự toán đầu ra bằng giới hạn của tác vụ hoặc trần đầu ra đã chọn, lấy mức nhỏ hơn. Nếu không đủ chỗ cho toàn bộ dự toán thì chưa gửi. Nếu kho dữ liệu không ghi được thì dừng. Khi có đủ số liệu, đối soát bằng token thực được trả về, bao gồm token suy luận được báo. HTTP 400, 401, 403, 404 và 429 được coi là yêu cầu bị từ chối, chỉ tính lượt khi không có số liệu token. Nếu mất mạng, hết giờ, tab bị đóng sau khi giữ chỗ hoặc thiếu số liệu, phần dự phòng được giữ để tránh chi quá tay.

Đây là giới hạn cục bộ theo dự toán, không phải cam kết về hóa đơn. Giá cache của nhà cung cấp, thuế, tokenizer, phụ phí và số liệu trả về có thể khác dự toán. Các yêu cầu sinh nội dung của trang Dịch truyện qua hàm gọi AI dùng chung, kể cả trình biên tập cũ và các lượt thử kết nối có sinh nội dung, dùng sổ này. Trang biên tập độc lập, tab khác chưa bật, ứng dụng khác và các yêu cầu lấy danh sách model không thuộc phạm vi. Đặt thêm hạn mức tại nhà cung cấp nếu cần khống chế chi tiêu toàn tài khoản.

Cache chọn lọc cho dịch nội dung, đối chiếu, biên tập, xác minh, phân xử bản vá và kiểm định. Mã tra cứu phụ thuộc vào nguồn, bản dịch, ngữ cảnh thực gửi, sách, nhà cung cấp, model, phiên bản ứng dụng và hồ sơ, tham số và bước xử lý. Không dùng khóa API làm mã tra cứu. Phản hồi được kiểm tra trước khi lưu và khi dùng lại. Các yêu cầu trùng đang chạy trong một tab chờ nhau. Không cộng token hoặc lượt khi trúng cache. Dịch lại chương, dịch lại từ đầu, dịch thử chọn model, xét lại chủ động, đầu ra bị cắt, dữ liệu hỏng hoặc danh sách định tuyến nhiều model không tái dùng phản hồi cũ. Bước đã hoàn tất trong lịch sử đối chiếu vẫn được bỏ qua khi tiếp tục.

Cache cục bộ dùng tối đa 256 ô, mỗi phản hồi tối đa 100.000 byte và có hiệu lực 7 ngày. Ô có thể được thay sớm hoặc còn trên đĩa đến khi bị ghi đè. Thiết bị cần hỗ trợ Web Crypto để tra cứu cache. Nội dung lưu có thể chứa văn bản sách. Chọn **Xóa cache** để xóa các ô, giữ nguyên sổ chi phí, bản dịch và lịch sử đối chiếu. Tắt tùy chọn cache chỉ dừng sử dụng.

## Kiểm thử

Chạy bằng Node.js 24 tại thư mục gốc.

```sh
node --test
node tests/phase1.bench.mjs dich-truyen.html 10000 0
node tests/phase1.bench.mjs dich-truyen.html 10000 5000
node tests/prompt.bench.mjs
node tests/review.bench.mjs
```

Kiểm thử mô phỏng giao dịch IndexedDB, hai tab, phản hồi Gemini và API tương thích OpenAI, 429, gián đoạn, giới hạn tiền, token, đồng thời, số lần gửi, kiểm định và phân xử. Các bài này không dùng khóa thật. Cần thử riêng với tài khoản có hạn mức nhỏ để đánh giá hóa đơn thực và sự tương thích của tham số giới hạn đầu ra với từng model.
