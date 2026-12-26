package com.tactile.kiosk

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Intent
import android.content.SharedPreferences
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var statusOverlay: LinearLayout
    private lateinit var statusText: TextView
    private lateinit var prefs: SharedPreferences
    private val handler = Handler(Looper.getMainLooper())

    private var cornerTapCount = 0
    private var lastTapTime = 0L
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private val filePickerLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback ?: return@registerForActivityResult
        filePathCallback = null
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        callback.onReceiveValue(uris)
    }
    private var connecting = false
    private var retryRunnable: Runnable? = null
    private var healthRunnable: Runnable? = null
    private var currentHostUrl: String? = null
    private var healthFailCount = 0
    private var checkingHealth = false
    private var isResumed = false

    companion object {
        private const val PREFS_NAME = "tactile_kiosk_prefs"
        private const val KEY_PIN = "admin_pin"
        private const val KEY_CUSTOM_URL = "custom_url"
        private const val DEFAULT_PIN = "000000"
        private const val USB_HOST_URL = "http://127.0.0.1:3000"
        private const val WIFI_HOST_URL = "http://192.168.1.2:3000"
        private const val KEY_LAST_FOUND_URL = "last_found_url"
    }

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        applyImmersiveMode()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // Intentionally blocked in kiosk mode
            }
        })

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#05060A"))
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#05060A"))
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                useWideViewPort = true
                loadWithOverviewMode = false
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                cacheMode = WebSettings.LOAD_DEFAULT
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            }
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
            }
            addJavascriptInterface(TactileKioskBridge(), "TactileKiosk")

            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    if (url != null && url != "about:blank") {
                        statusOverlay.visibility = View.GONE
                    }
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    super.onReceivedError(view, request, error)
                    if (request?.isForMainFrame == true) {
                        showWaitingAndRetry()
                    }
                }

                override fun onRenderProcessGone(
                    view: WebView?,
                    detail: android.webkit.RenderProcessGoneDetail?
                ): Boolean {
                    connectToPcHost()
                    return true
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    this@MainActivity.filePathCallback = filePathCallback
                    return try {
                        val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                        }
                        filePickerLauncher.launch(intent)
                        true
                    } catch (_: Exception) {
                        this@MainActivity.filePathCallback = null
                        false
                    }
                }
            }
        }

        root.addView(
            webView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        statusOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#05060A"))
        }
        val title = TextView(this).apply {
            text = "TACTILE"
            textSize = 22f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
        }
        statusText = TextView(this).apply {
            text = "Connecting to PC host..."
            textSize = 14f
            setTextColor(Color.parseColor("#46D4BB"))
            gravity = Gravity.CENTER
            setPadding(0, 20, 0, 0)
        }
        val density = resources.displayMetrics.density
        val reconnectBtn = Button(this).apply {
            text = "Reconnect Now"
            setTextColor(Color.parseColor("#071C18"))
            setBackgroundColor(Color.parseColor("#46D4BB"))
            setPadding((24 * density).toInt(), (10 * density).toInt(), (24 * density).toInt(), (10 * density).toInt())
            setOnClickListener {
                retryRunnable?.let { handler.removeCallbacks(it) }
                connectToPcHost()
            }
        }
        statusOverlay.addView(title)
        statusOverlay.addView(statusText)
        statusOverlay.addView(reconnectBtn, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply {
            topMargin = (20 * density).toInt()
        })
        root.addView(
            statusOverlay,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        // Hidden bottom-right hotspot: tap 7 times within 3 seconds to trigger complex exit
        val hotspotSize = (56 * density).toInt()
        val exitHotspot = View(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener {
                val now = System.currentTimeMillis()
                if (now - lastTapTime > 3000L) {
                    cornerTapCount = 0
                }
                lastTapTime = now
                cornerTapCount++
                if (cornerTapCount >= 7) {
                    cornerTapCount = 0
                    showUnlockChallengeDialog()
                }
            }
        }
        root.addView(
            exitHotspot,
            FrameLayout.LayoutParams(hotspotSize, hotspotSize, Gravity.BOTTOM or Gravity.END)
        )

        setContentView(root)
        connectToPcHost()
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (statusOverlay.visibility == View.VISIBLE || currentHostUrl == null || webView.url.isNullOrBlank()) {
            connectToPcHost()
        }
    }

    override fun onStart() {
        super.onStart()
        if (statusOverlay.visibility == View.VISIBLE || currentHostUrl == null || webView.url.isNullOrBlank()) {
            connectToPcHost()
        }
    }

    override fun onResume() {
        super.onResume()
        isResumed = true
        applyImmersiveMode()
        if (statusOverlay.visibility == View.VISIBLE || currentHostUrl == null || webView.url.isNullOrBlank()) {
            connectToPcHost()
        }
        startHealthWatchdog(immediate = true)
    }

    override fun onPause() {
        super.onPause()
        isResumed = false
        healthRunnable?.let { handler.removeCallbacks(it) }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) applyImmersiveMode()
    }

    override fun onDestroy() {
        super.onDestroy()
        retryRunnable?.let { handler.removeCallbacks(it) }
        healthRunnable?.let { handler.removeCallbacks(it) }
    }

    private fun startHealthWatchdog(immediate: Boolean = false) {
        healthRunnable?.let { handler.removeCallbacks(it) }
        val r = object : Runnable {
            override fun run() {
                if (!isResumed) return
                checkHostHealth()
                handler.postDelayed(this, 4000L)
            }
        }
        healthRunnable = r
        handler.postDelayed(r, if (immediate) 250L else 4000L)
    }

    private fun checkHostHealth() {
        if (connecting || checkingHealth || statusOverlay.visibility == View.VISIBLE) return
        val host = currentHostUrl ?: return
        checkingHealth = true
        Thread {
            var ok = false
            try {
                val conn = URL("$host/api/version").openConnection() as HttpURLConnection
                conn.connectTimeout = 1500
                conn.readTimeout = 1500
                conn.requestMethod = "GET"
                ok = conn.responseCode in 200..399 || conn.responseCode == 401
                conn.disconnect()
            } catch (_: Exception) {
                ok = false
            }
            handler.post {
                checkingHealth = false
                if (ok) {
                    healthFailCount = 0
                } else {
                    healthFailCount++
                    if (healthFailCount >= 2 && !connecting) {
                        healthFailCount = 0
                        connectToPcHost()
                    }
                }
            }
        }.start()
    }

    private fun applyImmersiveMode() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }

    private fun getHostCandidates(): List<String> {
        val custom = prefs.getString(KEY_CUSTOM_URL, "")?.trim().orEmpty()
        if (custom.isNotEmpty()) {
            return listOf(custom.trimEnd('/'))
        }
        val list = linkedSetOf(USB_HOST_URL, WIFI_HOST_URL)
        val last = prefs.getString(KEY_LAST_FOUND_URL, "")?.trim().orEmpty()
        if (last.isNotEmpty()) list.add(last.trimEnd('/'))
        return list.toList()
    }

    private fun probeUrl(url: String, timeoutMs: Int): Boolean {
        return try {
            val conn = URL("$url/api/version").openConnection() as HttpURLConnection
            conn.connectTimeout = timeoutMs
            conn.readTimeout = timeoutMs
            conn.requestMethod = "GET"
            val ok = conn.responseCode in 200..399 || conn.responseCode == 401
            conn.disconnect()
            ok
        } catch (_: Exception) {
            false
        }
    }

    private fun discoverLanHost(): String? {
        val prefixes = linkedSetOf<String>()
        try {
            val ifaces = java.net.NetworkInterface.getNetworkInterfaces()
            while (ifaces.hasMoreElements()) {
                val iface = ifaces.nextElement()
                if (!iface.isUp || iface.isLoopback) continue
                val addrs = iface.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (addr is java.net.Inet4Address && !addr.isLoopbackAddress) {
                        val parts = addr.hostAddress?.split('.') ?: continue
                        if (parts.size == 4) {
                            prefixes.add("${parts[0]}.${parts[1]}.${parts[2]}")
                        }
                    }
                }
            }
        } catch (_: Exception) {}
        if (prefixes.isEmpty()) prefixes.add("192.168.1")

        val found = java.util.concurrent.atomic.AtomicReference<String?>(null)
        val pool = java.util.concurrent.Executors.newFixedThreadPool(32)
        for (prefix in prefixes) {
            val futures = (1..254).map { host ->
                pool.submit {
                    if (found.get() != null) return@submit
                    val candidate = "http://$prefix.$host:3000"
                    if (probeUrl(candidate, 350)) {
                        found.compareAndSet(null, candidate)
                    }
                }
            }
            for (f in futures) {
                try { f.get() } catch (_: Exception) {}
                if (found.get() != null) break
            }
            if (found.get() != null) break
        }
        pool.shutdownNow()
        return found.get()
    }

    private fun probeCandidatesParallel(candidates: List<String>, timeoutMs: Int): String? {
        if (candidates.isEmpty()) return null
        val found = java.util.concurrent.atomic.AtomicReference<String?>(null)
        val latch = java.util.concurrent.CountDownLatch(candidates.size)
        val pool = java.util.concurrent.Executors.newFixedThreadPool(candidates.size.coerceAtMost(6))
        for (url in candidates) {
            pool.submit {
                try {
                    if (found.get() == null && probeUrl(url, timeoutMs)) {
                        found.compareAndSet(null, url)
                        while (latch.count > 0) latch.countDown()
                    }
                } finally {
                    latch.countDown()
                }
            }
        }
        try {
            latch.await((timeoutMs + 250).toLong(), java.util.concurrent.TimeUnit.MILLISECONDS)
        } catch (_: InterruptedException) {}
        pool.shutdownNow()
        return found.get()
    }

    private fun connectToPcHost() {
        if (connecting) return
        retryRunnable?.let { handler.removeCallbacks(it) }
        connecting = true
        statusOverlay.visibility = View.VISIBLE
        statusText.text = "Connecting to PC host..."

        Thread {
            val candidates = getHostCandidates()
            var reachableUrl: String? = probeCandidatesParallel(candidates, 1200)
            if (reachableUrl == null && prefs.getString(KEY_CUSTOM_URL, "")?.trim().isNullOrEmpty()) {
                handler.post { statusText.text = "Scanning local network for TACTILE..." }
                reachableUrl = discoverLanHost()
            }

            handler.post {
                connecting = false
                if (reachableUrl != null) {
                    currentHostUrl = reachableUrl
                    prefs.edit().putString(KEY_LAST_FOUND_URL, reachableUrl).apply()
                    healthFailCount = 0
                    webView.clearCache(true)
                    webView.loadUrl(reachableUrl)
                } else {
                    showWaitingAndRetry()
                }
            }
        }.start()
    }

    private fun showWaitingAndRetry() {
        statusOverlay.visibility = View.VISIBLE
        val hosts = getHostCandidates().joinToString(" or ")
        statusText.text = "Waiting for PC host ($hosts)... Retrying"
        retryRunnable?.let { handler.removeCallbacks(it) }
        val r = Runnable { connectToPcHost() }
        retryRunnable = r
        handler.postDelayed(r, 2000L)
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun showUnlockChallengeDialog() {
        val currentPin = prefs.getString(KEY_PIN, DEFAULT_PIN) ?: DEFAULT_PIN
        val density = resources.displayMetrics.density
        val pad = (20 * density).toInt()

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
            setBackgroundColor(Color.parseColor("#121317"))
        }

        val title = TextView(this).apply {
            text = "Kiosk Security Check"
            textSize = 18f
            setTextColor(Color.WHITE)
        }
        val subtitle = TextView(this).apply {
            text = "Enter PIN and hold Unlock for 3 seconds to access exit controls."
            textSize = 13f
            setTextColor(Color.parseColor("#9AA0A8"))
            setPadding(0, (6 * density).toInt(), 0, (14 * density).toInt())
        }

        val pinInput = EditText(this).apply {
            hint = "6-digit PIN"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
            setTextColor(Color.WHITE)
            setHintTextColor(Color.parseColor("#666B73"))
        }

        val holdButton = Button(this).apply {
            text = "HOLD 3s TO UNLOCK"
            setTextColor(Color.parseColor("#071C18"))
            setBackgroundColor(Color.parseColor("#46D4BB"))
        }

        container.addView(title)
        container.addView(subtitle)
        container.addView(pinInput)
        container.addView(holdButton, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply {
            topMargin = (14 * density).toInt()
        })

        val dialog = AlertDialog.Builder(this)
            .setView(container)
            .setNegativeButton("Cancel", null)
            .create()

        var holding = false
        var holdStart = 0L
        val tickRunnable = object : Runnable {
            override fun run() {
                if (!holding) return
                val elapsed = System.currentTimeMillis() - holdStart
                val remainingMs = 3000L - elapsed
                if (remainingMs <= 0L) {
                    holding = false
                    if (pinInput.text.toString() == currentPin) {
                        dialog.dismiss()
                        showAdminMenuDialog()
                    } else {
                        holdButton.text = "HOLD 3s TO UNLOCK"
                        Toast.makeText(this@MainActivity, "Incorrect PIN", Toast.LENGTH_SHORT).show()
                    }
                } else {
                    val secs = ((remainingMs + 999) / 1000).toInt()
                    holdButton.text = "KEEP HOLDING (${secs}s)..."
                    handler.postDelayed(this, 100L)
                }
            }
        }

        holdButton.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    holding = true
                    holdStart = System.currentTimeMillis()
                    handler.post(tickRunnable)
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    holding = false
                    handler.removeCallbacks(tickRunnable)
                    holdButton.text = "HOLD 3s TO UNLOCK"
                    true
                }
                else -> false
            }
        }

        dialog.show()
    }

    private fun showAdminMenuDialog() {
        val options = arrayOf(
            "Exit Kiosk (Change Default Home App)",
            "Reconnect to PC Host",
            "Set Custom PC Host URL",
            "Reset to Auto-Detect (USB / Wi-Fi)",
            "Change Admin PIN"
        )

        AlertDialog.Builder(this)
            .setTitle("TACTILE Kiosk Admin")
            .setItems(options) { _, which ->
                when (which) {
                    0 -> {
                        try {
                            startActivity(Intent(Settings.ACTION_HOME_SETTINGS))
                        } catch (_: Exception) {
                            val homeIntent = Intent(Intent.ACTION_MAIN).apply {
                                addCategory(Intent.CATEGORY_HOME)
                            }
                            startActivity(Intent.createChooser(homeIntent, "Select Home App"))
                        }
                    }
                    1 -> connectToPcHost()
                    2 -> showCustomUrlDialog()
                    3 -> {
                        prefs.edit().remove(KEY_CUSTOM_URL).apply()
                        connectToPcHost()
                    }
                    4 -> showChangePinDialog()
                }
            }
            .setNegativeButton("Close", null)
            .show()
    }

    private fun showCustomUrlDialog() {
        val input = EditText(this).apply {
            hint = "http://192.168.1.100:3000"
            setText(prefs.getString(KEY_CUSTOM_URL, ""))
        }
        AlertDialog.Builder(this)
            .setTitle("PC Host URL")
            .setMessage("Enter your PC LAN URL (e.g. http://192.168.1.100:3000) or leave blank for USB (127.0.0.1:3000).")
            .setView(input)
            .setPositiveButton("Save") { _, _ ->
                prefs.edit().putString(KEY_CUSTOM_URL, input.text.toString().trim()).apply()
                connectToPcHost()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun showChangePinDialog() {
        val input = EditText(this).apply {
            hint = "New PIN (min 4 digits)"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
        }
        AlertDialog.Builder(this)
            .setTitle("Change Admin PIN")
            .setView(input)
            .setPositiveButton("Save") { _, _ ->
                val nextPin = input.text.toString().trim()
                if (nextPin.length >= 4) {
                    prefs.edit().putString(KEY_PIN, nextPin).apply()
                    Toast.makeText(this, "PIN updated", Toast.LENGTH_SHORT).show()
                } else {
                    Toast.makeText(this, "PIN must be at least 4 digits", Toast.LENGTH_SHORT).show()
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    inner class TactileKioskBridge {
        @JavascriptInterface
        fun isKiosk(): Boolean = true

        @JavascriptInterface
        fun getHostUrl(): String = prefs.getString(KEY_CUSTOM_URL, "") ?: ""

        @JavascriptInterface
        fun reconnect() {
            handler.post { connectToPcHost() }
        }

        @JavascriptInterface
        fun setHostUrl(url: String) {
            val clean = url.trim().trimEnd('/')
            if (clean.isEmpty()) {
                prefs.edit().remove(KEY_CUSTOM_URL).apply()
            } else {
                prefs.edit().putString(KEY_CUSTOM_URL, clean).apply()
            }
            handler.post { connectToPcHost() }
        }

        @JavascriptInterface
        fun resetAutoDetect() {
            prefs.edit().remove(KEY_CUSTOM_URL).apply()
            handler.post { connectToPcHost() }
        }

        @JavascriptInterface
        fun verifyPin(pin: String): Boolean {
            val currentPin = prefs.getString(KEY_PIN, DEFAULT_PIN) ?: DEFAULT_PIN
            return pin == currentPin
        }

        @JavascriptInterface
        fun exitKiosk(pin: String): Boolean {
            val currentPin = prefs.getString(KEY_PIN, DEFAULT_PIN) ?: DEFAULT_PIN
            if (pin != currentPin) return false
            handler.post {
                try {
                    startActivity(Intent(Settings.ACTION_HOME_SETTINGS))
                } catch (_: Exception) {
                    val homeIntent = Intent(Intent.ACTION_MAIN).apply {
                        addCategory(Intent.CATEGORY_HOME)
                    }
                    startActivity(Intent.createChooser(homeIntent, "Select Home App"))
                }
            }
            return true
        }

        @JavascriptInterface
        fun changePin(currentPin: String, newPin: String): Boolean {
            val savedPin = prefs.getString(KEY_PIN, DEFAULT_PIN) ?: DEFAULT_PIN
            val cleanNew = newPin.trim()
            if (currentPin != savedPin || cleanNew.length < 4) return false
            prefs.edit().putString(KEY_PIN, cleanNew).apply()
            return true
        }

        @JavascriptInterface
        fun openAdminDialog() {
            handler.post { showUnlockChallengeDialog() }
        }
    }
}
