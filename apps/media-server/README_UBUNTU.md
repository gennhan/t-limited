# KidSafe TV — Hướng dẫn triển khai Media Server trên Ubuntu Server

Dịch vụ `apps/media-server` chạy trực tiếp trên Ubuntu Server trong mạng LAN gia đình để:
1. Phát mượt kho video **Little Fox (Level 2 – Level 5)** sang TV Samsung Q60B 2022 (hỗ trợ HTTP Range `206 Partial Content` & tự động trích thumbnail bằng `ffmpeg`).
2. Gửi lệnh tắt nguồn `KEY_POWER` thẳng tới TV Samsung qua WebSocket LAN (`wss://<TV_IP>:8002`) — không cần phụ thuộc SmartThings Cloud.

---

## 1. Cấu trúc thư mục video chuẩn (`/srv/kidsafe-media`)

Sắp xếp chính xác 3 cấp `Level -> Bộ truyện -> Các tập (.mp4)`:

```text
/srv/kidsafe-media/
├── Level 2/
│   ├── Rocket Girl/
│   │   ├── cover.jpg                  # (Tùy chọn) ảnh bìa bộ truyện
│   │   ├── 01 Rocket Girl Arrives.mp4
│   │   └── 02 The Big Rescue.mp4
│   └── The Wishing Well/
│       └── 01 Episode 1.mp4
├── Level 3/
├── Level 4/
└── Level 5/
```

> Thư mục `.thumbs/` sẽ tự động được tạo bên trong `/srv/kidsafe-media` để lưu cache thumbnail vĩnh viễn và tự động bị bỏ qua khi quét thư viện.

---

## 2. Cài đặt môi trường trên Ubuntu Server

```bash
# Cài ffmpeg và Node.js 20+ (nếu chưa có)
sudo apt update
sudo apt install -y ffmpeg curl

# Tạo thư mục chứa media và cấp quyền cho user chạy dịch vụ
sudo mkdir -p /srv/kidsafe-media
sudo chown -R $USER:$USER /srv/kidsafe-media
```

### Build dịch vụ Media Server
Giả sử mã nguồn được đặt tại `/opt/kidsafe-tv`:

```bash
cd /opt/kidsafe-tv
npm install --workspace=apps/media-server
npm run build:media
```

### Tạo file cấu hình `.env`
```bash
cd /opt/kidsafe-tv/apps/media-server
cp .env.example .env
nano .env
```

Điền các thông số thực tế:
```env
PORT=3456
MEDIA_ROOT=/srv/kidsafe-media
MEDIA_TOKEN=tao-chuoi-admin-bang-openssl-rand-hex-24
# (Tùy chọn) Token chỉ xem Little Fox cấp cho nhà anh em — bị chặn 403 khi gọi lệnh tắt/mở TV chủ nhà
MEDIA_VIEWER_TOKEN=tao-chuoi-viewer-rieng-bang-openssl-rand-hex-24
SAMSUNG_TV_IP=192.168.1.100
SAMSUNG_TV_TOKEN_FILE=/opt/kidsafe-tv/apps/media-server/.tv-token.json
SAMSUNG_APP_ID=K1dS4f3TV1.KidSafeTV
```

> **Mẹo:** Nên đặt **DHCP Reservation (IP tĩnh)** trên router Wi-Fi cho địa chỉ MAC của Samsung Q60B để `SAMSUNG_TV_IP` không bao giờ bị đổi.

---

## 3. Kiểm tra & chuẩn hóa codec video cho Samsung Q60B (Tizen 6.5)

Samsung Q60B phát mượt nhất định dạng `MP4 (H.264 yuv420p + AAC + faststart)`. Chạy script kiểm tra:

```bash
chmod +x /opt/kidsafe-tv/apps/media-server/scripts/audit-media.sh

# Bước 1: Quét báo cáo
/opt/kidsafe-tv/apps/media-server/scripts/audit-media.sh /srv/kidsafe-media

# Bước 2: Tự động chuẩn hóa các file chưa đạt (nếu có)
/opt/kidsafe-tv/apps/media-server/scripts/audit-media.sh /srv/kidsafe-media --fix
```

---

## 4. Chạy 24/24 bằng `systemd` (Hỗ trợ Chế độ 1A: Google Drive 5TB `rclone mount`)

### (Tùy chọn — Chế độ 1A) Gắn kho 5TB Google Drive Read-Only vào `/srv/kidsafe-media`
Sau khi cài `rclone` + `fuse3` và tạo remote `gdrive` (dùng OAuth Client ID cá nhân đã bấm **Publish App** để không hết hạn 7 ngày):

