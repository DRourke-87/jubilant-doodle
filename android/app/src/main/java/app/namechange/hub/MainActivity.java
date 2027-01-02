package app.namechange.hub;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.window.OnBackInvokedDispatcher;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * Runs the whole Name Change Hub on the phone. The web app is bundled in assets/www and served from a
 * private in-app address; its database lives in this app's private storage, encrypted with her password.
 * The page can't reach the internet: anything not from assets/www is blocked, and links to other websites open
 * in the phone's browser. The only network use is the signed links list (fetchCatalog) and Google Play (Store).
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    // The only address the app downloads from: the signed list of links and tips (same as CATALOG_URL in src/catalog-format.js).
    // The page can't change it, and nothing about her is sent with the request.
    private static final String CATALOG_URL = "https://raw.githubusercontent.com/DRourke-87/jubilant-doodle/HEAD/catalog/catalog.json";
    private static final int CATALOG_MAX_BYTES = 2 * 1024 * 1024;
    private static final int FILE_CHOOSER = 1;
    private WebView web;
    private ValueCallback<Uri[]> filePathCallback;
    private Biometrics biometrics;
    private Store store;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        // Keep her details out of the recent-apps preview and screenshots.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        web = new WebView(this);
        setContentView(web);
        // Edge-to-edge (required when targeting Android 15+): keep the page clear of the status bar,
        // navigation bar, display cut-outs and the on-screen keyboard.
        if (Build.VERSION.SDK_INT >= 30) {
            web.setOnApplyWindowInsetsListener((v, insets) -> {
                int types = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime();
                android.graphics.Insets i = insets.getInsets(types);
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        // Back gesture: go back within the app first (Android 13+ uses this instead of onBackPressed).
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, () -> {
                if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
            });
        }

        WebSettings ws = web.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(false);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        biometrics = new Biometrics(this);
        store = new Store(this, () -> web.evaluateJavascript("window.dispatchEvent(new Event('hub-purchase-changed'))", null));
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");

        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return blocked();
                String path = u.getPath() == null || u.getPath().equals("/") ? "/index.html" : u.getPath();
                try {
                    InputStream in = getAssets().open("www" + path);
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Cache-Control", "no-store");
                    return new WebResourceResponse(mime(path), mime(path).startsWith("text/") ? "utf-8" : null, 200, "OK", headers, in);
                } catch (IOException e) { return blocked(); }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* nothing can open it */ }
                return true; // organisations' websites, mailto: and tel: links open in other apps
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = cb;
                // Don't filter by type: phones label CSV files inconsistently (text/csv, text/comma-separated-values,
                // application/vnd.ms-excel, text/plain...), so a strict filter greys out real statements.
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try { startActivityForResult(i, FILE_CHOOSER); }
                catch (Exception e) { filePathCallback = null; return false; }
                return true;
            }
            @Override public boolean onJsAlert(WebView v, String url, String msg, JsResult r) {
                new AlertDialog.Builder(MainActivity.this).setMessage(msg).setPositiveButton("OK", (d, w) -> r.confirm())
                    .setOnCancelListener(d -> r.cancel()).show();
                return true;
            }
            @Override public boolean onJsConfirm(WebView v, String url, String msg, JsResult r) {
                new AlertDialog.Builder(MainActivity.this).setMessage(msg)
                    .setPositiveButton("OK", (d, w) -> r.confirm()).setNegativeButton("Cancel", (d, w) -> r.cancel())
                    .setOnCancelListener(d -> r.cancel()).show();
                return true;
            }
            @Override public boolean onJsPrompt(WebView v, String url, String msg, String def, JsPromptResult r) {
                EditText input = new EditText(MainActivity.this);
                input.setText(def == null ? "" : def);
                new AlertDialog.Builder(MainActivity.this).setMessage(msg).setView(input)
                    .setPositiveButton("OK", (d, w) -> r.confirm(input.getText().toString()))
                    .setNegativeButton("Cancel", (d, w) -> r.cancel())
                    .setOnCancelListener(d -> r.cancel()).show();
                return true;
            }
        });

        if (b != null) web.restoreState(b); else web.loadUrl(HOME);
    }

    private static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    /** Answers a pending biometric request in the page: window.__hubBio(id, ok, value). */
    private void reply(String id, boolean ok, String value) {
        runOnUiThread(() -> web.evaluateJavascript("window.__hubBio && window.__hubBio(" + JSONObject.quote(id) + "," + ok + ","
            + JSONObject.quote(value == null ? "" : value) + ")", null));
    }

    /** Lets the web app save files to Downloads, use fingerprint / face unlock and buy the full version. */
    private class Bridge {
        @JavascriptInterface public String biometricStatus() { return biometrics.status(); }
        @JavascriptInterface public void biometricDisable() { biometrics.disable(); }
        @JavascriptInterface public void biometricEnable(String id, String password) {
            runOnUiThread(() -> biometrics.enable(password, () -> reply(id, true, ""), e -> reply(id, false, e)));
        }
        @JavascriptInterface public void biometricUnlock(String id) {
            runOnUiThread(() -> biometrics.unlock(pw -> reply(id, true, pw), e -> reply(id, false, e)));
        }

        @JavascriptInterface public String purchaseStatus() { return store.status(); }
        @JavascriptInterface public void purchaseBuy(String id) {
            runOnUiThread(() -> store.buy(MainActivity.this, v -> reply(id, true, v), e -> reply(id, false, e)));
        }
        /** Google Play's own redeem page. A redeemed code counts as a purchase, which onResume picks up on the way back. */
        @JavascriptInterface public void purchaseRedeem(String id) {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/redeem")));
                    reply(id, true, "opened");
                } catch (Exception e) { reply(id, false, "Open the Play Store app, tap your picture, then Payments & subscriptions > Redeem code."); }
            });
        }
        @JavascriptInterface public void purchaseRestore(String id) {
            runOnUiThread(() -> store.restore(v -> reply(id, true, v), e -> reply(id, false, e)));
        }

        @JavascriptInterface public void fetchCatalog(String id) {
            new Thread(() -> {
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(CATALOG_URL).openConnection();
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(20000);
                    c.setUseCaches(false);
                    c.setInstanceFollowRedirects(false);
                    if (c.getResponseCode() != 200) { reply(id, false, "Download failed (HTTP " + c.getResponseCode() + ")"); return; }
                    ByteArrayOutputStream body = new ByteArrayOutputStream();
                    try (InputStream in = c.getInputStream()) {
                        byte[] buf = new byte[16384];
                        for (int n; (n = in.read(buf)) > 0; ) {
                            body.write(buf, 0, n);
                            if (body.size() > CATALOG_MAX_BYTES) { reply(id, false, "The update file is too large."); return; }
                        }
                    }
                    reply(id, true, new String(body.toByteArray(), StandardCharsets.UTF_8));
                } catch (Exception e) {
                    reply(id, false, "Couldn't reach the update server. Check your connection.");
                } finally { if (c != null) c.disconnect(); }
            }).start();
        }

        @JavascriptInterface
        public String saveFile(String name, String mime, String base64) {
            try {
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.Downloads.DISPLAY_NAME, name.replaceAll("[^A-Za-z0-9._-]", "_"));
                cv.put(MediaStore.Downloads.MIME_TYPE, mime);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                if (uri == null) return "error:Could not save the file.";
                try (OutputStream out = getContentResolver().openOutputStream(uri)) { out.write(data); }
                return "Downloads";
            } catch (Exception e) {
                return "error:Could not save the file (" + e.getMessage() + ").";
            }
        }
    }

    @Override protected void onResume() { super.onResume(); store.refresh(); }
    @Override protected void onDestroy() { store.close(); super.onDestroy(); }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req == FILE_CHOOSER && filePathCallback != null) {
            Uri[] picked = null;
            if (res == RESULT_OK && data != null) {
                ClipData clip = data.getClipData(); // several files chosen
                if (clip != null && clip.getItemCount() > 0) {
                    picked = new Uri[clip.getItemCount()];
                    for (int n = 0; n < picked.length; n++) picked[n] = clip.getItemAt(n).getUri();
                } else if (data.getData() != null) picked = new Uri[] { data.getData() };
            }
            filePathCallback.onReceiveValue(picked);
            filePathCallback = null;
        } else super.onActivityResult(req, res, data);
    }

    // Only used on Android 10-12; newer versions use the OnBackInvokedCallback registered in onCreate.
    @SuppressWarnings("deprecation")
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
