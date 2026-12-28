package com.ahmedkassab.pplrecomp

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.MediaStore
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import java.io.File

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var healthBridge: HealthBridge
    private var pendingFileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingCameraUri: Uri? = null
    private var pendingCameraFile: File? = null

    private val requestHealthPermissions = registerForActivityResult(
        PermissionController.createRequestPermissionResultContract()
    ) { granted: Set<String> ->
        if (::healthBridge.isInitialized) {
            healthBridge.onPermissionsResult(granted)
        }
    }

    private val pickImageForWebView = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = pendingFileCallback
        pendingFileCallback = null
        val capturedUri = pendingCameraUri
        val capturedFile = pendingCameraFile
        pendingCameraUri = null
        pendingCameraFile = null

        if (callback == null) {
            deleteTempFileQuietly(capturedFile)
            return@registerForActivityResult
        }

        if (result.resultCode != Activity.RESULT_OK) {
            deleteTempFileQuietly(capturedFile)
            callback.onReceiveValue(null)
            return@registerForActivityResult
        }

        val dataIntent = result.data
        val dataUri = dataIntent?.data
        val clipUri = if (dataUri == null && dataIntent?.clipData != null && dataIntent.clipData!!.itemCount > 0) {
            dataIntent.clipData!!.getItemAt(0)?.uri
        } else {
            null
        }
        val chosenUri = when {
            dataUri != null -> {
                deleteTempFileQuietly(capturedFile)
                dataUri
            }
            clipUri != null -> {
                deleteTempFileQuietly(capturedFile)
                clipUri
            }
            capturedUri != null && capturedFile != null && capturedFile.exists() && capturedFile.length() > 0L -> capturedUri
            else -> {
                deleteTempFileQuietly(capturedFile)
                null
            }
        }
        callback.onReceiveValue(if (chosenUri != null) arrayOf(chosenUri) else null)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.parseColor("#050912")
        sweepCameraCacheDir()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#050912"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.mediaPlaybackRequiresUserGesture = false
            settings.allowFileAccess = false
            settings.allowContentAccess = true
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    if (filePathCallback == null) return false
                    pendingFileCallback?.onReceiveValue(null)
                    deleteTempFileQuietly(pendingCameraFile)
                    pendingFileCallback = filePathCallback
                    pendingCameraUri = null
                    pendingCameraFile = null

                    val acceptTypes = fileChooserParams?.acceptTypes
                        ?.filter { it.isNotBlank() }
                        ?: emptyList()
                    val wantsImagesOnly = acceptTypes.isEmpty() || acceptTypes.any {
                        it.startsWith("image/", ignoreCase = true) || it == "*/*"
                    }
                    val pickerMime = if (wantsImagesOnly && acceptTypes.any { it.startsWith("image/", ignoreCase = true) }) {
                        "image/*"
                    } else if (acceptTypes.size == 1 && acceptTypes[0].contains("/")) {
                        acceptTypes[0]
                    } else {
                        "*/*"
                    }

                    val galleryIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = pickerMime
                    }

                    val initialIntents = mutableListOf<Intent>()
                    if (pickerMime == "image/*") {
                        createCameraCaptureIntent()?.let { initialIntents.add(it) }
                    }

                    val chooser = Intent.createChooser(galleryIntent, "Select photo").apply {
                        if (initialIntents.isNotEmpty()) {
                            putExtra(Intent.EXTRA_INITIAL_INTENTS, initialIntents.toTypedArray())
                        }
                    }

                    return try {
                        pickImageForWebView.launch(chooser)
                        true
                    } catch (_: Exception) {
                        pendingFileCallback = null
                        deleteTempFileQuietly(pendingCameraFile)
                        pendingCameraUri = null
                        pendingCameraFile = null
                        filePathCallback.onReceiveValue(null)
                        false
                    }
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val host = request.url?.host?.lowercase() ?: return false
                    return !(host == "ppl-recomp.pages.dev" || host.endsWith(".ppl-recomp.pages.dev") ||
                        host == "atlasfit.pages.dev" || host.endsWith(".atlasfit.pages.dev"))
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

    private fun createCameraCaptureIntent(): Intent? {
        return try {
            val dir = File(cacheDir, "camera_photos").apply { mkdirs() }
            val photoFile = File.createTempFile("atlas_capture_", ".jpg", dir)
            val authority = "${applicationContext.packageName}.fileprovider"
            val uri = FileProvider.getUriForFile(this, authority, photoFile)
            val captureIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                clipData = ClipData.newRawUri("", uri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            if (captureIntent.resolveActivity(packageManager) != null) {
                pendingCameraFile = photoFile
                pendingCameraUri = uri
                captureIntent
            } else {
                deleteTempFileQuietly(photoFile)
                null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun sweepCameraCacheDir() {
        try {
            val dir = File(cacheDir, "camera_photos")
            dir.listFiles()?.forEach { deleteTempFileQuietly(it) }
        } catch (_: Exception) {}
    }

    private fun deleteTempFileQuietly(file: File?) {
        try {
            if (file != null && file.exists()) {
                file.delete()
            }
        } catch (_: Exception) {}
    }

    override fun onDestroy() {
        pendingFileCallback?.onReceiveValue(null)
        pendingFileCallback = null
        deleteTempFileQuietly(pendingCameraFile)
        pendingCameraFile = null
        pendingCameraUri = null
        sweepCameraCacheDir()
        webView.removeJavascriptInterface("AtlasHealthNative")
        webView.removeJavascriptInterface("AtlasAndroid")
        webView.destroy()
        super.onDestroy()
    }

    inner class AtlasAndroidShellBridge {
        @JavascriptInterface
        fun getAppVersion(): String = "1.9.17"

        @JavascriptInterface
        fun getVersionCode(): Int = 52
    }

    companion object {
        private const val LIVE_URL = "https://atlasfit.pages.dev/"
    }
}
