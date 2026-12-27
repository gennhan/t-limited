# Hướng dẫn cài đặt KidSafe TV (.wgt) lên Samsung Smart TV

## 1. Chuẩn bị trước khi đóng gói
1. Mở `apps/tizen-wrapper/index.html` và thay `https://YOUR_DEPLOYED_DOMAIN.pages.dev/tv` bằng URL HTTPS thật của bạn (Cloudflare Pages hoặc Netlify).
2. Đặt một file ảnh biểu tượng `icon.png` (512x512 px) vào thư mục `apps/tizen-wrapper/`.
3. Cài đặt **Tizen Studio** (chọn gói *TV Extensions* và *Samsung Certificate Extension* trong Package Manager).

## 2. Bật Developer Mode trên TV Samsung
1. Đảm bảo máy tính và TV Samsung đang nối **chung mạng Wi-Fi / LAN**.
2. Trên TV Samsung, mở mục **Apps** (Ứng dụng).
3. Dùng Remote bấm dãy số **`1 2 3 4 5`**.
4. Một hộp thoại *Developer Mode* hiện ra -> chuyển sang **On** -> nhập **địa chỉ IP nội bộ** của máy tính bạn.
5. Nhấn **OK**, sau đó tắt hẳn TV (hoặc giữ nút nguồn Remote 3 giây để khởi động lại TV).

## 3. Kết nối, Đóng gói & Cài đặt (CLI)
Mở terminal tại thư mục `apps/tizen-wrapper/`:

```bash
# 1. Kết nối tới TV (thay IP của TV Samsung)
sdb connect 192.168.1.xxx:26101

# 2. Kiểm tra thiết bị đã nhận chưa
sdb devices

# 3. Đóng gói file .wgt bằng Samsung Certificate profile bạn đã tạo trong Tizen Studio
tizen package -t wgt -s YOUR_CERT_PROFILE -- .

# 4. Cài đặt lên TV
tizen install -n KidSafeTV.wgt -t <TV_DEVICE_NAME>
```

> Sau khi cài thành công 1 lần duy nhất, mọi thay đổi sau này bạn chỉ cần deploy lại web app (`apps/web`), TV sẽ tự động cập nhật giao diện mới mà không cần cắm lại Tizen Studio.

## 4. Khóa YouTube gốc để chống trẻ lách luật
1. Trên TV Samsung, mở **Apps** -> nhấn biểu tượng **Cài đặt (bánh răng)** góc trên bên phải.
2. Di chuyển tới app **YouTube** gốc -> chọn **Khóa (Lock)** -> nhập mã PIN TV Samsung (mặc định `0000`, nhớ đổi sang PIN riêng của bố mẹ).
3. Làm tương tự với **Trình duyệt Internet** nếu cần, và ghim **KidSafe TV** ra màn hình Home.
