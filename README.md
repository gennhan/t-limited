<div align="center">

<img src="apps/android-kiosk/app/src/main/res/drawable-xhdpi/tv_banner.png" alt="KidSafe TV Banner" width="360" />

# KidSafe TV

**Hệ sinh thái xem video an toàn (Whitelist) & giám sát thời gian xem TV dành cho gia đình**

*Kiểm soát 100% nội dung · Điều khiển từ xa qua 4G/5G · Kho học liệu nội bộ · Khóa Kiosk tự khởi động*

<p>
  <a href="https://github.com/gennhan/t-limited/actions/workflows/build-android-kiosk.yml">
    <img src="https://github.com/gennhan/t-limited/actions/workflows/build-android-kiosk.yml/badge.svg" alt="Build Android TV Kiosk APK" />
  </a>
  <img src="https://img.shields.io/badge/APK_Size-~85_KB-10b981?style=flat&logo=android&logoColor=white" alt="APK Size" />
  <img src="https://img.shields.io/badge/Usage-Family_Edition-0ea5e9?style=flat" alt="Family Edition" />
  <img src="https://img.shields.io/badge/Status-Production_Ready-22c55e?style=flat" alt="Production Ready" />
</p>

<p>
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat&logo=react&logoColor=black" alt="React 18" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-6-646CFF?style=flat&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=flat&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Cloudflare_Workers-Edge-F38020?style=flat&logo=cloudflare&logoColor=white" alt="Cloudflare Workers" />
  <img src="https://img.shields.io/badge/Supabase-Realtime-3ECF8E?style=flat&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Kotlin-Android_TV_Kiosk-7F52FF?style=flat&logo=kotlin&logoColor=white" alt="Kotlin Android TV" />
  <img src="https://img.shields.io/badge/Samsung-Tizen_OS-1428A0?style=flat&logo=samsung&logoColor=white" alt="Samsung Tizen" />
</p>

<p>
  <a href="#-tổng-quan">Tổng quan</a> •
  <a href="#-kiến-trúc-hệ-thống">Kiến trúc</a> •
  <a href="#-tính-năng-nổi-bật">Tính năng</a> •
  <a href="#-cấu-trúc-monorepo">Cấu trúc dự án</a> •
  <a href="#-khởi-chạy-nhanh">Khởi chạy nhanh</a> •
  <a href="#-triển-khai-lên-tv">Triển khai TV</a> •
  <a href="#-bảo-mật--vận-hành">Bảo mật</a>
</p>

</div>

---

> [!NOTE]
> **Mục đích sử dụng:** Dự án được thiết kế và tối ưu riêng cho nhu cầu kiểm soát nội dung xem TV trong gia đình (hỗ trợ đồng thời nhiều hộ gia đình độc lập với mã ghép đôi riêng). Toàn bộ thông tin bí mật, tên miền triển khai và khóa API được tách hoàn toàn khỏi mã nguồn công khai.

---

## 🎯 Tổng quan

**KidSafe TV** giải quyết triệt để vấn đề trẻ nhỏ tự do lướt YouTube Shorts, bị cuốn theo thuật toán đề xuất và xem TV quá giờ quy định. Hệ thống tách biệt hoàn toàn **màn hình xem trên TV** (`/tv`) và **trung tâm điều khiển phụ huynh trên điện thoại** (`/parent`), đồng bộ thời gian thực qua Internet (Wi-Fi / 4G / 5G).

