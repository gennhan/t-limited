package com.kidsafetv.kiosk

import android.webkit.JavascriptInterface

/**
 * Cầu nối JavaScript <-> Android TV Native (gắn vào `window.KidSafeAndroid`).
 *
 * Khớp trực tiếp với `apps/web/src/lib/tizenKeys.ts`:
 * - `window.KidSafeAndroid.exitApp()`     : Thoát chế độ Kiosk mở Cài đặt Android TV (chỉ gọi sau khi nhập đúng PIN phụ huynh).
 * - `window.KidSafeAndroid.sleepDevice()` : Đưa TV Box về chế độ ngủ -> HDMI-CEC (Anynet+) tự tắt TV Samsung.
 * - `window.KidSafeAndroid.keepScreenOn(enable)` : Bật/tắt giữ sáng màn hình khi phát video hoặc khi nghỉ.
 * - `window.KidSafeAndroid.isKioskMode()` : Kiểm tra Box đang chạy LockTask / Device Owner hay không.
 * - `window.KidSafeAndroid.reloadApp()`   : Tải lại trang KidSafe TV gốc.
 */
class KioskJsBridge(
    private val activity: MainActivity,
) {

    @JavascriptInterface
    fun exitApp() {
        activity.runOnUiThread {
            activity.exitKioskToSettings()
        }
    }

    @JavascriptInterface
    fun sleepDevice() {
        activity.runOnUiThread {
            activity.sleepDeviceForCecPowerOff()
        }
    }

    @JavascriptInterface
    fun keepScreenOn(enable: Boolean) {
        activity.runOnUiThread {
            activity.setKeepScreenOn(enable)
        }
    }

    @JavascriptInterface
    fun isKioskMode(): Boolean {
        return activity.isLockTaskActiveOrPermitted()
    }

    @JavascriptInterface
    fun reloadApp() {
        activity.runOnUiThread {
            activity.reloadStartUrl()
        }
    }
}
