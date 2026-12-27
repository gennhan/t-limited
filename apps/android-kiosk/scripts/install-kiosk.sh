#!/usr/bin/env bash
set -euo pipefail

# Cài đặt KidSafe TV Kiosk lên Android TV Box / Stick (Onn 4K, Xiaomi TV Stick 4K...) qua ADB Wi-Fi.
# Ví dụ:
#   ./install-kiosk.sh 192.168.1.50 ./KidSafeTV-Kiosk.apk device-owner
#   ./install-kiosk.sh 192.168.1.50 ./KidSafeTV-Kiosk.apk home-admin

TV_IP="${1:-}"
APK_PATH="${2:-./KidSafeTV-Kiosk.apk}"
MODE="${3:-device-owner}"

PACKAGE_NAME="com.kidsafetv.kiosk"
MAIN_ACTIVITY="${PACKAGE_NAME}/.MainActivity"
ADMIN_RECEIVER="${PACKAGE_NAME}/.KioskDeviceAdminReceiver"

if [ -z "$TV_IP" ]; then
  echo "Cách dùng: $0 <IP_ANDROID_BOX> [duong_dan_apk] [device-owner|home-admin|restore-home]"
  exit 1
fi

if ! command -v adb >/dev/null 2>&1; then
  echo "[LỖI] Chưa cài adb. Trên Ubuntu chạy: sudo apt update && sudo apt install -y android-tools-adb"
  exit 1
fi

TARGET="${TV_IP}:5555"

echo "==> 1. Kết nối ADB tới ${TARGET}..."
adb connect "$TARGET"
echo "    (Nếu TV hỏi 'Allow USB debugging?', bấm 'Always allow' -> OK trên Remote)"
sleep 2
adb -s "$TARGET" get-state >/dev/null

if [ "$MODE" = "restore-home" ]; then
  echo "==> Khôi phục Home Launcher gốc..."
  adb -s "$TARGET" shell cmd package set-home-activity com.google.android.apps.tv.launcherx/.home.HomeActivity 2>/dev/null \
    || adb -s "$TARGET" shell cmd package set-home-activity com.google.android.tvlauncher/.MainActivity 2>/dev/null \
    || true
  echo "Hoàn tất!"
  exit 0
fi

if [ ! -f "$APK_PATH" ]; then
  echo "[LỖI] Không tìm thấy file APK tại: ${APK_PATH}"
  exit 1
fi

echo "==> 2. Cài đặt APK (${APK_PATH})..."
adb -s "$TARGET" install -r -g "$APK_PATH"

echo "==> 3. Đặt KidSafe TV làm Home Launcher mặc định..."
adb -s "$TARGET" shell cmd package set-home-activity "$MAIN_ACTIVITY" || true

if [ "$MODE" = "device-owner" ]; then
  echo "==> 4. Kích hoạt khóa sắt Device Owner..."
  if ! adb -s "$TARGET" shell dpm set-device-owner "$ADMIN_RECEIVER"; then
    echo ""
    echo "[LƯU Ý] Box vẫn còn tài khoản Google! Vào Cài đặt -> Tài khoản -> Xóa tài khoản Google rồi chạy lại."
    echo "Hoặc chạy chế độ nhanh: $0 $TV_IP \"$APK_PATH\" home-admin"
    exit 1
  fi
else
  echo "==> 4. Kích hoạt Device Admin (HDMI-CEC tắt TV, giữ tài khoản Google)..."
  adb -s "$TARGET" shell dpm set-active-admin "$ADMIN_RECEIVER"
fi

echo "==> 5. Khởi chạy KidSafe TV..."
adb -s "$TARGET" shell am start -n "$MAIN_ACTIVITY" >/dev/null

echo ""
echo "HOÀN TẤT! KidSafe TV Kiosk đã sẵn sàng trên ${TV_IP}."
