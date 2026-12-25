package com.ahmedkassab.pplrecomp

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var healthBridge: HealthBridge

    private val requestHealthPermissions = registerForActivityResult(
        PermissionController.createRequestPermissionResultContract()
    ) { granted: Set<String> ->
        if (::healthBridge.isInitialized) {
            healthBridge.onPermissionsResult(granted)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.parseColor("#050912")

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#050912"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.mediaPlaybackRequiresUserGesture = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val host = request.url?.host?.lowercase() ?: return false
                    return !(host == "ppl-recomp.pages.dev" || host.endsWith(".ppl-recomp.pages.dev"))
                }
            }
        }

        healthBridge = HealthBridge(
            context = applicationContext,
            scope = lifecycleScope,
            webView = webView,
            launchPermissionContract = { perms -> requestHealthPermissions.launch(perms) }
        )

        webView.addJavascriptInterface(AtlasAndroidShellBridge(), "AtlasAndroid")
        webView.addJavascriptInterface(healthBridge, "AtlasHealthNative")

        setContentView(webView)
        webView.loadUrl(LIVE_URL)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(function(){var e=new KeyboardEvent('keydown',{key:'Escape',bubbles:true});document.dispatchEvent(e);return Boolean(window.history.length>1);})()"
                ) { _ ->
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        })
    }

    override fun onDestroy() {
        webView.removeJavascriptInterface("AtlasHealthNative")
        webView.removeJavascriptInterface("AtlasAndroid")
        webView.destroy()
        super.onDestroy()
    }

    inner class AtlasAndroidShellBridge {
        @JavascriptInterface
        fun getAppVersion(): String = "1.9.10"

        @JavascriptInterface
        fun getVersionCode(): Int = 37
    }

    companion object {
        private const val LIVE_URL = "https://ppl-recomp.pages.dev/"
    }
}
