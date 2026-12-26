# Giai đoạn 1 · Kiểm thử cục bộ ngày 26/12/2026

Bản thử v35 được xây dựng trên commit `8e8d114` của nhánh `feature/translation-qa`, đã gộp nội dung bản vá v35 trước đó. Chỉ áp dụng một lần. Nhánh mặc định và phiên bản IndexedDB 3 được giữ nguyên.

## Phạm vi

- Dịch từng đoạn, chia lại, dịch lại, sửa hàng loạt, khôi phục bản AI và nhập sách đều lưu nội dung cùng tiến độ. Khi khôi phục từ bản sao lưu, các đoạn trùng ID được thay, các đoạn khác được giữ và được tính vào tiến độ. Dữ liệu biên tập, văn phong và khóa API vẫn được khôi phục theo các bước riêng.
- Trong màn hình đọc, mở **Ngoại lệ đối chiếu của chương** và đánh dấu thông báo muốn bỏ qua. Bỏ dấu để khôi phục. Ngoại lệ chỉ áp dụng trong sách và chương đó khi nội dung thông báo trùng khớp. Sau khi dịch lại, kiểm tra danh sách này nếu cùng cảnh báo có thể xuất hiện ở vị trí khác.
- Kiểm tra phủ định hỗ trợ một số mẫu tiếng Anh sang tiếng Việt. Tiền, ngày và đơn vị chỉ được so khi nhận diện được số mốc bằng nhau ở hai phía. Các quy tắc không tự sửa bản dịch. Số viết bằng chữ cần người đọc xác minh khi đạt ngưỡng cảnh báo. Với chương dài, kiểm tra căn đoạn riêng từng khối nếu ma trận cả chương vượt 4 triệu ô. Mỗi khối vẫn chịu giới hạn này.
- Cache v35 tải sẵn mã tra Hán–Việt và hai bảng cơ bản. Bảng tên và thành ngữ tùy chọn vẫn được tải theo nhu cầu.

## Kết quả đo

Node.js 24.24.0 trên Linux. Mỗi dòng là trung vị ba lần chạy bằng tiến trình riêng, xen kẽ giữa hai phiên bản. Dữ liệu gồm 100 chương, mỗi chương 100 đoạn ngắn. RSS là bộ nhớ đỉnh của toàn tiến trình Node tính theo MiB. Thời gian đo từ lúc bắt đầu dịch đến sau khi lập và lưu báo cáo.

| Kịch bản | Bản | Thời gian (ms) | RSS (MiB) | Lệnh put | Giao dịch |
| --- | --- | ---: | ---: | ---: | ---: |
| 10.000 đoạn chưa dịch | f6dec3d | 4.885,7 | 120,2 | 20.002 | 20.002 |
| 10.000 đoạn chưa dịch | v35 | 300,6 | 87,3 | 20.001 | 10.001 |
| Đã dịch 5.000 đoạn | f6dec3d | 3.017,6 | 118,7 | 10.002 | 10.002 |
| Đã dịch 5.000 đoạn | v35 | 183,6 | 66,7 | 10.001 | 5.001 |

Mỗi đoạn vẫn ghi hai đối tượng. Gộp hai lệnh ghi trong cùng giao dịch giúp giảm số giao dịch. Báo cáo cuối lượt chỉ ghi một lần. Phép đo dùng bản dịch giả lập, chạy tuần tự, mô phỏng ghi bằng structuredClone và sự kiện hoàn tất. Không đo tốc độ mạng, mô hình AI, giao diện, căn đoạn, dò lặp gần đúng, trích thuật ngữ hoặc ổ đĩa thật. Không dùng các tỷ lệ này để dự đoán thời gian dịch cả cuốn sách.

## Chạy lại từ thư mục gốc của kho mã

```sh
node --test tests/qa.test.mjs
node --check sw.js
git show f6dec3d53915a1c36b39d8567490e7dbc06ef262:dich-truyen.html > /tmp/dich-truyen-before.html
for i in 1 2 3; do
  for n in 0 5000; do
    node tests/phase1.bench.mjs /tmp/dich-truyen-before.html 10000 "$n"
    node tests/phase1.bench.mjs dich-truyen.html 10000 "$n"
  done
done
```

35 kiểm thử Node đã đạt, gồm cả các tình huống hủy giao dịch, lỗi lưu tiến độ, nhiều chương song song, sách rỗng, chỉ có mở đầu, gộp đoạn, ngoại lệ và cập nhật cache. Các kiểm thử mô phỏng IndexedDB, bộ nhớ đệm và service worker. Trước khi phát hành cần thử trên trình duyệt máy tính và điện thoại với bản sao dữ liệu, bao gồm nâng cấp từ cache v34, đóng mở ứng dụng khi mất mạng và tải lại sau lỗi lưu. Chưa kiểm thử giao diện hay gọi dịch vụ AI thật trong đợt này.