```bash
sudo mkdir -p /srv/kidsafe-media /var/cache/rclone-kidsafe /var/cache/kidsafe-thumbs
sudo chown -R gennhan:gennhan /srv/kidsafe-media /var/cache/rclone-kidsafe /var/cache/kidsafe-thumbs
sudo sed -i 's/^#user_allow_other/user_allow_other/' /etc/fuse.conf

# Cài unit rclone tối ưu streaming (VFS cache 30G, chunk 8M, read-ahead 32M, tự làm ấm cây thư mục)
sudo cp /opt/kidsafe-tv/apps/media-server/rclone-kidsafe.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now rclone-kidsafe.service
```

> Trong `apps/media-server/.env`, nhớ đặt **`THUMBS_DIR=/var/cache/kidsafe-thumbs`** để ảnh thu nhỏ lưu trên SSD cục bộ, tương thích 100% với mount `--read-only`.

### Bật dịch vụ `kidsafe-media.service`

1. Kiểm tra lại `User=` và đường dẫn `WorkingDirectory=` trong file `kidsafe-media.service` (đã cấu hình sẵn `User=gennhan` và `After=rclone-kidsafe.service` để tự chạy đúng thứ tự sau khi mất điện).
2. Cài và bật dịch vụ:

```bash
sudo cp /opt/kidsafe-tv/apps/media-server/kidsafe-media.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now kidsafe-media.service

# Kiểm tra trạng thái & log
sudo systemctl status rclone-kidsafe.service kidsafe-media.service --no-pager
journalctl -u kidsafe-media.service -f
```

3. Đo kiểm nhanh hiệu năng (mục tiêu Library `< 50ms` warm, Stream TTFB `< 150ms` warm):
```bash
curl -s http://127.0.0.1:3456/api/health
curl -s -I -H "X-Media-Token: <TOKEN>" "http://127.0.0.1:3456/api/library" | grep -iE 'x-library-cache|x-response-time'
```

---

## 5. Ghép đôi quyền tắt TV qua mạng LAN lần đầu (Samsung Q60B)

1. Bật TV Samsung Q60B lên.
2. Vào **Cài đặt TV -> Tổng quát -> Trình quản lý thiết bị bên ngoài -> Trình quản lý kết nối thiết bị -> Thông báo truy cập** chọn **Chỉ lần đầu tiên**.
3. Gọi thử nút **"Test tắt TV qua LAN"** trên trang `/parent` (hoặc `curl -X POST -H "X-Media-Token: <TOKEN>" http://127.0.0.1:3456/api/tv/power-off`).
4. Màn hình TV hiện hộp thoại hỏi quyền cho **KidSafeTV** -> dùng SolarCell Remote bấm **Cho phép (Allow)**.
5. Media Server sẽ tự động lưu token vào `.tv-token.json` — từ lần thứ 2 trở đi TV sẽ tắt ngay lập tức mà không hỏi lại.

---

## 6. Mở HTTPS an toàn bằng Cloudflare Tunnel (`cloudflared`)

Vì trang web `/tv` và `/parent` chạy qua HTTPS, trình duyệt TV yêu cầu Media Server cũng phải có HTTPS. Dùng **Cloudflare Tunnel** (miễn phí, không cần mở port router):

1. Vào **Cloudflare Zero Trust -> Networks -> Tunnels** -> chọn Tunnel đang chạy trên Ubuntu Server -> tab **Public Hostname** -> **Add a public hostname**:
   - **Subdomain:** `media`
   - **Domain:** `nhanai-openclaw.xyz` (hoặc domain của bạn -> `https://media.nhanai-openclaw.xyz`)
   - **Service Type:** `HTTP`
   - **URL:** `127.0.0.1:3456`
2. Hoặc cấu hình trực tiếp trong `/etc/cloudflared/config.yml`:
   ```yaml
   ingress:
     - hostname: media.nhanai-openclaw.xyz
       service: http://127.0.0.1:3456
     - service: http_status:404
   ```
   Sau đó khởi động lại tunnel: `sudo systemctl restart cloudflared`.
3. Mở trang `/parent` trên điện thoại -> tab **Cài đặt** -> mục **Thư viện Video nội bộ & Điều khiển LAN**:
   - Điền **Media Server URL:** `https://media.nhanai-openclaw.xyz`
   - Điền **Media Token:** chuỗi `MEDIA_TOKEN` trong `.env`
   - Nhấn **"Kiểm tra kết nối"** -> thấy báo số Level thành công là hoàn tất!
