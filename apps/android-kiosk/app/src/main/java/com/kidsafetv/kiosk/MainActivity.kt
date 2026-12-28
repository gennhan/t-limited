package com.kidsafetv.kiosk

import android.annotation.SuppressLint
import android.app.Activity
import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher

/**
 * Activity chính kiêm Home Launcher của KidSafe TV Kiosk cho Android TV / Google TV.
 *
 * Tối ưu cho thiết bị giá rẻ RAM 2GB (Onn 4K 2023, Xiaomi TV Stick 4K):
 * - Không dùng AppCompat/Material/Compose -> dung lượng APK ~1.5-2 MB, khởi động tức thì.
 * - Mở thẳng `https://t-limited.pages.dev/tv` ở chế độ toàn màn hình.
 * - Chặn nút Home, Voice Assistant, YouTube, Settings, App Switch.
 * - Chuyển tiếp nút Back của Remote TV vào sự kiện `Escape` của WebView để hộp thoại PIN Phụ huynh xử lý.
 * - Tự động chờ Wi-Fi khi Box vừa bật nguồn từ trạng thái tắt lạnh (cold boot) và tự tải lại khi có mạng.
 * - Đưa Box về chế độ ngủ (`DevicePolicyManager.lockNow()`) khi hết giờ hoặc nhận lệnh tắt TV từ xa -> kích hoạt HDMI-CEC tắt TV.
 */