| Trụ cột | Giải pháp triển khai |
| :--- | :--- |
| **Nội dung an toàn tuyệt đối** | Không có ô tìm kiếm, lọc sạch **YouTube Shorts**, chỉ hiển thị video từ các kênh YouTube **Whitelist** do phụ huynh duyệt và/hoặc kho video học tập nội bộ (**Little Fox Level 2–5** kèm phụ đề `CC`). |
| **Kỷ luật thời gian thông minh** | Chỉ tính giờ khi video đang thực sự phát. Tự động nhắc nhẹ (**màn hình xanh**), khóa cứng khi hết hạn mức hoặc đến **Khung giờ cấm xem / giờ ngủ** (**màn hình đỏ**), hiển thị đồng hồ và **Thời khóa biểu** hàng ngày. |
| **Quản trị từ xa 4G/5G** | Phụ huynh dùng điện thoại theo dõi bé đang xem gì, gửi tin nhắn tức thời kèm chuông lên TV, cộng thêm `+15p` / `+30p`, bật chế độ *"Chỉ xem Thư viện"*, khóa hoặc tắt TV từ bất kỳ đâu. |
| **Khóa Kiosk & Tự tắt TV** | Ứng dụng **Android TV Kiosk APK** (~85 KB, chứng chỉ 50 năm) biến TV Box giá rẻ thành máy KidSafe chuyên dụng: bật TV tự mở thẳng App, chặn phím Home/YouTube/Mic và tự tắt TV Samsung qua **HDMI-CEC (Anynet+)**. |

---

## 🏗 Kiến trúc hệ thống

```mermaid
flowchart LR
    subgraph FamilyTV["Màn hình TV (Phòng khách)"]
        Kiosk["Android TV Kiosk APK\n(hoặc Samsung Tizen .wgt)"]
        WebTV["Web App /tv\n(10-foot UI · D-Pad)"]
        Kiosk --> WebTV
    end

    subgraph ParentPhone["Điện thoại Phụ huynh (4G/5G)"]
        WebParent["Web PWA /parent\n(Mobile-first)"]
    end

    subgraph Cloud["Hạ tầng Cloud"]
        Pages["Cloudflare Pages\n(SPA Hosting)"]
        Worker["Cloudflare Worker\n(YouTube RSS · Anti-Shorts · SmartThings)"]
        Supa[("Supabase\nPostgreSQL · RPC · Realtime")]
    end

    subgraph HomeServer["Ubuntu Home Server (Tùy chọn)"]
        Media["Media Server\n(Little Fox MP4/SRT · LAN WS)"]
    end

    Pages -.->|"Tải UI HTTPS"| WebTV
    Pages -.->|"Tải UI HTTPS"| WebParent

    WebTV <-->|"Realtime lệnh & Heartbeat 30s"| Supa
    WebParent <-->|"Cấu hình · Nhắn tin · Khóa/Tắt"| Supa

    WebTV -->|"Lấy Feed sạch (Cache 15p)"| Worker
    WebParent -->|"Resolve Channel URL"| Worker

    WebTV -->|"HTTP Range Stream & VTT"| Media
    WebTV -.->|"Hết giờ -> sleepDevice() -> HDMI-CEC"| Kiosk
    Media -.->|"Tắt/Mở TV LAN (WSS 8002)"| FamilyTV
    Worker -.->|"SmartThings API (Fallback)"| FamilyTV
```

---

## ✨ Tính năng nổi bật

### 1. Giao diện TV 10-foot (`/tv`)
- **Điều hướng 100% bằng Remote TV (D-Pad):** Hỗ trợ đầy đủ Remote Android TV, Samsung SolarCell Remote (không có phím số cứng), Samsung Tizen (`keyCode 10009`) và bàn phím PC; viền focus vàng tương phản cao (`ring-4 ring-yellow-400`).
- **Trình phát YouTube chống đề xuất:** Tắt thanh điều khiển mặc định (`controls=0&disablekb=1`), chặn thao tác trỏ vào iframe và lập tức phủ Overlay toàn màn hình của ứng dụng khi `PAUSED` hoặc `ENDED` để che sạch video đề xuất của YouTube.
- **Kho Thư viện nội bộ (Little Fox Level 2–5):**
  - Duyệt 3 cấp trực quan (`Level → Bộ truyện → Tập`), lưu tiến độ từng tập và hiển thị kệ **"Xem tiếp gần đây"**.
  - Trình phát HTML5 native hỗ trợ tua `±15s`, tự chuyển tập sau 5 giây và tự động chuyển đổi phụ đề `.srt` sang `WebVTT` (`CC`).
  - Hỗ trợ chế độ **Chỉ xem Thư viện (Library-Only Mode)** — ẩn hoàn toàn YouTube Whitelist khi cần kiểm soát tuyệt đối.
