package com.kidsafetv.kiosk

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.UserManager

/**
 * Device Admin / Device Owner receiver cho KidSafe TV Kiosk.
 *
 * Khi kích hoạt Device Owner qua ADB:
 *   adb shell dpm set-device-owner com.kidsafetv.kiosk/.KioskDeviceAdminReceiver
 *
 * Quyền này cho phép:
 * 1. Khóa ứng dụng trong LockTask Mode (chặn tuyệt đối nút Home, Recent Apps, Google Assistant, YouTube).
 * 2. Đặt KidSafe TV làm Home Launcher vĩnh viễn khi khởi động lại Box.
 * 3. Gọi `dpm.lockNow()` để đưa Android TV Box vào chế độ ngủ -> HDMI-CEC (Anynet+) tự tắt TV Samsung.
 */
class KioskDeviceAdminReceiver : DeviceAdminReceiver() {

    override fun onEnabled(context: Context, intent: Intent) {
        super.onEnabled(context, intent)
        configureKioskPolicies(context)
    }

    companion object {
        fun getComponentName(context: Context): ComponentName {
            return ComponentName(context.applicationContext, KioskDeviceAdminReceiver::class.java)
        }

        fun configureKioskPolicies(context: Context) {
            val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
                ?: return
            val admin = getComponentName(context)

            if (!dpm.isDeviceOwnerApp(context.packageName)) {
                return
            }

            try {
                dpm.setLockTaskPackages(admin, arrayOf(context.packageName))
            } catch (_: Throwable) {
                // Một số bản ROM TV không hỗ trợ đầy đủ LockTask
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                try {
                    dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_NONE)
                } catch (_: Throwable) {
                    // Bỏ qua nếu thiết bị giới hạn LockTask features
                }
            }

            try {
                val homeFilter = IntentFilter(Intent.ACTION_MAIN).apply {
                    addCategory(Intent.CATEGORY_HOME)
                    addCategory(Intent.CATEGORY_DEFAULT)
                }
                val launcherActivity = ComponentName(context.applicationContext, MainActivity::class.java)
                dpm.addPersistentPreferredActivity(admin, homeFilter, launcherActivity)
            } catch (_: Throwable) {
                // Fallback dùng `cmd package set-home-activity` qua ADB
            }

            // Áp dụng các hạn chế hệ thống chuẩn Android Kiosk khi đã cấp Device Owner
            val restrictions = arrayOf(
                UserManager.DISALLOW_SAFE_BOOT,
                UserManager.DISALLOW_ADD_USER,
                UserManager.DISALLOW_UNINSTALL_APPS,
                UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES,
            )
            for (restriction in restrictions) {
                try {
                    dpm.addUserRestriction(admin, restriction)
                } catch (_: Throwable) {
                    // Một số bản ROM TV không hỗ trợ từng cờ riêng lẻ
                }
            }
        }
    }
}
