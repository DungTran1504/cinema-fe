# TicketCard

Vé điện tử có QR lớn sau khi đặt thành công, và vé in nhiệt 80 mm (`variant="print"`) ở quầy.

- Người dùng cung cấp: `cinema`, `cluster`, `movie`, `rating`, `format`, `room`, `seats`, `date`, `time`, `total`, `code`, `qrValue` (payload có chữ ký từ server), `onSave`.
- Đề xuất: **một QR cho cả đơn** — nhóm vào cửa bằng một lần quét, nhân viên thấy "Ghế F7, F8". Khi khách cần tách vé (đi riêng), dùng `page`/`pages` để lướt từng vé, mỗi vé một QR.
- Khung QR luôn nền `qr-ground` trắng, điểm `qr-ink` đen ở mọi theme để máy quét đọc được; tăng độ sáng màn hình khi mở vé.
- Bản in: 302px (80 mm), chỉ đen trắng, ghế chữ rất to, không nền màu.
