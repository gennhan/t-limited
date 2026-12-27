# KidSafe TV — Android TV Kiosk Launcher (`apps/android-kiosk`)

Ứng dụng **Android TV Kiosk Launcher** siêu nhẹ (~1.5–2 MB, thuần Kotlin + Android Framework, không dùng AppCompat/Compose) dành cho các đầu thu **Onn 4K (2023)**, **Xiaomi TV Stick 4K**, **Chromecast with Google TV** cắm vào TV Samsung/LG/Sony.

## Ưu điểm vượt trội so với cài trực tiếp `.wgt` trên Tizen TV

- **Cài 1 lần — dùng vĩnh viễn:** File `.apk` ký bằng chứng chỉ Release thời hạn **50 năm**, tuyệt đối không hết hạn sau 30 ngày hay 1 năm như chứng chỉ Samsung Tizen Developer.
- **Tự cập nhật giao diện từ xa:** Ứng dụng bọc trực tiếp trang web `https://t-limited.pages.dev/tv`. Mỗi khi cập nhật tính năng mới lên Cloudflare Pages, TV cả 2 nhà tự nhận ngay mà không phải cài lại `.apk`.
- **Tự khởi động thẳng vào KidSafe TV khi bật TV:** Đăng ký làm **Home Launcher mặc định** + `BOOT_COMPLETED` Receiver. Trẻ bật TV là vào thẳng KidSafe TV, không nhìn thấy màn hình Google TV hay YouTube gốc.
- **Khóa chặt phím thoát:** Chặn phím **Home**, **Tìm kiếm giọng nói (Google Assistant)**, **App Switch**, **Cài đặt** và **chặn điều hướng ra khỏi tên miền KidSafe TV**. Nút **Back** được chuyển vào hộp thoại **Nhập PIN 4 số Phụ huynh**.
- **Tự tắt TV Samsung không cần Ubuntu / SmartThings:** Khi hết giờ xem hoặc phụ huynh bấm **Tắt TV** trên điện thoại (qua 4G/5G), web gọi `window.KidSafeAndroid.sleepDevice()` → Box tự vào chế độ ngủ (`DevicePolicyManager.lockNow()`) → **HDMI-CEC (Anynet+)** tự tắt màn hình TV Samsung ngay lập tức!
- **Tự chờ Wi-Fi khi mới cắm điện:** Nếu Box khởi động xong trước khi Wi-Fi kịp nối, app hiện màn hình chờ tiếng Việt và tự kết nối lại mỗi 3 giây (hoặc ngay khi Wi-Fi lên).

---

## Bước 1: Tải file `KidSafeTV-Kiosk.apk` từ GitHub Actions (Không cần cài Android Studio)

Mỗi khi push mã nguồn vào thư mục `apps/android-kiosk/` (hoặc bấm chạy thủ công), GitHub Actions tự động biên dịch file `.apk` đã ký sẵn:

1. Mở repo GitHub của dự án → chọn tab **Actions**.
2. Chọn workflow **Build Android TV Kiosk APK** → mở lần chạy xanh mới nhất.
3. Cuộn xuống mục **Artifacts** → tải **KidSafeTV-Kiosk-APK** và giải nén để lấy file `KidSafeTV-Kiosk.apk`.

