# PRD: KidSafe TV — Hệ thống Xem Video An Toàn & Giám Sát TV cho Samsung Tizen

## 1. Mục tiêu sản phẩm
Xây dựng ứng dụng xem video độc lập chạy trên Samsung Smart TV (Tizen OS) kết hợp trang quản trị Web (PWA) trên điện thoại cho phụ huynh, giải quyết 2 bài toán cốt lõi:
1. **Lọc triệt để nội dung rác:** Trẻ chỉ thấy và chỉ phát được video từ danh sách kênh YouTube do phụ huynh phê duyệt (Whitelist). Không có thanh tìm kiếm tự do, chặn tuyệt đối YouTube Shorts và ẩn toàn bộ video gợi ý ngoài luồng.
2. **Giám sát thời gian & nhắc học tập:** Đếm thời gian xem theo ngày đồng bộ server (không reset khi tắt/mở TV), hiển thị cảnh báo mềm (màn hình xanh), khóa cứng (màn hình đỏ) kèm thời khóa biểu học tập, hỗ trợ nhắn tin tức thì từ điện thoại và tự tắt nguồn TV qua SmartThings API.

## 2. Kiến trúc hệ thống
- **Frontend (`apps/web`)**: 1 ứng dụng React + TypeScript + Vite + Tailwind CSS chia 2 route độc lập:
  - `/tv`: Giao diện 10-foot tối ưu cho màn hình TV (1920x1080), điều khiển 100% bằng Remote Samsung (D-Pad).
  - `/parent`: Giao diện Mobile-first (PWA) cho phụ huynh cấu hình từ xa.
- **Database & Realtime (`Supabase`)**: Lưu cấu hình gia đình, danh sách kênh Whitelist, thời gian xem theo ngày, thời khóa biểu và kênh lệnh Realtime (`tv_commands`).
- **Edge Proxy (`apps/worker` - Cloudflare Workers)**:
  - Trích xuất `channel_id` từ link kênh YouTube (`@handle`, `/channel/...`) khi phụ huynh thêm kênh.
  - Đọc YouTube RSS Feed XML (`https://www.youtube.com/feeds/videos.xml?channel_id=...`), lọc bỏ Shorts, cache bằng Cache API (15-30 phút) và trả JSON về cho TV App.
  - Gọi Samsung SmartThings REST API (`switch: off`) khi có lệnh tắt nguồn TV, đảm bảo Personal Access Token không lộ ở Frontend.
- **Samsung Tizen Wrapper (`apps/tizen-wrapper`)**: Gói `.wgt` siêu nhẹ cài 1 lần vào TV Samsung, trỏ URL về bản deploy HTTPS của `/tv` và đăng ký phím cứng Remote.

## 3. Yêu cầu chức năng chi tiết

### 3.1. Phân hệ TV App (`/tv`)
1. **Ghép đôi thiết bị (Pairing):**
   - Lần đầu mở chưa liên kết -> hiện mã ghép đôi 6 ký tự (VD: `842-915`) kèm QR dẫn tới `/parent?pair=842915`.
   - Sau khi ghép đôi thành công, lưu `household_id` vào `localStorage` và tự động tải dữ liệu.
2. **Trang chủ Whitelist (Kids Home):**
   - Thanh trên cùng: Tên bé/gia đình, đồng hồ hiện tại, thanh tiến độ thời gian đã xem hôm nay (VD: `25 / 60 phút`), nút mở **Thời khóa biểu** và nút **Cài đặt (khóa PIN)**.
   - Bộ lọc danh mục ngang (VD: `Tất cả`, `Tiếng Anh`, `Khoa học`, `Hoạt hình`).
   - Dải logo các kênh Whitelist + lưới video mới nhất (3-4 cột, thumbnail lớn 16:9, font chữ tối thiểu 24px).
   - **Tuyệt đối không có** ô tìm kiếm tự do.
3. **Trình phát Safe Player (Chống lách luật):**
   - Sử dụng YouTube IFrame Player API với cấu hình khóa UI gốc:
     `autoplay=1&rel=0&modestbranding=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&playsinline=1&enablejsapi=1`
   - Đặt `pointer-events: none` trên iframe để chặn mọi tương tác vào logo/link YouTube.
   - Tự xây dựng thanh điều khiển OSD (On-Screen Display) riêng điều khiển bằng Remote:
     - `Enter` / `MediaPlayPause`: Phát / Tạm dừng.
     - `ArrowLeft` / `ArrowRight`: Tua lùi / Tua tới 15 giây.
     - `Return` (`10009`) / `Escape`: Quay lại danh sách video.
   - Khi trạng thái player là `PAUSED` hoặc `ENDED`: Phủ lớp Overlay toàn màn hình của ứng dụng hiển thị 3 nút lớn (`Xem tiếp` / `Phát lại`, `Video tiếp theo trong Whitelist`, `Về danh sách`) nhằm che hoàn toàn lưới đề xuất của YouTube.
