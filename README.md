# KidSafe TV — Bộ Tài Liệu Khởi Tạo Dự Án

Hệ thống xem video an toàn (Whitelist) và giám sát thời gian xem TV dành riêng cho **Samsung Smart TV (Tizen OS)** kết hợp trang quản trị phụ huynh trên điện thoại (**PWA**).

## Kiến trúc tổng quan
- **Frontend (`apps/web`)**: 1 ứng dụng React + TypeScript + Vite + Tailwind CSS chia 2 route:
  - `/tv`: Giao diện 10-foot cho trẻ điều khiển 100% bằng Remote Samsung (D-Pad).
  - `/parent`: Giao diện Mobile-first cho phụ huynh cấu hình từ xa.
- **Database & Realtime (`supabase/`)**: Supabase (PostgreSQL + Realtime + RPC).
- **Edge Proxy (`apps/worker`)**: Cloudflare Workers (trích xuất Channel ID, đọc YouTube RSS Feed miễn phí, lọc Shorts, gọi Samsung SmartThings API tắt TV).
- **Tizen Wrapper (`apps/tizen-wrapper`)**: Gói `.wgt` siêu nhẹ cài 1 lần vào Samsung TV, trỏ về URL web app HTTPS.

## Thứ tự khởi chạy nhanh (Quickstart)
1. **Khởi tạo Database Supabase:**
   - Tạo dự án miễn phí tại [supabase.com](https://supabase.com).
   - Mở **SQL Editor**, dán toàn bộ nội dung file `supabase/migrations/001_init.sql` và nhấn **Run**.
2. **Mở thư mục `kidsafe-tv/` trên Antigravity:**
   - Mở file `PROMPTS.md` và chạy tuần tự **Prompt 1 -> Prompt 2 -> Prompt 3 -> Prompt 4**.
   - Kiểm thử giao diện `/tv` trên trình duyệt PC bằng phím mũi tên, `Enter`, `Escape`, `F2` (test màn hình xanh), `F3` (test màn hình đỏ).
3. **Điền biến môi trường & Deploy:**
   - Tạo `apps/web/.env` từ `apps/web/.env.example`.
   - Tạo `apps/worker/.dev.vars` từ `apps/worker/.dev.vars.example`.
   - Deploy `apps/worker` lên Cloudflare Workers và `apps/web` lên Cloudflare Pages hoặc Netlify.
4. **Cài lên Samsung Smart TV:**
   - Test nhanh bằng trình duyệt Internet có sẵn trên TV Samsung qua URL `https://<domain>/tv`.
   - Làm theo hướng dẫn trong `apps/tizen-wrapper/README_TIZEN.md` để đóng gói `.wgt`, cài lên TV và khóa YouTube gốc bằng Samsung App Lock.