- **Cảnh báo, Khóa cứng & Bảo vệ màn hình:**
  - `SoftWarnOverlay` (nền xanh dương): Nhắc nhẹ định kỳ, kèm thời khóa biểu, tự đóng sau 15 giây.
  - `HardLockOverlay` (nền đỏ): Khóa cứng khi hết hạn mức hoặc rơi vào **Khung giờ cấm xem**, đếm ngược 60 giây rồi tự tắt TV; chỉ mở gia hạn bằng `PinModal` bàn phím ảo 3×4.
  - Tự động quản lý Screen Saver / Wake-Lock: giữ sáng khi đang phát video, cho phép nghỉ tấm nền khi tạm dừng hoặc khóa cứng.
- **Tương thích trình duyệt TV đời cũ:** Build target `chrome85`, loại bỏ toàn bộ CSS/JS không tương thích trên Tizen 6.5 (Chromium 85) và Android TV WebView.

### 2. Bảng điều khiển Phụ huynh (`/parent`)
- **Ghép đôi siêu tốc:** Quét mã QR hoặc nhập mã ghép đôi 6 số + mã PIN 4 số; hỗ trợ ghép lại hộ gia đình có sẵn trực tiếp trên TV.
- **Giám sát & Ra lệnh Realtime (4G/5G):** Xem tiến độ thời gian đã dùng, tiêu đề video đang phát; cộng giờ nhanh `+15p` / `+30p`, gửi tin nhắn nhanh (*"Đến giờ học bài rồi!"*, *"Ăn cơm thôi con!"*, *"Nghỉ mắt 10 phút nhé!"*, *"Đi ngủ thôi!"*) kèm âm thanh Web Audio API, khóa TV ngay hoặc tắt TV từ xa.
- **Quản lý kênh & Thời khóa biểu:** Dán link YouTube bất kỳ (`@handle`, `/channel/...`, `/c/...`) để tự lấy avatar & Channel ID; biên tập Thời khóa biểu Thứ 2 – Thứ 7 (Sáng/Chiều, tên trường, lớp, ghi chú trực).
- **Hỗ trợ đa gia đình độc lập:** Mỗi gia đình có bản ghi riêng trên Supabase, có thể dùng chung kho video Little Fox thông qua **Viewer Token** (chỉ đọc, chặn `403` mọi lệnh điều khiển TV chủ nhà) và cấu hình SmartThings PAT riêng nếu cần.

### 3. So sánh 2 phương án cài đặt trên TV

| Tiêu chí | Android TV Kiosk APK (`apps/android-kiosk`) — **Khuyên dùng** | Samsung Tizen Wrapper (`apps/tizen-wrapper`) |
| :--- | :--- | :--- |
| **Thiết bị mục tiêu** | Android TV Box / Stick (Onn 4K, Xiaomi TV Stick 4K...) cắm cổng HDMI | Trực tiếp Smart TV Samsung (Tizen 5.5 – 8.0) |
| **Thời hạn cài đặt** | **Vĩnh viễn** (chứng chỉ Release 50 năm, không bao giờ hết hạn) | Hết hạn theo chứng chỉ Samsung Developer (30 ngày – 1 năm) |
| **Tự khởi động khi bật TV** | **Có 100%** (Home Launcher + `BOOT_COMPLETED` Receiver) | Hạn chế theo chính sách từng đời Tizen OS |
| **Khóa nút Home / YouTube / Mic** | **Khóa cứng** ở mức hệ điều hành (`Device Owner` + `LockTask Mode`) | Chỉ chặn nút Back trong app, không chặn được nút Home/YouTube trên Remote |
| **Tắt TV khi hết giờ** | **Tự tắt qua HDMI-CEC (`Anynet+`)** — không cần Ubuntu/SmartThings | Cần Ubuntu LAN WebSocket hoặc SmartThings PAT |
| **Dung lượng gói cài** | **~85 KB** (tự động build sẵn qua GitHub Actions) | Gói `.wgt` (~50 KB, cần cài Tizen Studio trên PC) |

