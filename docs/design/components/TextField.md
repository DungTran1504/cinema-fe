# TextField

Ô nhập có nhãn, gợi ý và lỗi — form thông tin khách (họ tên, số điện thoại, email), tra cứu vé, ô "Khách đưa" ở quầy.

- Người dùng cung cấp: `label` (luôn có, không dùng placeholder thay nhãn), `hint`, `error` (câu nói cách sửa: "Email chưa đúng định dạng, ví dụ an@gmail.com"), `prefix`/`suffix` (chuỗi, hoặc `icon:<tên>`), `mono` cho mã đơn/mã vé.
- Cỡ `lg` (48px) trên điện thoại; chữ nhập 16px để iOS không tự phóng.
- Số điện thoại: `inputMode="tel"`, `autoComplete="tel"`; tiền: `inputMode="numeric"` và căn phải.
- Lỗi hiện dưới ô với biểu tượng + chữ màu `danger`, viền `danger` — không chỉ đổi màu viền.
