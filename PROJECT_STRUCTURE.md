# Cấu trúc thư mục dự án (Monorepo)

```text
kidsafe-tv/
├── README.md                           # Hướng dẫn khởi chạy nhanh
├── PRD.md                              # Đặc tả sản phẩm cho Antigravity đọc
├── PROMPTS.md                          # Chuỗi 4 Prompt triển khai trên Antigravity
├── PROJECT_STRUCTURE.md                # Sơ đồ cây thư mục mục tiêu
├── package.json                        # Root workspace scripts
├── .gitignore
├── supabase/
│   └── migrations/
│       └── 001_init.sql                # Schema DB + RPC + Realtime
└── apps/
    ├── web/                            # Frontend chung cho TV (/tv) và Phụ huynh (/parent)
    │   ├── .env.example
    │   └── src/
    │       ├── main.tsx
    │       ├── App.tsx                 # Router: /tv và /parent
    │       ├── lib/
    │       │   ├── supabase.ts         # Client Supabase
    │       │   ├── api.ts              # Gọi Cloudflare Worker Proxy
    │       │   └── tizenKeys.ts        # Chuẩn hóa phím Remote Samsung + PC
    │       ├── hooks/
    │       │   ├── useSpatialNav.ts    # Điều hướng Focus D-Pad theo lưới/hàng
    │       │   ├── useWatchTimer.ts    # Đếm giờ + Heartbeat 30s lên Supabase
    │       │   └── useTvRealtime.ts    # Lắng nghe lệnh & cấu hình Realtime
    │       └── pages/
    │           ├── tv/
    │           │   ├── TvShell.tsx         # Layout gốc + lắng nghe overlay toàn cục
    │           │   ├── TvPairing.tsx       # Màn hình mã 6 số + QR
    │           │   ├── TvHome.tsx          # Lưới kênh & video Whitelist
    │           │   ├── TvPlayer.tsx        # YouTube IFrame + Custom OSD + Anti-Rec Overlay
    │           │   ├── TvTimetable.tsx     # Màn hình đồng hồ + Thời khóa biểu
    │           │   └── overlays/
    │           │       ├── SoftWarnOverlay.tsx   # Màn hình xanh nhắc nhẹ
    │           │       ├── HardLockOverlay.tsx   # Màn hình đỏ khóa cứng + đếm ngược
    │           │       ├── MessageBanner.tsx     # Tin nhắn phụ huynh gửi lên
    │           │       └── PinModal.tsx          # Nhập mã PIN 4 số bằng Remote
    │           └── parent/
    │               ├── ParentLayout.tsx
    │               ├── ParentLogin.tsx     # Nhập mã ghép đôi + PIN
    │               ├── DashboardTab.tsx    # Xem giờ, nhắn lên TV, khóa/tắt nhanh
    │               ├── ChannelsTab.tsx     # Thêm/xóa kênh Whitelist
    │               └── SettingsTab.tsx     # Hạn mức giờ, Thời khóa biểu, PIN, SmartThings
    ├── worker/                         # Cloudflare Worker (YouTube RSS Proxy + SmartThings)
    │   ├── .dev.vars.example
    │   ├── wrangler.toml
    │   ├── package.json
    │   └── src/
    │       ├── index.ts                # Router: /api/resolve-channel, /api/feed, /api/tv-power
    │       ├── youtubeRss.ts           # Parse XML + lọc Shorts + Cache
    │       └── smartthings.ts          # Gọi SmartThings REST API tắt TV
    └── tizen-wrapper/                  # Gói .wgt cài 1 lần lên Samsung TV
        ├── config.xml                  # Khai báo quyền TV & phím cứng
        ├── index.html                  # Chuyển hướng tới URL web app HTTPS
        └── README_TIZEN.md             # Hướng dẫn bật Dev Mode & nạp .wgt lên TV Samsung
```