---

## 📁 Cấu trúc Monorepo

```text
t-limited/
├── .github/
│   └── workflows/
│       └── build-android-kiosk.yml     # CI tự động biên dịch & ký APK 50 năm
├── apps/
│   ├── web/                            # Frontend React + TS + Vite + Tailwind (/tv & /parent)
│   │   ├── public/_redirects           # Quy tắc SPA fallback cho Cloudflare Pages
│   │   └── src/
│   │       ├── hooks/                  # useSpatialNav, useWatchTimer, useTvRealtime
│   │       ├── lib/                    # supabase, api, mediaApi, tizenKeys
│   │       └── pages/
│   │           ├── tv/                 # TvShell, TvPairing, TvHome, TvPlayer, TvLibrary, TvLocalPlayer, TvTimetable, overlays/
│   │           └── parent/             # ParentLayout, ParentLogin, DashboardTab, ChannelsTab, SettingsTab
│   ├── worker/                         # Cloudflare Worker Edge Proxy (RSS, Anti-Shorts, SmartThings)
│   ├── media-server/                   # Node.js + Express + WS server cho kho Little Fox & LAN TV Control
│   │   ├── scripts/audit-media.sh      # Kiểm tra & chuẩn hóa MP4 (H.264 + AAC + faststart)
│   │   ├── kidsafe-media.service       # Systemd unit chạy 24/24 trên Ubuntu Server
│   │   └── README_UBUNTU.md
│   ├── android-kiosk/                  # Android TV Kiosk Launcher thuần Kotlin (~85 KB APK)
│   │   ├── app/src/main/java/com/kidsafetv/kiosk/
│   │   │   ├── MainActivity.kt         # WebView Kiosk, chặn phím thoát, tự chờ Wi-Fi
│   │   │   ├── KioskJsBridge.kt        # Cầu nối window.KidSafeAndroid (sleepDevice, exitApp...)
│   │   │   ├── KioskDeviceAdminReceiver.kt
│   │   │   └── BootReceiver.kt
│   │   ├── scripts/                    # install-kiosk.ps1 (Windows) & install-kiosk.sh (Linux/macOS)
│   │   └── README_ANDROID_KIOSK.md
│   └── tizen-wrapper/                  # Gói .wgt cho Samsung Tizen Smart TV
├── scripts/                            # Script Node.js tạo icon 512x512 & Android TV banner 320x180
├── supabase/
│   └── migrations/                     # 001_init → 005_family_smartthings.sql
├── PRD.md                              # Đặc tả yêu cầu sản phẩm
├── PROJECT_STRUCTURE.md                # Thiết kế kiến trúc thư mục ban đầu
└── package.json                        # NPM Workspaces scripts
```

---

## 🚀 Khởi chạy nhanh

### 1. Yêu cầu môi trường

