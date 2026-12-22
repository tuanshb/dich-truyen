# Dữ liệu từ điển cho Auto fix (tầng 2)

| File | Nguồn | Giấy phép |
| --- | --- | --- |
| `freq.txt` | Tần suất âm tiết tiếng Việt từ [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) (`content/2018/vi/vi_full.txt`, dựng từ OpenSubtitles 2018). Chỉ giữ âm tiết hợp lệ xuất hiện từ 3 lần. | Nội dung: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), © Hermit Dave. `freq.txt` là bản phái sinh, phát hành lại theo CC BY-SA 4.0. |
| `words.txt` | Từ nhiều âm tiết (2–4 âm tiết) từ Viet74K của Hồ Ngọc Đức, qua [duyet/vietnamese-wordlist](https://github.com/duyet/vietnamese-wordlist). Đã chuyển chữ thường, NFC, gạch nối thành dấu cách. | [GPL-2.0](LICENSE-Viet74K-GPL-2.0.txt). File này phân phối riêng theo GPL-2.0; mã nguồn ứng dụng chỉ tải nó lúc chạy như dữ liệu. |
| `en-telex.txt` | 414 từ tiếng Anh thông dụng (trong 30.000 từ đầu của FrequencyWords tiếng Anh 2018) trùng dạng lỗi gõ Telex, như bus → bú, max → mã. Dùng để không báo nhầm từ nước ngoài. | CC BY-SA 4.0, © Hermit Dave (bản phái sinh). |

Dựng lại: tải hai file nguồn rồi chạy `node bien-tap/autofix/dict/build.mjs <vi_full.txt> <Viet74K.txt>`.
