# Giai đoạn 3 · Prompt và bộ nhớ v37

## Cách thử

Ứng dụng vẫn dùng prompt v36 theo mặc định. Mở **Ước tính chi phí phần còn lại** và bấm **So token v36 và v37 trên đoạn kế tiếp**. Hai số đo dùng cùng phần nguồn, cùng hồ sơ và cùng tùy chọn trích xuất. Nếu đoạn quá dài, chỉ so phần đầu vừa giới hạn mới. Thao tác này chạy tại máy, không gửi nội dung sách đến API.

Để thử dịch, mở **Kết nối AI**, bật **Thử prompt gọn và bộ nhớ theo cảnh (v37)**. Đây là tùy chọn chung lưu trên trình duyệt, áp dụng cho cả dịch thử và dịch lại. Tắt tùy chọn để dùng prompt cũ cho các lượt tiếp theo. Đoạn đã dịch giữ nguyên. Chia lại có thể thay đổi số lượng và ID đoạn chưa dịch. Sao lưu sách trước khi thử trên bản đang biên tập. Không có thay đổi phiên bản IndexedDB.

- **Ngữ cảnh bổ sung** mặc định 800 token. Có thể đặt từ 128 đến 8.192. Ngữ cảnh gồm quy ước, văn phong, nhân vật, thuật ngữ và lịch sử. Các quy tắc khóa được xếp trước. Nếu riêng phần bắt buộc đã vượt ngân sách, ứng dụng báo lỗi để điều chỉnh.
- **Cửa sổ model nhỏ nhất** mặc định 16.384 token. Dùng giá trị nhỏ nhất của các model chính và dự phòng, tính cả đầu ra. Chỉ thử v37 với cửa sổ từ 8.192 token trở lên. Ứng dụng chừa chỗ cho đầu ra theo hàm outCap, chỉ dẫn và khung API. Ngân sách ngữ cảnh thực tế tối đa bằng cửa sổ trừ 5.200 token và không quá 8.192.
- Đây là ước tính bằng estTok. Tokenizer, chi phí cache, độ dài thực của đầu ra và các lượt thử lại có thể làm hóa đơn chênh lệch. Số token do nhà cung cấp trả về vẫn xuất hiện trong nhật ký. Trần ngữ cảnh ở đây dành cho prompt dịch nội dung. Quét trước, sửa chữ Hán, biên tập và dịch tiêu đề vẫn có các yêu cầu riêng.

## Quy tắc chạy

1. Chia phần chưa dịch theo chương, ưu tiên dòng ngăn cảnh như ba dấu sao ở nửa sau đoạn, kế đến ranh giới câu hoặc đoạn văn. Nếu một câu quá dài, ứng dụng tìm khoảng trắng hoặc ngắt an toàn theo UTF-16. Giới hạn ký tự và giới hạn token đều được áp dụng. Model lite giữ trần 3.000 ký tự. Khi bật ngẫu nhiên, ưu tiên ranh giới cảnh hơn độ dài mục tiêu.
2. Ghép chỉ dẫn nền với quy tắc tiếng Việt theo ngôn ngữ đích, đặc điểm nguồn, thể loại và hội thoại. Lấy tối đa 550 ký tự hướng dẫn văn phong và 180 ký tự mẫu. Đặt các yêu cầu bắt buộc vào trường khóa của hồ sơ. Giữ định dạng trích xuất thuật ngữ, xưng hô hai chiều và tóm tắt khi bật các tùy chọn tương ứng.
3. Sau quét trước, cố định hồ sơ, bảng và văn phong cho lượt dịch. Chỉ chọn tên, cặp xưng hô và thuật ngữ khớp. Áp dụng mốc chương và ngoại lệ cảnh của hồ sơ. Dòng vai trò và quan hệ tự sinh từ lượt quét toàn sách thiếu mốc tin cậy được bỏ khỏi prompt v37. Tên chuẩn và bảng người dùng vẫn dùng được. Bảng tự động vẫn cập nhật khi lưu, có hiệu lực ở lượt dịch sau. Các ghi chú thủ công, mẫu và thuật ngữ chung có thể chứa tình tiết do người dùng cung cấp, nên tránh ghi tiết lộ cốt truyện vào quy ước toàn sách.
4. Trong chương, chỉ nhận đoạn vừa dịch sau khi giao dịch lưu thành công. Khi dịch lại, dùng các đoạn đã kiểm tra trong bản nháp riêng. Giữa các chương, chỉ dùng dữ liệu đã có ở đầu lượt và đứng trước đoạn đích. Đọc mốc phần từ tiêu đề ghép “Phần · Chương” hoặc tiêu đề phần có số. Nếu không có dấu phần, các chương thuộc cùng phạm vi. Không gọi bù tóm tắt khi thiếu. Dùng đuôi bản dịch hợp lệ gần nhất. Khi tắt ghi nhớ cốt truyện, chỉ giữ đuôi đoạn gần trong chương. Khi sửa bản dịch, bỏ tóm tắt cũ đã mất hiệu lực.
5. Phản hồi bị cắt được chia nhỏ và thử lại khi có thể. Nếu vẫn bị cắt, v37 báo đoạn lỗi và không công nhận bản dịch thiếu. Vẫn giữ thử lại, dừng, tiếp tục, so sánh model và tùy chọn chỉ dùng từ điển riêng.