| Thành phần | Phiên bản / Công cụ | Ghi chú |
| :--- | :--- | :--- |
| **Runtime** | Node.js `>= 20`, npm `>= 10` | Quản lý toàn bộ monorepo qua npm workspaces |
| **Database** | [Supabase](https://supabase.com) (Free tier) | PostgreSQL + Realtime + RPC |
| **Edge / Hosting** | Cloudflare Pages & Workers (`wrangler`) | Miễn phí hạn mức gia đình |
| **Media Server** *(tùy chọn)* | Ubuntu Server + `ffmpeg` + `cloudflared` | Chỉ cần nếu dùng kho video Little Fox nội bộ |
| **Cài đặt TV Box** *(tùy chọn)* | `adb` (Android Platform-Tools) | Dùng 1 lần duy nhất để cài & khóa Kiosk APK |

### 2. Khởi tạo cơ sở dữ liệu Supabase

Mở **SQL Editor** trên dự án Supabase và chạy tuần tự 5 tệp migration sau:

| Thứ tự | Tệp Migration | Nội dung chính |
| :---: | :--- | :--- |
| `1` | [`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql) | Bảng `households`, `whitelist_channels`, `daily_usage`, `timetables`, `tv_commands`, RPC `increment_watch_time` và bật Realtime |
| `2` | [`supabase/migrations/002_local_library.sql`](supabase/migrations/002_local_library.sql) | Bổ sung `media_server_url`, `media_server_token`, `library_only_mode` |
| `3` | [`supabase/migrations/003_anon_grants.sql`](supabase/migrations/003_anon_grants.sql) | Cấp quyền thực thi tối thiểu cho role `anon` / `authenticated` trên schema `public` |
| `4` | [`supabase/migrations/004_quiet_hours.sql`](supabase/migrations/004_quiet_hours.sql) | Bổ sung tính năng Khung giờ cấm xem / giờ ngủ (`quiet_hours_enabled`, `quiet_start_time`, `quiet_end_time`) |
| `5` | [`supabase/migrations/005_family_smartthings.sql`](supabase/migrations/005_family_smartthings.sql) | Hỗ trợ lưu SmartThings PAT riêng theo từng hộ gia đình |

### 3. Cấu hình biến môi trường

Sao chép các tệp mẫu tương ứng và điền thông tin thực tế (tuyệt đối không commit các tệp `.env` / `.dev.vars`):

<details>
<summary><strong>Xem bảng chi tiết biến môi trường cho từng phân hệ</strong></summary>

#### `apps/web/.env` (từ `apps/web/.env.example`)
| Biến | Mô tả | Ví dụ |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | URL gốc dự án Supabase (không có `/rest/v1/`) | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Khóa Publishable / Anon Key của Supabase | `sb_publishable_...` |
| `VITE_WORKER_URL` | URL Cloudflare Worker Edge Proxy | `https://<worker-name>.workers.dev` |
| `VITE_WORKER_SECRET` | Chuỗi xác thực khớp với secret của Worker | `<random-32-chars>` |

#### `apps/worker/.dev.vars` (hoặc `wrangler secret put` khi deploy)
| Biến | Mô tả |
| :--- | :--- |
| `WORKER_SECRET` | Chuỗi bảo mật bảo vệ endpoint `POST /api/tv-power` |
| `SMARTTHINGS_PAT` | *(Tùy chọn)* Personal Access Token mặc định của SmartThings |

#### `apps/media-server/.env` (chạy trên Ubuntu Server)
| Biến | Mô tả |
| :--- | :--- |
| `PORT` | Cổng lắng nghe nội bộ (mặc định `3456`) |
| `MEDIA_ROOT` | Thư mục gốc chứa kho video (VD: `/srv/kidsafe-media`) |
| `MEDIA_TOKEN` | **Admin Token** — dùng cho TV chủ nhà (xem video + điều khiển tắt/mở TV LAN) |
| `MEDIA_VIEWER_TOKEN` | **Viewer Token** *(tùy chọn)* — cấp cho gia đình anh em (chỉ xem video, chặn `403` lệnh tắt/mở TV) |
| `SAMSUNG_TV_IP` | Địa chỉ IP LAN cố định của TV Samsung chủ nhà |
| `SAMSUNG_TV_TOKEN_FILE` | Đường dẫn lưu token ghép nối WebSocket TV (VD: `./.tv-token.json`) |
| `SAMSUNG_APP_ID` | Mã ứng dụng Tizen khi dùng lệnh mở app từ xa |

</details>

### 4. Chạy phát triển cục bộ & Build

```bash
# Cài đặt toàn bộ dependencies cho monorepo
npm install

# Chạy Frontend (/tv và /parent) ở chế độ dev
npm run dev:web

# Chạy Cloudflare Worker cục bộ (cổng 8787)
npm run dev:worker

# Build kiểm tra 0 lỗi TypeScript cho Web & Media Server
npm run build:web
npm run build:media
```

#### Phím tắt kiểm thử giao diện `/tv` trên máy tính

| Phím | Chức năng trên `/tv` |
| :---: | :--- |
| `↑` `↓` `←` `→` | Di chuyển vùng focus (D-Pad Spatial Navigation) |
| `Enter` | Chọn mục / Mở video / Xác nhận |
| `Esc` / `Backspace` | Quay lại (tương đương nút `Return` trên Remote TV) |
| `0` – `9` | Nhập nhanh mã PIN trên `PinModal` (mặc định `1234` ở chế độ mock) |
| `F2` | Kích hoạt thử **Cảnh báo nhắc nhẹ** (màn hình xanh) |
| `F3` | Kích hoạt thử **Khóa cứng hết giờ** (màn hình đỏ) |

---

## 📺 Triển khai lên TV

Dự án đã đóng gói đầy đủ tài liệu hướng dẫn từng bước và script tự động cho từng nền tảng:

| Thành phần | Tài liệu hướng dẫn chi tiết | Ghi chú triển khai |
| :--- | :--- | :--- |
| **Android TV Kiosk APK** *(Khuyên dùng)* | [`apps/android-kiosk/README_ANDROID_KIOSK.md`](apps/android-kiosk/README_ANDROID_KIOSK.md) | Tải sẵn `KidSafeTV-Kiosk.apk` từ tab **Actions** → chạy 1 lệnh `install-kiosk.ps1` hoặc `install-kiosk.sh` |
| **Ubuntu Media Server (Little Fox)** | [`apps/media-server/README_UBUNTU.md`](apps/media-server/README_UBUNTU.md) | Cài `systemd` service chạy 24/24, chuẩn hóa video với `audit-media.sh` và mở kết nối HTTPS qua Cloudflare Tunnel |
| **Samsung Tizen Wrapper (`.wgt`)** | [`apps/tizen-wrapper/README_TIZEN.md`](apps/tizen-wrapper/README_TIZEN.md) | Hướng dẫn đóng gói và cài trực tiếp `.wgt` lên TV Samsung |

---

## 🔐 Bảo mật & Vận hành

> [!IMPORTANT]
> Kho mã nguồn này được để ở chế độ **Public** để thuận tiện chạy GitHub Actions build APK miễn phí và triển khai đa thiết bị trong gia đình. Hãy luôn tuân thủ các nguyên tắc bảo mật sau:

- **Không bao giờ commit thông tin nhạy cảm:** Các tệp `.env`, `.dev.vars`, `*.keystore`, `*.jks`, `*.apk`, `.tv-token.json` đã được chặn trong [`.gitignore`](.gitignore).
- **Phân quyền Token khi chia sẻ nhiều gia đình:** Chỉ nhập `MEDIA_VIEWER_TOKEN` cho thiết bị ở nhà họ hàng — máy chủ Media Server tự động trả mã `403 Forbidden` nếu token này cố gọi API điều khiển TV nhà chính.
- **Cô lập trình duyệt Kiosk:** WebView trên Android TV chỉ cho phép khung chính tải đúng tên miền KidSafe TV, mọi đường dẫn thoát sang trình duyệt ngoài hoặc YouTube đều bị chặn cứng.
- **Thoát Kiosk an toàn bằng PIN:** Phụ huynh luôn có thể nhấn **Back** tại màn hình chính → nhập **PIN 4 số** → chọn thoát để mở **Cài đặt Android TV** (đổi Wi-Fi, chỉnh màn hình); nhấn **Home** sẽ lập tức khóa Kiosk trở lại.

---

## 📚 Tài liệu tham khảo nội bộ

- [`PRD.md`](PRD.md) — Tài liệu đặc tả yêu cầu sản phẩm chi tiết.
- [`PROJECT_STRUCTURE.md`](PROJECT_STRUCTURE.md) — Kiến trúc thư mục và phân tách module.
- [`.github/workflows/build-android-kiosk.yml`](.github/workflows/build-android-kiosk.yml) — Quy trình CI tự động build & ký Release APK thời hạn 50 năm.

---

<div align="center">
  <sub>Xây dựng cho gia đình với ❤️ · <strong>KidSafe TV</strong></sub>
</div>
