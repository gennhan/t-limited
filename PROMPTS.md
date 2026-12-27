# Chuỗi 4 Prompt Triển Khai Trên Antigravity

Mở thư mục `kidsafe-tv/` trong **Antigravity** và chạy tuần tự từng Prompt bên dưới. Chỉ chuyển sang Prompt kế tiếp sau khi đã chạy thử và xác nhận build không lỗi.

---

## Prompt 1 — Khởi tạo TV App, Điều hướng Remote & Safe Player (Mock Data)

```text
Đọc kỹ file `PRD.md` và `PROJECT_STRUCTURE.md` ở thư mục gốc. Chúng ta sẽ xây dựng Phase 1: chỉ tập trung vào Frontend TV App (`/tv`) trong `apps/web` dùng React + TypeScript + Vite + Tailwind CSS, sử dụng dữ liệu mẫu (mock data) trước khi nối Backend.

Yêu cầu triển khai:
1. Khởi tạo dự án Vite React TS trong `apps/web` với routing cho `/tv` và placeholder cho `/parent`.
2. Xây dựng module `tizenKeys.ts` và hook điều hướng bàn phím D-Pad cho TV:
   - Hỗ trợ đầy đủ `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `Enter`, phím số `0-9`, và nút Back (`keyCode === 10009` cho Samsung Tizen + `Escape`/`Backspace` cho PC).
   - Mọi phần tử có thể chọn trên TV phải hiển thị viền focus cực rõ (`ring-4 ring-yellow-400 scale-105`), không phụ thuộc chuột.
3. Xây dựng các màn hình `/tv`:
   - `TvHome`: Header (tên gia đình, đồng hồ, thanh tiến độ thời gian đã xem, nút Thời khóa biểu, nút Test cảnh báo nhanh cho dev), bộ lọc danh mục, hàng logo 5 kênh YouTube thiếu nhi/giáo dục mẫu, lưới video 16:9. Tuyệt đối không có ô tìm kiếm.
   - `TvPlayer`: Nhúng YouTube IFrame Player API với `controls=0&disablekb=1&rel=0&modestbranding=1`, iframe đặt `pointer-events-none`. Tự tạo thanh OSD (tên video, thanh tiến độ, nút Play/Pause, Tua ±15s, Quay lại). Khi video PAUSED hoặc ENDED, lập tức phủ Overlay toàn màn hình của app (`Xem tiếp`, `Video tiếp theo`, `Về danh sách`) để che sạch video đề xuất của YouTube.
   - `TvTimetable`: Màn hình chia 2 cột (trái: đồng hồ lớn + ngày + tiến độ xem + ghi chú trực; phải: bảng thời khóa biểu Thứ 2 - Thứ 7).
   - 3 Overlay toàn cục:
     * `SoftWarnOverlay` (nền xanh dương): "Xem ít thôi, nhớ lịch học nhé!", thanh tiến độ, lịch học, tự đóng sau 15 giây.
     * `HardLockOverlay` (nền đỏ): "Đã xem quá thời gian quy định", lịch học, đếm ngược 60 giây, khóa cứng mọi phím thoát trừ thao tác mở `PinModal`.
     * `PinModal`: Nhập mã PIN 4 số (mặc định `1234`) bằng phím số hoặc D-Pad để gia hạn thêm 15 phút.
4. Bộ đếm giờ tạm thời lưu `localStorage` theo ngày, chỉ cộng giây khi video đang phát. Thêm phím tắt dev `F2` (test màn hình xanh) và `F3` (test màn hình đỏ) để tôi dễ kiểm thử.

Sau khi code xong, chạy `npm run build` để đảm bảo 0 lỗi TypeScript và hướng dẫn tôi chạy dev server để test bằng bàn phím.
```

---

## Prompt 2 — Xây dựng Cloudflare Worker (YouTube RSS Proxy, Lọc Shorts & SmartThings)

```text
Tiếp tục Phase 2 theo `PRD.md`: Xây dựng backend Edge Proxy trong `apps/worker` sử dụng Cloudflare Workers (TypeScript + Wrangler).

Yêu cầu triển khai 3 endpoint có bật CORS đầy đủ:
1. `GET /api/resolve-channel?url=<youtube_url>`:
   - Nhận URL kênh YouTube bất kỳ dạng `https://www.youtube.com/@handle`, `/channel/UC...`, hoặc `/c/...`.
   - Fetch HTML trang kênh, trích xuất `channel_id` (bắt đầu bằng `UC`), tên kênh (`og:title`) và ảnh đại diện (`og:image`). Trả về JSON `{ channelId, title, avatarUrl, handle }`.
2. `GET /api/feed?channelIds=UC1,UC2,...`:
   - Đọc đồng thời các YouTube RSS XML Feed (`https://www.youtube.com/feeds/videos.xml?channel_id=...`).
   - Parse XML (nhẹ, không dùng thư viện phụ thuộc Node DOM) để lấy: `videoId`, `channelId`, `channelTitle`, `title`, `thumbnail` (`https://i.ytimg.com/vi/{videoId}/mqdefault.jpg`), `publishedAt`, `link`.
   - Lọc sạch YouTube Shorts: loại bỏ mọi entry có `link` chứa `/shorts/` hoặc tiêu đề chứa `#shorts` (case-insensitive).
   - Gộp video từ các kênh, sắp xếp mới nhất trước, lưu cache Cloudflare Cache API trong 900 giây (15 phút).
