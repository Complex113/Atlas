package com.ahmedkassab.atlas;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Atlas Android shell: a full screen WebView around https://ppl-recomp.pages.dev.
 * The site is loaded from the network on every launch, so a Pages deploy reaches
 * the app without a new APK. Nothing about the page is bundled here.
 */
public class MainActivity extends Activity {

    private static final String START_URL = "https://ppl-recomp.pages.dev/";
    private static final String SITE_HOST = "ppl-recomp.pages.dev";
    private static final String COACH_HOST = "ppl-coach.ahmedkassab2009.workers.dev";

    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#060B14"));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setLoadWithOverviewMode(false);
        s.setUseWideViewPort(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " AtlasAndroid/1.0");

        web.addJavascriptInterface(new DownloadBridge(), "AtlasAndroid");

        web.setWebChromeClient(new WebChromeClient());

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String host = u.getHost() == null ? "" : u.getHost();
                if (SITE_HOST.equals(host) || COACH_HOST.equals(host)) {
                    return false; // stay in the app
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (Exception ignored) {
                }
                return true; // everything else opens in the browser
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                installDownloadHook(view);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
                if (request.isForMainFrame()) {
                    showOffline();
                }
            }
        });

        setContentView(web);
        web.loadUrl(START_URL);
    }

    /**
     * The page exports backups and CSVs as blob: downloads, which a WebView cannot
     * hand to the system downloader. Catch those clicks and write the bytes through
     * the bridge instead, so a backup is never lost on Android.
     */
    private void installDownloadHook(WebView view) {
        String js =
            "(function(){" +
            "  if (window.__atlasDlHook) return; window.__atlasDlHook = true;" +
            "  document.addEventListener('click', function(e){" +
            "    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;" +
            "    if (!a) return;" +
            "    var href = a.href || '';" +
            "    if (href.indexOf('blob:') !== 0) return;" +
            "    e.preventDefault(); e.stopPropagation();" +
            "    fetch(href).then(function(r){ return r.blob(); }).then(function(b){" +
            "      var fr = new FileReader();" +
            "      fr.onload = function(){" +
            "        var str = String(fr.result); var i = str.indexOf(',');" +
            "        try { AtlasAndroid.saveFile(a.getAttribute('download') || 'atlas-export', b.type || 'application/octet-stream', str.slice(i+1)); } catch (err) {}" +
            "      };" +
            "      fr.readAsDataURL(b);" +
            "    }).catch(function(){});" +
            "  }, true);" +
            "})();";
        view.evaluateJavascript(js, null);
    }

    private void showOffline() {
        String html = "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>body{background:#060B14;color:#e2e8f0;font-family:-apple-system,Roboto,sans-serif;"
                + "display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center}"
                + "div{padding:24px}a{color:#6EE7B7;text-decoration:none;font-weight:600}</style></head>"
                + "<body><div><p style='font-size:18px;font-weight:600;margin:0 0 8px'>No connection</p>"
                + "<p style='opacity:.7;margin:0 0 20px'>Atlas needs the network on first load.</p>"
                + "<a href='" + START_URL + "'>Try again</a></div></body></html>";
        web.loadDataWithBaseURL(START_URL, html, "text/html", "utf-8", null);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
            return;
        }
        super.onBackPressed();
    }

    /** Writes an exported file into the device's Downloads folder. */
    private class DownloadBridge {
        @JavascriptInterface
        public void saveFile(String name, String mime, String base64) {
            try {
                String safe = (name == null || name.trim().isEmpty()) ? "atlas-export" : name.replaceAll("[\\\\/:*?\"<>|]", "-");
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                    cv.put(MediaStore.Downloads.MIME_TYPE, mime == null ? "application/octet-stream" : mime);
                    cv.put(MediaStore.Downloads.IS_PENDING, 1);
                    Uri item = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (item == null) throw new IllegalStateException("no download target");
                    OutputStream os = getContentResolver().openOutputStream(item);
                    os.write(bytes);
                    os.close();
                    cv.clear();
                    cv.put(MediaStore.Downloads.IS_PENDING, 0);
                    getContentResolver().update(item, cv, null, null);
                } else {
                    File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!dir.exists()) dir.mkdirs();
                    File out = new File(dir, safe);
                    FileOutputStream fos = new FileOutputStream(out);
                    fos.write(bytes);
                    fos.close();
                }
                runOnUiThread(new Runnable() {
                    public void run() {
                        Toast.makeText(MainActivity.this, "Saved to Downloads", Toast.LENGTH_SHORT).show();
                    }
                });
            } catch (Exception e) {
                runOnUiThread(new Runnable() {
                    public void run() {
                        Toast.makeText(MainActivity.this, "Could not save the file", Toast.LENGTH_SHORT).show();
                    }
                });
            }
        }
    }
}
