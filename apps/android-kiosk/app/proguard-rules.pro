# Giữ nguyên các phương thức JS Bridge gọi từ WebView (window.KidSafeAndroid.*)
-keep class com.kidsafetv.kiosk.KioskJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class com.kidsafetv.kiosk.KioskJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}

-keep public class com.kidsafetv.kiosk.KioskDeviceAdminReceiver
-keep public class com.kidsafetv.kiosk.BootReceiver