3. `POST /api/tv-power`:
   - Nhận `{ deviceId, householdPin }` (hoặc xác thực qua header secret `X-Worker-Secret`).
   - Đọc `SMARTTHINGS_PAT` từ biến môi trường Worker (`env.SMARTTHINGS_PAT`), gọi `POST https://api.smartthings.com/v1/devices/{deviceId}/commands` với lệnh `[{"component":"main","capability":"switch","command":"off"}]`.
   - Trả về trạng thái thành công/lỗi rõ ràng; nếu chưa cấu hình `SMARTTHINGS_PAT` thì trả về `{ simulated: true }` để không crash TV App.

Tạo đầy đủ `wrangler.toml`, giữ nguyên `.dev.vars.example` và kiểm tra build/typecheck không lỗi.
```

---

## Prompt 3 — Kết nối Supabase Realtime & Xây dựng Parent Web App (`/parent`)

```text
Tiếp tục Phase 3 theo `PRD.md` và schema trong `supabase/migrations/001_init.sql`:
Kết nối toàn bộ hệ thống với Supabase và hoàn thiện giao diện quản trị Phụ huynh (`/parent`).

Yêu cầu triển khai:
1. Tích hợp `@supabase/supabase-js` vào `apps/web/src/lib/supabase.ts` và kết nối `apps/web/src/lib/api.ts` tới Cloudflare Worker URL (`VITE_WORKER_URL`).
2. Nâng cấp `/tv`:
   - Thêm màn hình `TvPairing`: Nếu chưa có `household_id` trong `localStorage`, tự tạo 1 bản ghi `households` mới với `pairing_code` 6 số ngẫu nhiên, hiển thị mã lớn + mã QR (dùng thư viện nhẹ tạo SVG QR) trỏ tới `<origin>/parent?pair=<CODE>`.
   - Thay mock data bằng dữ liệu thật từ `whitelist_channels` + gọi `/api/feed` của Worker để lấy danh sách video mới nhất.
   - Hook `useWatchTimer`: Cứ mỗi 30 giây phát video, gọi RPC `increment_watch_time` lên Supabase. Tự động kích hoạt `SoftWarnOverlay` theo `soft_warn_interval_minutes` và `HardLockOverlay` khi chạm `daily_limit_minutes + bonus_minutes`.
   - Hook `useTvRealtime`: Lắng nghe Supabase Realtime trên `tv_commands`, `households`, `whitelist_channels`, `daily_usage`, `timetables`:
     * Nhận lệnh `message` -> hiển thị `MessageBanner` kèm âm thanh Web Audio API nhẹ (không cần file mp3).
     * Nhận lệnh `lock_now` -> bật ngay `HardLockOverlay`.
     * Nhận lệnh `add_bonus` / `unlock` -> cập nhật giờ và gỡ khóa.
     * Nhận lệnh `power_off` -> đếm ngược 5 giây và gọi `/api/tv-power`.
3. Xây dựng hoàn chỉnh `/parent` (giao diện mobile-first đẹp, sạch, thao tác 1 tay, tiếng Việt tự nhiên):
   - `ParentLogin`: Nhập mã ghép đôi 6 số (tự điền nếu có query `?pair=`) + nhập PIN 4 số.
   - `DashboardTab`: Thanh tiến độ thời gian đã xem hôm nay + video bé đang xem; nút cộng nhanh `+15p`, `+30p`, `Khóa TV ngay`, `Tắt TV`; khung gửi tin nhắn lên TV kèm 4 nút gửi nhanh (*"Đến giờ học bài rồi!"*, *"Ăn cơm thôi con!"*, *"Nghỉ mắt 10 phút nhé!"*, *"Đi ngủ thôi!"*).
   - `ChannelsTab`: Ô dán link kênh YouTube + chọn danh mục -> gọi `/api/resolve-channel` -> lưu vào `whitelist_channels`; danh sách kênh đã thêm có nút bật/tắt và xóa.
   - `SettingsTab`: Sửa hạn mức phút/ngày, chu kỳ nhắc nhở, đổi mã PIN 4 số, cấu hình SmartThings Device ID, và trình chỉnh sửa Thời khóa biểu (Tên trường, Tên lớp, ghi chú trực, các môn Sáng/Chiều từ Thứ 2 đến Thứ 7).

Đảm bảo `npm run build` thành công và liệt kê rõ các biến môi trường cần điền trong `.env`.
```

---

## Prompt 4 — Tối ưu hóa Tizen TV, Hoàn thiện `.wgt` & Checklist Kiểm thử

```text
Hoàn thiện Phase 4 cho việc chạy thực tế trên Samsung Tizen Smart TV:
1. Kiểm tra lại `apps/tizen-wrapper/config.xml` và `apps/tizen-wrapper/index.html`, bổ sung biểu tượng `icon.png` (512x512 đơn giản hoặc script tạo SVG->PNG) để sẵn sàng đóng gói `.wgt`.
2. Kiểm tra lại toàn bộ `apps/web/src/pages/tv/**` để xử lý các lỗi thường gặp trên trình duyệt Chromium cũ của Samsung Tizen (2020–2026):
   - Đảm bảo không dùng cú pháp CSS/JS quá mới chưa tương thích (cấu hình Vite `build.target: 'es2019'`).
   - Đảm bảo khi nhấn nút `Return` (`10009`) ở `TvHome`, không thoát app đột ngột mà hiện xác nhận hoặc yêu cầu PIN (tránh trẻ bấm Back thoát ra màn hình chính TV).
   - Tự động khôi phục focus về phần tử gần nhất khi đóng `SoftWarnOverlay`, `MessageBanner` hoặc quay về từ `TvPlayer`.
3. Chạy `npm run build` cho cả `apps/web` và `apps/worker`, xác nhận không có lỗi build hay TypeScript.
```
