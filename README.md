# TestFlight Telegram Bot

Chuyển TestFlight Slot Checker từ website sang bot Telegram. Bot chạy nền trên máy chủ, không cần mở trình duyệt.

## Chức năng
- Theo dõi tối đa 10 mã TestFlight cho mỗi cuộc trò chuyện.
- Tự động kiểm tra theo chu kỳ 15 / 30 / 60 / 120 / 300 giây.
- Gửi cảnh báo Telegram khi trạng thái chuyển sang `Còn slot`.
- Thêm bằng mã hoặc link TestFlight đầy đủ.
- Kiểm tra thủ công, xem danh sách, xóa mã, tạm dừng và tiếp tục.
- Dữ liệu được lưu trong `data/db.json`.

## 1. Tạo bot Telegram
1. Mở Telegram, tìm tài khoản chính thức **@BotFather**.
2. Gửi `/newbot`, đặt tên và username cho bot.
3. Sao chép token do BotFather cấp. Không chia sẻ token công khai.

## 2. Chạy trên máy chủ
Yêu cầu Node.js 20 trở lên.

```bash
npm install
cp .env.example .env
```

Mở `.env`, điền token:

```env
BOT_TOKEN=token_cua_bot
DB_PATH=./data/db.json
```

Khởi chạy:

```bash
npm start
```

Trên Render, tạo **Background Worker**, chọn repository này, Build Command `npm install`, Start Command `npm start`; thêm biến môi trường `BOT_TOKEN`. Nếu cần giữ danh sách sau khi deploy/restart, gắn Persistent Disk và đặt `DB_PATH` vào thư mục mount của disk (ví dụ `/var/data/db.json`).

## 3. Dùng bot
Mở bot vừa tạo, nhấn Start rồi gửi:

```text
/add T5SHW9VQ
```

Các lệnh:

| Lệnh | Tác dụng |
|---|---|
| `/start` hoặc `/help` | Hướng dẫn |
| `/add CODE` | Thêm mã/link |
| `/list` | Xem danh sách |
| `/remove CODE` | Xóa mã |
| `/check` | Kiểm tra ngay |
| `/interval 30` | Đổi chu kỳ (15, 30, 60, 120, 300 giây) |
| `/pause` | Tạm dừng |
| `/resume` | Tiếp tục |

## Lưu ý
- Bot chỉ kiểm tra trang TestFlight công khai; không thể đảm bảo Apple cập nhật trạng thái tức thời.
- Chu kỳ ngắn có thể gặp giới hạn truy cập từ Apple. Nếu gặp lỗi, tăng chu kỳ lên 60–300 giây.
- Dùng một tiến trình bot duy nhất cho mỗi token; không chạy đồng thời nhiều bản polling.
- Token bot chỉ lưu trong biến môi trường của máy chủ, không đưa lên GitHub.
