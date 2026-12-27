package com.kidsafetv.kiosk

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Tự động mở thẳng KidSafe TV ngay khi Android TV Box vừa khởi động (BOOT_COMPLETED)
 * hoặc vừa được cập nhật phiên bản APK mới (MY_PACKAGE_REPLACED).
 */
class BootReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (
            action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_LOCKED_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            KioskDeviceAdminReceiver.configureKioskPolicies(context)

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP
                )
            }
            try {
                context.startActivity(launchIntent)
            } catch (_: Throwable) {
                // Android 10+ có thể chặn startActivity từ background nếu chưa set Home/DeviceOwner
            }
        }
    }
}
