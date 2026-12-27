<#
.SYNOPSIS
    Cài đặt và khóa Kiosk ứng dụng KidSafe TV lên Android TV Box / Stick (Onn 4K, Xiaomi TV Stick 4K...) qua ADB Wi-Fi.

.EXAMPLE
    # Chế độ 1 (Khuyên dùng - Khóa sắt Device Owner: chặn Home/YouTube/Voice + HDMI-CEC tắt TV):
    .\install-kiosk.ps1 -TvIp 192.168.1.50 -ApkPath .\KidSafeTV-Kiosk.apk -Mode device-owner

.EXAMPLE
    # Chế độ 2 (Cài nhanh - Không cần xóa tài khoản Google: Home Launcher + HDMI-CEC tắt TV):
    .\install-kiosk.ps1 -TvIp 192.168.1.50 -ApkPath .\KidSafeTV-Kiosk.apk -Mode home-admin

.EXAMPLE
    # Gỡ Launcher mặc định để quay về giao diện Google TV / Android TV gốc:
    .\install-kiosk.ps1 -TvIp 192.168.1.50 -Mode restore-home
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$TvIp,

    [string]$ApkPath = ".\KidSafeTV-Kiosk.apk",

    [ValidateSet("device-owner", "home-admin", "restore-home")]
    [string]$Mode = "device-owner"
)

$ErrorActionPreference = "Stop"
$PackageName = "com.kidsafetv.kiosk"
$MainActivity = "$PackageName/.MainActivity"
$AdminReceiver = "$PackageName/.KioskDeviceAdminReceiver"
$Target = "${TvIp}:5555"

if (-not (Get-Command adb -ErrorAction SilentlyContinue)) {
    Write-Host "[LỖI] Chưa cài công cụ ADB (Android Platform-Tools) trên máy Windows này." -ForegroundColor Red
    Write-Host "Chạy lệnh sau trong PowerShell rồi mở lại cửa sổ terminal:" -ForegroundColor Yellow
    Write-Host "  winget install Google.PlatformTools" -ForegroundColor Cyan
    exit 1
}

Write-Host "==> 1. Kết nối ADB tới Android TV Box ($Target)..." -ForegroundColor Cyan
adb connect $Target
if ($LASTEXITCODE -ne 0) {
    Write-Host "[LỖI] Không kết nối được tới $Target. Kiểm tra Wi-Fi và bật USB Debugging trên Box." -ForegroundColor Red
    exit 1
}

Write-Host "    (Nếu trên màn hình TV hiện bảng 'Allow USB debugging?', hãy tick 'Always allow' rồi bấm OK bằng Remote)" -ForegroundColor Yellow
Start-Sleep -Seconds 2
adb -s $Target get-state | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "[LỖI] Thiết bị chưa bấm Cho phép (Allow) trên màn hình TV. Bấm Allow rồi chạy lại script." -ForegroundColor Red
    exit 1
}

if ($Mode -eq "restore-home") {
    Write-Host "==> Khôi phục giao diện Home gốc của Android TV..." -ForegroundColor Cyan
    adb -s $Target shell cmd package set-home-activity com.google.android.apps.tv.launcherx/.home.HomeActivity 2>$null
    if ($LASTEXITCODE -ne 0) {
        adb -s $Target shell cmd package set-home-activity com.google.android.tvlauncher/.MainActivity 2>$null
    }
    Write-Host "Hoàn tất! Nếu Box đang dùng Device Owner, hãy vào Cài đặt -> Đặt lại (Factory Reset) khi cần gỡ hoàn toàn." -ForegroundColor Green
    exit 0
}

if (-not (Test-Path $ApkPath)) {
    Write-Host "[LỖI] Không tìm thấy file APK tại: $ApkPath" -ForegroundColor Red
    Write-Host "Hãy tải KidSafeTV-Kiosk.apk từ tab GitHub Actions (Build Android TV Kiosk APK) và truyền -ApkPath đúng đường dẫn." -ForegroundColor Yellow
    exit 1
}

Write-Host "==> 2. Cài đặt file APK ($ApkPath)..." -ForegroundColor Cyan
adb -s $Target install -r -g $ApkPath
if ($LASTEXITCODE -ne 0) {
    Write-Host "[LỖI] Cài đặt APK thất bại." -ForegroundColor Red
    exit 1
}

Write-Host "==> 3. Đặt KidSafe TV làm Home Launcher mặc định (bật TV tự mở thẳng App)..." -ForegroundColor Cyan
adb -s $Target shell cmd package set-home-activity $MainActivity
if ($LASTEXITCODE -ne 0) {
    Write-Host "[CẢNH BÁO] Thiết bị không hỗ trợ cmd set-home-activity; sẽ cấu hình qua Device Owner." -ForegroundColor Yellow
}

if ($Mode -eq "device-owner") {
    Write-Host "==> 4. Kích hoạt khóa sắt Device Owner (chặn Home/YouTube/Voice + HDMI-CEC tắt TV)..." -ForegroundColor Cyan
    adb -s $Target shell dpm set-device-owner $AdminReceiver
    if ($LASTEXITCODE -ne 0) {
        Write-Host ""
        Write-Host "[LƯU Ý] Không kích hoạt được Device Owner vì Box vẫn đang đăng nhập tài khoản Google!" -ForegroundColor Yellow
        Write-Host "Cách xử lý (chỉ làm 1 lần duy nhất):" -ForegroundColor White
        Write-Host "  1. Trên TV Box vào Cài đặt -> Tài khoản & Đăng nhập -> Xóa tài khoản Google (KidSafe TV không cần CH Play)." -ForegroundColor White
        Write-Host "  2. Chạy lại đúng lệnh này." -ForegroundColor White
        Write-Host "Hoặc chạy chế độ cài nhanh (không cần xóa tài khoản Google):" -ForegroundColor White
        Write-Host "  .\install-kiosk.ps1 -TvIp $TvIp -ApkPath `"$ApkPath`" -Mode home-admin" -ForegroundColor Cyan
        exit 1
    }
} else {
    Write-Host "==> 4. Kích hoạt Device Admin (cho phép tắt TV qua HDMI-CEC, không cần xóa tài khoản Google)..." -ForegroundColor Cyan
    adb -s $Target shell dpm set-active-admin $AdminReceiver
}

Write-Host "==> 5. Khởi chạy KidSafe TV ngay bây giờ..." -ForegroundColor Cyan
adb -s $Target shell am start -n $MainActivity | Out-Null

Write-Host ""
Write-Host "HOÀN TẤT! KidSafe TV Kiosk đã được cài đặt vĩnh viễn trên $TvIp." -ForegroundColor Green
Write-Host "Nhớ bật HDMI-CEC (Anynet+) trên TV Samsung và trên Android TV Box để tự chuyển cổng & tắt TV đồng bộ." -ForegroundColor Yellow