*(Tuỳ chọn nâng cao: nếu muốn cố định chữ ký APK giữa nhiều lần build, tạo keystore 1 lần rồi lưu `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASS`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASS` vào GitHub Repository Secrets).*

---

## Bước 2: Bật chế độ gỡ lỗi (ADB) & HDMI-CEC trên Android TV Box

Thực hiện 1 lần duy nhất bằng Remote của Onn 4K / Xiaomi TV Stick 4K:

1. **Bật HDMI-CEC trên cả 2 phía:**
   - **Trên Android TV Box:** `Cài đặt (Settings)` → `Hiển thị & Âm thanh (Display & Sound)` → `HDMI-CEC` → Bật **ON** tất cả (tự bật TV, tự tắt TV theo Box, điều khiển bằng 1 Remote).
   - **Trên TV Samsung:** `Cài đặt` → `Tổng quát` → `Trình quản lý thiết bị bên ngoài` → Bật **Anynet+ (HDMI-CEC)** = **ON**.
2. **Bật USB Debugging trên Android TV Box:**
   - Vào `Cài đặt` → `Hệ thống (System)` → `Giới thiệu (About)` → bấm liên tiếp **7 lần** vào dòng **Bản dựng hệ điều hành Android TV (Android TV OS build)** cho tới khi hiện *"Bạn đã là nhà phát triển"*.
   - Quay lại `Hệ thống` → `Tùy chọn nhà phát triển (Developer options)` → bật **Gỡ lỗi USB (USB debugging)** = **ON**.
3. **Xem địa chỉ IP của Box:**
   - Vào `Cài đặt` → `Mạng và Internet` → bấm vào tên Wi-Fi đang kết nối → ghi lại **Địa chỉ IP** (ví dụ `192.168.1.50`).
4. **(Khuyên làm nếu chọn chế độ Khóa sắt Device Owner):**
   - Vào `Cài đặt` → `Tài khoản và đăng nhập` → **Xóa tài khoản Google** khỏi Box. *(KidSafe TV chạy độc lập không cần Google Play Store; việc xóa tài khoản chỉ để Android cho phép cấp quyền Device Owner khóa cứng nút Home/YouTube/Mic).*

---

## Bước 3: Chạy 1 lệnh duy nhất từ máy Windows (hoặc Ubuntu) để cài & khóa Kiosk

### Trên Windows (PowerShell):

Nếu máy Windows chưa có `adb`, cài 1 lần bằng lệnh:

```powershell
winget install Google.PlatformTools
```

*(Đóng và mở lại PowerShell sau khi cài xong).* Sau đó chạy:

```powershell
cd "apps\android-kiosk\scripts"

# Cách A (Khuyên dùng - Khóa sắt 100%, đã xóa tài khoản Google trên Box):
.\install-kiosk.ps1 -TvIp 192.168.1.50 -ApkPath "C:\Downloads\KidSafeTV-Kiosk.apk" -Mode device-owner

# Cách B (Cài nhanh - Không cần xóa tài khoản Google):
.\install-kiosk.ps1 -TvIp 192.168.1.50 -ApkPath "C:\Downloads\KidSafeTV-Kiosk.apk" -Mode home-admin
```

### Trên Ubuntu / macOS:

```bash
chmod +x apps/android-kiosk/scripts/install-kiosk.sh
./apps/android-kiosk/scripts/install-kiosk.sh 192.168.1.50 ./KidSafeTV-Kiosk.apk device-owner
```

> **Lưu ý trên màn hình TV:** Khi máy tính kết nối lần đầu, TV sẽ hiện hộp thoại **"Allow USB debugging?"** → tick chọn **Always allow from this computer** rồi bấm **Allow** bằng Remote.

---

## Bước 4: Cắm vào TV Samsung nhà mình & nhà anh em

1. Mở KidSafe TV lần đầu trên TV → màn hình hiện **Mã ghép đôi 6 số** + **Mã QR**.
2. Dùng điện thoại bố mẹ quét QR (mở `/parent?pair=...`) → đặt mã PIN 4 số, hạn mức phút/ngày, khung giờ ngủ và danh sách kênh YouTube (hoặc dán `MEDIA_VIEWER_TOKEN` nếu cho nhà anh em xem chung kho Little Fox).
3. Từ giờ trở đi:
   - Bấm nút **Nguồn** bật TV/Box → vào thẳng **KidSafe TV**.
   - Trẻ bấm **Home / Back / Mic giọng nói** → bị khóa chặt, không thể thoát sang YouTube gốc.
   - Hết giờ hoặc bố mẹ bấm **Tắt TV** trên điện thoại (4G/5G) → Box đi ngủ → **TV Samsung tự tắt nguồn qua HDMI-CEC**.

---

## Phụ huynh vào Cài đặt Android TV (đổi Wi-Fi, chỉnh màn hình...) bằng cách nào?

1. Ở màn hình chính KidSafe TV, bấm nút **Back** trên Remote TV (hoặc chọn nút **Cài đặt phụ huynh**).
2. Nhập **Mã PIN 4 số** của phụ huynh → chọn **Thoát ứng dụng**.
3. Ứng dụng tự nhả khóa Kiosk tạm thời và mở ngay màn hình **Cài đặt Android TV (Settings)**.
4. Sau khi chỉnh Wi-Fi xong, chỉ cần bấm nút **Home** trên Remote → KidSafe TV tự mở lại và khóa Kiosk lại như cũ!

---

## Gỡ khóa Kiosk (nếu muốn chuyển Box sang dùng việc khác)

- **Nếu dùng chế độ `home-admin`:** Chạy `.\install-kiosk.ps1 -TvIp <IP> -Mode restore-home`, sau đó gỡ ứng dụng **KidSafe TV** như bình thường.
- **Nếu dùng chế độ `device-owner`:** Nhập PIN phụ huynh để mở **Cài đặt Android TV** → `Hệ thống` → `Đặt lại (Factory Reset)` để xóa sạch quyền Device Owner và trả Box về nguyên bản.