4. **Bộ đếm giờ & 3 Trạng thái cảnh báo:**
   - Khi video đang phát (`playerState === 1`), cứ mỗi **30 giây** gọi RPC `increment_watch_time` lên Supabase.
   - **Cảnh báo mềm (Màn hình xanh / Banner):** Kích hoạt định kỳ mỗi `soft_warn_interval_minutes` (mặc định 30 phút) hoặc khi còn 5 phút cuối. Nội dung: *"Xem ít thôi, nhớ lịch học nhé!"*, thanh tiến độ, tóm tắt lịch học hôm nay/ngày mai, tự đóng sau 15 giây (hoặc bấm `Enter` để tiếp tục).
   - **Khóa cứng (Màn hình đỏ):** Khi `watched_seconds >= (daily_limit_minutes + bonus_minutes) * 60`:
     - Dừng hẳn video, chặn mọi phím điều hướng thoát ra ngoài.
     - Phủ toàn màn hình màu đỏ: *"Đã xem quá thời gian quy định"*, hiển thị tổng thời gian đã xem, lịch học buổi kế tiếp và bộ đếm ngược **60 giây tự tắt TV**.
     - Hết 60 giây -> gọi endpoint Worker kích hoạt SmartThings `switch: off` (nếu có cấu hình) hoặc giữ màn hình đen khóa cứng.
     - Cho phép phụ huynh bấm phím số `0-9` trên Remote (hoặc nhấn giữ `Enter` 3 giây để bật bàn phím số trên màn hình) nhập **Mã PIN 4 số** để mở khóa/cộng thêm 15-30 phút.
   - **Màn hình Thời khóa biểu (Timetable View):** Chia 2 cột: Trái hiển thị đồng hồ số cỡ lớn, ngày tháng, tiến độ xem hôm nay, ghi chú trực nhật/nhắc việc; Phải hiển thị bảng thời khóa biểu Thứ 2 – Thứ 7 (Sáng / Chiều).
5. **Nhận lệnh Realtime từ điện thoại:**
   - Lắng nghe bảng `tv_commands` theo `household_id`:
     - `message`: Bật banner thông báo nổi ở cạnh trên màn hình kèm âm thanh *ting* (hiển thị 20 giây).
     - `lock_now`: Lập tức kích hoạt màn hình đỏ khóa cứng.
     - `add_bonus`: Cộng thêm phút xem, tự gỡ màn hình đỏ nếu còn thời gian.
     - `power_off`: Đếm ngược 5 giây và gọi tắt nguồn TV.

### 3.2. Phân hệ Parent Web App (`/parent`)
1. **Kết nối & Bảo mật:** Nhập mã ghép đôi 6 số (hoặc mở từ QR) + xác thực mã PIN 4 số của phụ huynh.
2. **Dashboard điều khiển nhanh (Tab 1):**
   - Xem trạng thái TV (đang xem video nào, đã xem bao nhiêu phút / hạn mức).
   - Nút cộng nhanh `+15 phút`, `+30 phút`, `Khóa TV ngay`, `Tắt TV`.
   - Ô **Nhắn lên TV** kèm các nút mẫu bấm nhanh (*"Đến giờ học bài rồi"*, *"Ăn cơm thôi con"*, *"Đi ngủ thôi"*).
3. **Quản lý Kênh Whitelist (Tab 2):**
   - Dán URL kênh YouTube bất kỳ (`https://www.youtube.com/@...`) -> Worker tự lấy `channel_id`, tên kênh, avatar.
   - Gắn danh mục, bật/tắt kênh hoặc xóa kênh.
4. **Cài đặt Thời gian & Thời khóa biểu (Tab 3):**
   - Chỉnh hạn mức phút/ngày, chu kỳ nhắc nhở (mặc định 30 phút), đổi mã PIN 4 số.
   - Trình sửa Thời khóa biểu theo từng thứ trong tuần (tên trường, tên lớp, các môn Sáng/Chiều).
   - Cấu hình SmartThings Device ID (tùy chọn) để bật tính năng tắt nguồn phần cứng.

## 4. Yêu cầu kỹ thuật bắt buộc (Non-Functional)
- **Điều khiển Remote Samsung (D-Pad First):**
  - Toàn bộ phần tử tương tác trên `/tv` phải điều hướng được bằng `ArrowUp/Down/Left/Right`, `Enter`, `Return (keyCode 10009)` và fallback `Escape/Backspace` để test mượt trên trình duyệt PC.
  - Phải có viền Focus nổi bật (`ring-4 ring-yellow-400 scale-105 transition-transform`) dễ nhìn từ khoảng cách 3 mét.
- **Tối ưu hiệu năng cho TV cấu hình yếu:**
  - Không dùng animation blur/shadow quá nặng trên màn hình TV.
  - Lazy-load thumbnail video (`mqdefault.jpg` 320x180 đủ nét và tải nhanh).
- **Lọc Shorts không vượt giới hạn Cloudflare Workers:**
  - Ưu tiên lọc ngay trong XML RSS: bỏ mọi `<entry>` có thuộc tính `href` chứa `/shorts/` hoặc tiêu đề chứa `#shorts`.
  - Chỉ gọi fallback kiểm tra `HEAD` tối đa cho các video mới chưa có trong Cache.