## Đo lặp lại

Chạy từ thư mục gốc với Node.js 24.

```sh
node --test
node tests/prompt.bench.mjs
node tests/phase1.bench.mjs dich-truyen.html 10000 0
node tests/phase1.bench.mjs dich-truyen.html 10000 5000
```

Ba mẫu ngắn tự soạn, có hồ sơ và bảng liên quan. Bật tự động, trích xuất và tóm tắt. Đếm cả chỉ dẫn và nguồn. Không gọi model ở chế độ mặc định.

| Mẫu | v36 ước tính | v37 ước tính |
| --- | ---: | ---: |
| Pháp lý | 702 | 355 |
| Fantasy | 699 | 347 |
| Đối thoại | 705 | 350 |
| Tổng token đầu vào | 2.106 | 1.052 |

Mức giảm 50,05% chỉ áp dụng cho ba prompt ngắn này. Khi nguồn dài, tỷ lệ tiết kiệm thường nhỏ hơn. Chia thành nhiều đoạn có thể tăng số lượt gọi. Chưa có số liệu chất lượng hoặc tiền thực tế từ nhà cung cấp.

## Đối chiếu trước khi đổi mặc định

Chế độ trực tiếp cần biến môi trường DICH_QA_MODEL chứa một model Gemini và DICH_QA_KEY chứa khóa thử nghiệm. Lệnh sau gửi sáu yêu cầu có thể tính phí, chỉ dùng ba mẫu cố định trong mã kiểm thử.

```sh
node tests/prompt.bench.mjs --live
```

Cả hai nhánh dùng chung hàm gọi model, nhiệt độ 0,4 và giới hạn đầu ra. Lượt đo dừng nếu thiếu số token, thiếu phiên bản model, đổi phiên bản hoặc đầu ra bị cắt. Mỗi dòng JSON ghi nguồn, bản dịch, phiên bản model, token vào, ra, cache và các cờ cần xem lại.

Đọc song song hai bản để đếm lỗi nghĩa, sai tên và xưng hô theo người nói. Với mẫu pháp lý, kiểm tra phủ định, quyền kháng cáo và hạn 14 ngày. Với fantasy, kiểm tra Nguyệt Thạch và điều kiện chỉ phá phong ấn lúc bình minh. Với đối thoại, Anna gọi Paul là anh, Paul gọi Anna là em. Cờ từ khóa chỉ giúp tìm vị trí nghi vấn, có thể bỏ sót hoặc báo nhầm cách diễn đạt tương đương. Cần biên tập viên đối chiếu và thử thêm đoạn dài trên cùng model trước khi quyết định đổi mặc định.