class MainActivity : Activity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var fullscreenContainer: FrameLayout
    private lateinit var offlineOverlay: LinearLayout
    private lateinit var offlineStatusText: TextView
    private lateinit var retryButton: Button

    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null

    private val mainHandler = Handler(Looper.getMainLooper())
    private var hasMainFrameError = false
    private var isPausedForParentSettings = false
    private var networkCallbackRegistered = false
    private var backInvokedCallback: OnBackInvokedCallback? = null

    private val startUrl: String = BuildConfig.KIDSAFE_TV_URL
    private val allowedMainHost: String? by lazy {
        Uri.parse(startUrl).host?.lowercase()
    }

    private val autoRetryRunnable = Runnable {
        if (offlineOverlay.visibility == View.VISIBLE) {
            reloadStartUrl()
        }
    }

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            mainHandler.post {
                if (offlineOverlay.visibility == View.VISIBLE || hasMainFrameError) {
                    reloadStartUrl()
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        KioskDeviceAdminReceiver.configureKioskPolicies(this)
        setKeepScreenOn(true)

        buildLayout()
        configureWebView()
        registerBackHandler()
        registerNetworkWatcher()
        applyImmersiveMode()

        reloadStartUrl()
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        setIntent(intent)
        isPausedForParentSettings = false
        applyImmersiveMode()
        enterLockTaskIfPermitted()
        webView.requestFocus()
    }

    override fun onResume() {
        super.onResume()
        restoreNormalBrightness()
        applyImmersiveMode()
        webView.onResume()

        if (!isPausedForParentSettings) {
            enterLockTaskIfPermitted()
        }
        isPausedForParentSettings = false

        if (offlineOverlay.visibility == View.VISIBLE) {
            retryButton.requestFocus()
        } else {
            webView.requestFocus()
        }
    }

    override fun onPause() {
        super.onPause()
        webView.onPause()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            applyImmersiveMode()
            if (offlineOverlay.visibility == View.VISIBLE) {
                retryButton.requestFocus()
            } else {
                webView.requestFocus()
            }
        }
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(autoRetryRunnable)
        unregisterNetworkWatcher()
        unregisterBackHandler()
        hideCustomView()
        try {
            webView.removeJavascriptInterface("KidSafeAndroid")
            rootContainer.removeView(webView)
            webView.destroy()
        } catch (_: Throwable) {
            // Bỏ qua lỗi cleanup WebView khi process bị hủy
        }
        super.onDestroy()
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        // Không gọi super.onBackPressed() để ngăn trẻ thoát ra màn hình chính Android TV
        dispatchBackToWebView()
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val keyCode = event.keyCode

        // 1. Chặn cứng các phím thoát ra ngoài Kiosk (tìm kiếm giọng nói, trợ lý ảo, chuyển app, cài đặt)
        if (isBlockedEscapeKey(keyCode)) {
            return true
        }

        // 2. Nút Back / Escape trên Remote: chuyển thẳng vào JS của KidSafe TV (để mở hộp thoại PIN Phụ huynh)
        if (keyCode == KeyEvent.KEYCODE_BACK || keyCode == KeyEvent.KEYCODE_ESCAPE) {
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                dispatchBackToWebView()
            }
            return true
        }

        // 3. Nếu đang hiện màn hình chờ Wi-Fi, bấm OK/Enter sẽ thử kết nối lại ngay lập tức
        if (
            offlineOverlay.visibility == View.VISIBLE &&
            (keyCode == KeyEvent.KEYCODE_DPAD_CENTER ||
                keyCode == KeyEvent.KEYCODE_ENTER ||
                keyCode == KeyEvent.KEYCODE_NUMPAD_ENTER)
        ) {
            if (event.action == KeyEvent.ACTION_UP) {
                reloadStartUrl()
            }
            return true
        }

        return super.dispatchKeyEvent(event)
    }

    private fun isBlockedEscapeKey(keyCode: Int): Boolean {
        if (keyCode in KeyEvent.KEYCODE_BUTTON_1..KeyEvent.KEYCODE_BUTTON_16) {
            return true
        }
        return when (keyCode) {
            KeyEvent.KEYCODE_HOME,
            KeyEvent.KEYCODE_MENU,
            KeyEvent.KEYCODE_WINDOW,
            KeyEvent.KEYCODE_TV,
            KeyEvent.KEYCODE_SEARCH,
            KeyEvent.KEYCODE_ASSIST,
            KeyEvent.KEYCODE_VOICE_ASSIST,
            KeyEvent.KEYCODE_APP_SWITCH,
            KeyEvent.KEYCODE_GUIDE,
            KeyEvent.KEYCODE_INFO,
            KeyEvent.KEYCODE_NOTIFICATION,
            KeyEvent.KEYCODE_CHANNEL_UP,
            KeyEvent.KEYCODE_CHANNEL_DOWN,
            KeyEvent.KEYCODE_LAST_CHANNEL,
            KeyEvent.KEYCODE_TV_INPUT,
            KeyEvent.KEYCODE_AVR_INPUT,
            KeyEvent.KEYCODE_STB_INPUT,
            KeyEvent.KEYCODE_DVR,
            KeyEvent.KEYCODE_TV_DATA_SERVICE,
            KeyEvent.KEYCODE_TV_CONTENTS_MENU,
            KeyEvent.KEYCODE_MEDIA_TOP_MENU,
            KeyEvent.KEYCODE_PROG_RED,
            KeyEvent.KEYCODE_PROG_GREEN,
            KeyEvent.KEYCODE_PROG_YELLOW,
            KeyEvent.KEYCODE_PROG_BLUE,
            KeyEvent.KEYCODE_BOOKMARK,
            KeyEvent.KEYCODE_EXPLORER,
            KeyEvent.KEYCODE_SETTINGS,
            KeyEvent.KEYCODE_ALL_APPS -> true
            else -> false
        }
    }

    private fun dispatchBackToWebView() {
        if (customView != null) {
            hideCustomView()
            return
        }
        if (offlineOverlay.visibility == View.VISIBLE) {
            return
        }
        val js = """
            (function() {
              try {
                var ev = new KeyboardEvent('keydown', {
                  key: 'Escape',
                  code: 'Escape',
                  keyCode: 27,
                  which: 27,
                  bubbles: true,
                  cancelable: true
                });
                window.dispatchEvent(ev);
              } catch (e) {}
            })();
        """.trimIndent()
        webView.evaluateJavascript(js, null)
    }

    private fun buildLayout() {
        val darkBg = Color.parseColor("#0b1220")

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(darkBg)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        webView = WebView(this).apply {
            setBackgroundColor(darkBg)
            isFocusable = true
            isFocusableInTouchMode = true
            isLongClickable = false
            isHapticFeedbackEnabled = false
            setOnLongClickListener { true }
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        fullscreenContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        offlineOverlay = buildOfflineOverlay()

        rootContainer.addView(webView)
        rootContainer.addView(fullscreenContainer)
        rootContainer.addView(offlineOverlay)

        setContentView(rootContainer)
    }

    private fun buildOfflineOverlay(): LinearLayout {
        val density = resources.displayMetrics.density
        fun dp(value: Int): Int = (value * density).toInt()

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#0b1220"))
            setPadding(dp(48), dp(36), dp(48), dp(36))
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        val titleView = TextView(this).apply {
            text = "KidSafe TV"
            setTextColor(Color.parseColor("#38bdf8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 34f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }

        offlineStatusText = TextView(this).apply {
            text = "Đang chờ kết nối Wi-Fi...\nỨng dụng sẽ tự động mở lại ngay khi có mạng."
            setTextColor(Color.parseColor("#e2e8f0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            gravity = Gravity.CENTER
            setPadding(0, dp(20), 0, dp(28))
        }

        val focusedBg = GradientDrawable().apply {
            setColor(Color.parseColor("#1e293b"))
            cornerRadius = dp(14).toFloat()
            setStroke(dp(4), Color.parseColor("#facc15"))
        }
        val normalBg = GradientDrawable().apply {
            setColor(Color.parseColor("#1e293b"))
            cornerRadius = dp(14).toFloat()
            setStroke(dp(2), Color.parseColor("#475569"))
        }
        val buttonBg = StateListDrawable().apply {
            addState(intArrayOf(android.R.attr.state_focused), focusedBg)
            addState(intArrayOf(), normalBg)
        }

        retryButton = Button(this).apply {
            text = "Thử kết nối lại ngay (OK)"
            isAllCaps = false
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            typeface = Typeface.DEFAULT_BOLD
            background = buttonBg
            setPadding(dp(28), dp(14), dp(28), dp(14))
            isFocusable = true
            isFocusableInTouchMode = true
            setOnClickListener {
                reloadStartUrl()
            }
        }

        container.addView(titleView)
        container.addView(offlineStatusText)
        container.addView(retryButton)
        return container
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.setSupportZoom(false)
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.setSupportMultipleWindows(true)
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.allowFileAccess = false
        settings.allowContentAccess = false

        // Loại bỏ đánh dấu `; wv)` để YouTube IFrame Player API chạy ổn định như trình duyệt chuẩn
        val defaultUa = settings.userAgentString ?: ""
        if (defaultUa.contains("; wv)")) {
            settings.userAgentString = defaultUa.replace("; wv)", ")")
        }

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        webView.addJavascriptInterface(KioskJsBridge(this), "KidSafeAndroid")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?,
            ): Boolean {
                val targetUri = request?.url ?: return true
                val scheme = targetUri.scheme?.lowercase() ?: return true

                // Chặn mọi scheme ngoài http/https (intent://, vnd.youtube://, market://...) kể cả trong sub-frame
                if (scheme != "http" && scheme != "https") {
                    return true
                }

                // Cho phép sub-frame http/https (YouTube IFrame Player, API, stream video) tải bình thường
                if (!request.isForMainFrame) {
                    return false
                }

                val host = targetUri.host?.lowercase() ?: return true
                val path = targetUri.path?.lowercase() ?: "/"

                // Không cho phép mở giao diện quản trị Phụ huynh (/parent) ngay trên TV Box
                if (path.startsWith("/parent")) {
                    return true
                }

                // Chỉ cho phép trang chính ở đúng tên miền KidSafe TV
                val mainHost = allowedMainHost
                if (mainHost != null && (host == mainHost || host.endsWith(".$mainHost"))) {
                    return false
                }
                return true
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                super.onPageStarted(view, url, favicon)
                hasMainFrameError = false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!hasMainFrameError) {
                    hideOfflineOverlay()
                    webView.requestFocus()
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?,
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    hasMainFrameError = true
                    val desc = error?.description?.toString()?.takeIf { it.isNotBlank() }
                        ?: "Không có kết nối Internet"
                    showOfflineOverlay(
                        "Đang chờ kết nối Wi-Fi... ($desc)\nỨng dụng sẽ tự động thử lại sau 3 giây.",
                    )
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: android.os.Message?,
            ): Boolean {
                // Chặn toàn bộ cửa sổ popup / target="_blank" từ iframe
                return false
            }

            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (view == null) return
                if (customView != null) {
                    callback?.onCustomViewHidden()
                    return
                }
                customView = view
                customViewCallback = callback
                fullscreenContainer.removeAllViews()
                fullscreenContainer.addView(
                    view,
                    FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    ),
                )
                fullscreenContainer.visibility = View.VISIBLE
                webView.visibility = View.GONE
                applyImmersiveMode()
            }

            override fun onHideCustomView() {
                hideCustomView()
            }
        }
    }

    private fun hideCustomView() {
        val current = customView ?: return
        fullscreenContainer.removeView(current)
        fullscreenContainer.visibility = View.GONE
        webView.visibility = View.VISIBLE
        customView = null
        try {
            customViewCallback?.onCustomViewHidden()
        } catch (_: Throwable) {
            // Bỏ qua
        }
        customViewCallback = null
        applyImmersiveMode()
        webView.requestFocus()
    }

    fun reloadStartUrl() {
        mainHandler.removeCallbacks(autoRetryRunnable)
        hasMainFrameError = false
        webView.loadUrl(startUrl)
    }

    private fun showOfflineOverlay(message: String) {
        offlineStatusText.text = message
        offlineOverlay.visibility = View.VISIBLE
        retryButton.requestFocus()
        mainHandler.removeCallbacks(autoRetryRunnable)
        mainHandler.postDelayed(autoRetryRunnable, 3000L)
    }

    private fun hideOfflineOverlay() {
        mainHandler.removeCallbacks(autoRetryRunnable)
        if (offlineOverlay.visibility != View.GONE) {
            offlineOverlay.visibility = View.GONE
        }
    }

    fun setKeepScreenOn(enable: Boolean) {
        if (enable) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    private fun restoreNormalBrightness() {
        val lp = window.attributes
        if (lp.screenBrightness != WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE) {
            lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
            window.attributes = lp
        }
    }

    /**
     * Gọi từ JS `window.KidSafeAndroid.exitApp()` sau khi phụ huynh đã xác thực mã PIN 4 số.
     * Nhả LockTask Mode và mở Cài đặt Android TV (Wi-Fi, Ứng dụng, Hiển thị...).
     * Khi phụ huynh bấm Home hoặc quay lại, KidSafe TV tự động khóa lại bình thường.
     */
    fun exitKioskToSettings() {
        isPausedForParentSettings = true
        try {
            stopLockTask()
        } catch (_: Throwable) {
            // Không đang trong LockTask Mode
        }

        val settingsIntent = Intent(Settings.ACTION_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            startActivity(settingsIntent)
        } catch (_: Throwable) {
            try {
                startActivity(
                    Intent(Settings.ACTION_WIFI_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                )
            } catch (_: Throwable) {
                finish()
            }
        }
    }

    /**
     * Gọi từ JS `window.KidSafeAndroid.sleepDevice()` khi hết giờ xem hoặc phụ huynh bấm "Tắt TV" từ xa.
     * Đưa Android TV Box vào chế độ ngủ (`dpm.lockNow()`) -> HDMI-CEC (Anynet+) tự tắt TV Samsung.
     */
    fun sleepDeviceForCecPowerOff() {
        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
        val admin = KioskDeviceAdminReceiver.getComponentName(this)

        if (dpm != null && dpm.isAdminActive(admin)) {
            try {
                dpm.lockNow()
                return
            } catch (_: Throwable) {
                // Fallback bên dưới nếu ROM thiết bị chặn lockNow()
            }
        }

        // Fallback mềm nếu chưa cấp quyền Device Admin / Device Owner:
        // Tắt giữ sáng màn hình và giảm độ sáng tối thiểu để Box tự vào chế độ ngủ hệ thống.
        setKeepScreenOn(false)
        val lp = window.attributes
        lp.screenBrightness = 0.01f
        window.attributes = lp
    }

    fun isLockTaskActiveOrPermitted(): Boolean {
        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
        if (dpm != null && dpm.isLockTaskPermitted(packageName)) {
            return true
        }
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        return am != null && am.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
    }

    private fun enterLockTaskIfPermitted() {
        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager ?: return
        if (!dpm.isLockTaskPermitted(packageName)) {
            return
        }
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        if (am != null && am.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE) {
            return
        }
        try {
            startLockTask()
        } catch (_: Throwable) {
            // Bỏ qua nếu Activity chưa sẵn sàng vào LockTask
        }
    }

    private fun applyImmersiveMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let { controller ->
                controller.hide(
                    WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars(),
                )
                controller.systemBarsBehavior =
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                )
        }
    }

    private fun registerBackHandler() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val callback = OnBackInvokedCallback {
                dispatchBackToWebView()
            }
            backInvokedCallback = callback
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                callback,
            )
        }
    }

    private fun unregisterBackHandler() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backInvokedCallback?.let { cb ->
                try {
                    onBackInvokedDispatcher.unregisterOnBackInvokedCallback(cb)
                } catch (_: Throwable) {
                    // Bỏ qua
                }
            }
            backInvokedCallback = null
        }
    }

    private fun registerNetworkWatcher() {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
        try {
            cm.registerDefaultNetworkCallback(networkCallback)
            networkCallbackRegistered = true
        } catch (_: Throwable) {
            networkCallbackRegistered = false
        }
    }

    private fun unregisterNetworkWatcher() {
        if (!networkCallbackRegistered) return
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
        try {
            cm.unregisterNetworkCallback(networkCallback)
        } catch (_: Throwable) {
            // Bỏ qua
        }
        networkCallbackRegistered = false
    }
}
