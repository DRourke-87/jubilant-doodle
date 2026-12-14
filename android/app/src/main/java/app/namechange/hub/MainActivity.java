package app.namechange.hub;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * A thin shell around the Name Change Hub website. On first run it asks for the server address
 * (e.g. https://namehub.tailXXXX.ts.net), then shows the site full-screen. All data stays on the server.
 */
public class MainActivity extends Activity {
    private static final int FILE_CHOOSER = 1;
    private SharedPreferences prefs;
    private FrameLayout root;
    private WebView web;
    private LinearLayout panel;
    private TextView title, message;
    private EditText input;
    private Button primary, secondary;
    private ValueCallback<Uri[]> filePathCallback;
    private String server;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("hub", MODE_PRIVATE);
        server = prefs.getString("server", null);

        root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        buildPanel();
        setContentView(root);
        setupWebView();

        if (server == null) showSetup(null); else web.loadUrl(server);
    }

    private int dp(int v) { return (int) (v * getResources().getDisplayMetrics().density); }

    private void buildPanel() {
        panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER_VERTICAL);
        panel.setBackgroundColor(0xFFFAF7F5);
        panel.setPadding(dp(28), dp(28), dp(28), dp(28));
        title = new TextView(this); title.setTextSize(24); title.setTextColor(0xFF7A3E5F);
        message = new TextView(this); message.setTextSize(15); message.setTextColor(0xFF444444); message.setPadding(0, dp(12), 0, dp(12));
        input = new EditText(this); input.setSingleLine(); input.setHint("https://namehub.tailXXXX.ts.net");
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        primary = new Button(this); secondary = new Button(this);
        panel.addView(title); panel.addView(message); panel.addView(input); panel.addView(primary); panel.addView(secondary);
        root.addView(panel, new FrameLayout.LayoutParams(-1, -1));
        panel.setVisibility(View.GONE);
    }

    private void showSetup(String error) {
        web.setVisibility(View.INVISIBLE);
        title.setText("Name Change Hub");
        message.setText(error != null ? error : "Enter the address of your Name Change Hub server. If it is on Tailscale, make sure Tailscale is connected first.");
        input.setVisibility(View.VISIBLE);
        input.setText(server == null ? "" : server);
        primary.setText("Connect");
        primary.setOnClickListener(v -> {
            String u = normalise(input.getText().toString());
            if (u == null) { message.setText("That doesn't look like a web address."); return; }
            server = u; prefs.edit().putString("server", u).apply();
            panel.setVisibility(View.GONE); web.setVisibility(View.VISIBLE); web.loadUrl(u);
        });
        secondary.setVisibility(View.GONE);
        panel.setVisibility(View.VISIBLE);
    }

    private void showError(String detail) {
        web.setVisibility(View.INVISIBLE);
        title.setText("Can't reach the server");
        message.setText("Is Tailscale connected (or are you on home Wi-Fi)?\n\n" + server + "\n" + detail);
        input.setVisibility(View.GONE);
        primary.setText("Try again");
        primary.setOnClickListener(v -> { panel.setVisibility(View.GONE); web.setVisibility(View.VISIBLE); web.loadUrl(server); });
        secondary.setText("Change server address");
        secondary.setVisibility(View.VISIBLE);
        secondary.setOnClickListener(v -> showSetup(null));
        panel.setVisibility(View.VISIBLE);
    }

    private static String normalise(String s) {
        s = s.trim();
        if (s.isEmpty() || s.contains(" ")) return null;
        if (!s.matches("(?i)^https?://.*")) s = "https://" + s;
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        Uri u = Uri.parse(s);
        return u.getHost() == null ? null : s;
    }

    private void setupWebView() {
        WebSettings ws = web.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptCookie(true);

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                Uri home = Uri.parse(server);
                if (u.getHost() != null && u.getHost().equalsIgnoreCase(home.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* no app can open it */ }
                return true; // other sites open in the phone's browser / mail / phone app
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) showError(e.getDescription().toString());
            }
            @Override public void onPageFinished(WebView v, String url) { CookieManager.getInstance().flush(); }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = cb;
                try { startActivityForResult(p.createIntent(), FILE_CHOOSER); }
                catch (Exception e) { filePathCallback = null; return false; }
                return true;
            }
            @Override public boolean onJsAlert(WebView v, String url, String msg, android.webkit.JsResult r) {
                new AlertDialog.Builder(MainActivity.this).setMessage(msg).setPositiveButton("OK", (d, w) -> r.confirm()).setOnCancelListener(d -> r.cancel()).show();
                return true;
            }
            @Override public boolean onJsConfirm(WebView v, String url, String msg, android.webkit.JsResult r) {
                new AlertDialog.Builder(MainActivity.this).setMessage(msg)
                    .setPositiveButton("OK", (d, w) -> r.confirm()).setNegativeButton("Cancel", (d, w) -> r.cancel())
                    .setOnCancelListener(d -> r.cancel()).show();
                return true;
            }
        });

        web.setDownloadListener((url, ua, cd, mime, len) -> {
            try {
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                req.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url));
                req.addRequestHeader("X-Requested-With", "fetch");
                req.setMimeType(mime);
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, URLUtil.guessFileName(url, cd, mime));
                ((DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(req);
                Toast.makeText(this, "Downloading…", Toast.LENGTH_SHORT).show();
            } catch (Exception e) { Toast.makeText(this, "Download failed", Toast.LENGTH_SHORT).show(); }
        });
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req == FILE_CHOOSER && filePathCallback != null) {
            filePathCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
            filePathCallback = null;
        } else super.onActivityResult(req, res, data);
    }

    @Override public void onBackPressed() {
        if (panel.getVisibility() == View.VISIBLE && server != null && input.getVisibility() == View.VISIBLE) { panel.setVisibility(View.GONE); web.setVisibility(View.VISIBLE); }
        else if (panel.getVisibility() != View.VISIBLE && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
}
