package com.kbdz.easyread;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final int REQUEST_IMPORT = 4101;
    private static final String APP_URL = "https://easyread.local/assets/index.html";
    private static final String[] SUPPORTED = {
            "txt", "md", "markdown", "epub", "pdf", "mobi", "azw", "azw3",
            "fb2", "cbz", "rtf", "docx"
    };

    private FrameLayout container;
    private WebView webView;
    private Bridge bridge;
    private LocalContent localContent;
    private final ExecutorService importExecutor = Executors.newSingleThreadExecutor();
    private String pendingImportSource = "local";
    private boolean pendingImport = false;
    private boolean pickerOpen = false;
    private volatile boolean destroyed = false;
    private int mainLoadRetries = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        AppPaths.prepare(this);

        localContent = new LocalContent(this);
        container = new FrameLayout(this);
        setContentView(container);

        createAndAttachWebView();
        applyTheme("#FBF8F1", "#2C2925", true);
        webView.loadUrl(APP_URL);
    }

    private void createAndAttachWebView() {
        WebView view = new WebView(this);
        view.setBackgroundColor(Color.rgb(251, 248, 241));
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setLoadWithOverviewMode(false);
        settings.setUseWideViewPort(false);
        settings.setTextZoom(100);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        if (Build.VERSION.SDK_INT >= 26) {
            settings.setSafeBrowsingEnabled(true);
        }
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return localContent.respond(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrlLoading(request.getUrl() != null ? request.getUrl().toString() : "",
                        request.isForMainFrame());
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                return recoverFromRenderProcessGone(view);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    showMainLoadError(error != null ? String.valueOf(error.getDescription()) : "网络错误");
                }
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                if (BuildConfig.DEBUG && message != null) {
                    android.util.Log.d("EasyReadWeb", message.message() + " (" + message.lineNumber() + ")");
                }
                return true;
            }
        });
        if (bridge == null) {
            bridge = new Bridge(this, view);
            localContent.setBridgeToken(bridge.tokenValue());
        }
        view.addJavascriptInterface(bridge, "Native");
        container.addView(view, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        webView = view;
    }

    private boolean handleUrlLoading(String url, boolean isMainFrame) {
        String decision = LocalContent.navigationDecision(url, isMainFrame);
        if ("allow".equals(decision)) {
            return false;
        }
        if ("external".equals(decision)) {
            try {
                openExternal(Uri.parse(url));
            } catch (Exception ignored) {
            }
        }
        return true;
    }

    private boolean recoverFromRenderProcessGone(WebView crashed) {
        try {
            if (crashed != null) {
                try {
                    crashed.removeJavascriptInterface("Native");
                    removeFromParent(crashed);
                    crashed.destroy();
                } catch (Exception ignored) {
                }
                if (webView == crashed) {
                    webView = null;
                }
            }
            if (destroyed || isFinishing()) {
                return true;
            }
            createAndAttachWebView();
            mainLoadRetries = 0;
            webView.loadUrl(APP_URL);
            toastText("页面渲染进程已重启，请重新打开书籍");
            return true;
        } catch (Exception error) {
            try {
                finish();
            } catch (Exception ignored) {
            }
            return true;
        }
    }

    private static void removeFromParent(View view) {
        if (view != null && view.getParent() instanceof ViewGroup) {
            ((ViewGroup) view.getParent()).removeView(view);
        }
    }

    private void showMainLoadError(String description) {
        runOnUiThread(() -> {
            if (destroyed || isFinishing() || webView == null) {
                return;
            }
            if (mainLoadRetries < 2) {
                mainLoadRetries++;
                webView.postDelayed(() -> {
                    if (!destroyed && webView != null) {
                        webView.loadUrl(APP_URL);
                    }
                }, 800);
                return;
            }
            try {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("页面加载失败")
                        .setMessage(description != null ? description : "无法加载应用页面")
                        .setCancelable(false)
                        .setPositiveButton("重试", (dialog, which) -> {
                            mainLoadRetries = 0;
                            if (!destroyed && webView != null) {
                                webView.loadUrl(APP_URL);
                            }
                        })
                        .setNegativeButton("退出", (dialog, which) -> finish())
                        .show();
            } catch (Exception error) {
                toastText("页面加载失败：" + description);
            }
        });
    }

    public void openExternal(Uri uri) {
        runOnUiThread(() -> {
            try {
                if (uri == null) {
                    return;
                }
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
                if (!scheme.equals("http") && !scheme.equals("https") && !scheme.equals("mailto")) {
                    return;
                }
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored) {
            }
        });
    }

    public void applyTheme(String bg, String fg, boolean lightBars) {
        runOnUiThread(() -> {
            try {
                int background = Color.parseColor(bg);
                Window window = getWindow();
                window.setStatusBarColor(background);
                window.setNavigationBarColor(background);
                if (webView != null && !destroyed) {
                    webView.setBackgroundColor(background);
                }
                View decor = window.getDecorView();
                int flags = decor.getSystemUiVisibility();
                if (lightBars) {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    if (Build.VERSION.SDK_INT >= 26) {
                        flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    }
                } else {
                    flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    if (Build.VERSION.SDK_INT >= 26) {
                        flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    }
                }
                decor.setSystemUiVisibility(flags);
                if (shouldSetNavigationBarDividerColor(Build.VERSION.SDK_INT)) {
                    window.setNavigationBarDividerColor(background);
                }
            } catch (Exception | LinkageError ignored) {
            }
        });
    }

    /**
     * The navigation bar divider colour only exists from API 28 on. Calling it
     * on an older device raises NoSuchMethodError, which is a LinkageError and
     * therefore not caught by a plain Exception handler.
     */
    static boolean shouldSetNavigationBarDividerColor(int sdkInt) {
        return sdkInt >= 28;
    }

    public void setImmersive(boolean immersive) {
        runOnUiThread(() -> {
            View decor = getWindow().getDecorView();
            int flags = decor.getSystemUiVisibility();
            if (immersive) {
                flags |= View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION;
            } else {
                flags &= ~(View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
                flags |= View.SYSTEM_UI_FLAG_LAYOUT_STABLE;
            }
            decor.setSystemUiVisibility(flags);
        });
    }

    public void keepScreenOn(boolean keep) {
        runOnUiThread(() -> {
            if (keep) {
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } else {
                getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }
        });
    }

    /**
     * While the in-book search bar is open the keyboard should float over the
     * page instead of resizing the WebView: a resize would re-flow the whole
     * book and startle the reader with a different page count.
     */
    public void keyboardOverlay(boolean overlay) {
        runOnUiThread(() -> {
            int flags = overlay
                    ? WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING
                    : WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;
            flags |= WindowManager.LayoutParams.SOFT_INPUT_STATE_UNCHANGED;
            getWindow().setSoftInputMode(flags);
        });
    }

    public void startImport(String source) {
        runOnUiThread(() -> {
            if (destroyed || pendingImport || pickerOpen) {
                if (!destroyed) {
                    toastText("正在导入，请稍候");
                }
                return;
            }
            pendingImportSource = "jianguoyun".equals(source) ? "jianguoyun" : "local";
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            try {
                pickerOpen = true;
                startActivityForResult(intent, REQUEST_IMPORT);
            } catch (Exception error) {
                pickerOpen = false;
                toastText("无法打开文件选择器");
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_IMPORT) {
            return;
        }
        pickerOpen = false;
        if (resultCode != RESULT_OK || data == null) {
            callback("onImportDone", "{\"ok\":false,\"cancelled\":true,\"files\":[]}");
            return;
        }
        List<Uri> uris = new ArrayList<>();
        if (data.getClipData() != null) {
            for (int i = 0; i < data.getClipData().getItemCount(); i++) {
                Uri uri = data.getClipData().getItemAt(i).getUri();
                if (uri != null) {
                    uris.add(uri);
                }
            }
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        if (uris.isEmpty()) {
            callback("onImportDone", "{\"ok\":false,\"cancelled\":true,\"files\":[]}");
            return;
        }
        String source = pendingImportSource;
        pendingImport = true;
        callback("onImportStarted", "{\"source\":" + JSONObject.quote(source) + ",\"count\":" + uris.size() + "}");
        importExecutor.execute(() -> {
            JSONObject result = copyImports(uris, source);
            pendingImport = false;
            callback("onImportDone", result.toString());
        });
    }

    private JSONObject copyImports(List<Uri> uris, String source) {
        JSONArray files = new JSONArray();
        JSONArray skipped = new JSONArray();
        ContentResolver resolver = getContentResolver();
        File destinationDir = new File(new File(getFilesDir(), "EasyRead"),
                "jianguoyun".equals(source) ? "ZenReaderBooks" : "Books");
        if (!destinationDir.exists()) {
            destinationDir.mkdirs();
        }
        for (Uri uri : uris) {
            if (destroyed) {
                break;
            }
            String name = "book";
            long size = 0;
            try (Cursor cursor = resolver.query(uri, null, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    int sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE);
                    if (nameIndex >= 0) {
                        name = cursor.getString(nameIndex);
                    }
                    if (sizeIndex >= 0) {
                        size = cursor.getLong(sizeIndex);
                    }
                }
            } catch (Exception ignored) {
            }
            if (name == null || name.trim().isEmpty()) {
                name = "book";
            }
            String extension = extensionOf(name);
            boolean supported = false;
            for (String candidate : SUPPORTED) {
                if (candidate.equals(extension)) {
                    supported = true;
                    break;
                }
            }
            if (!supported) {
                skipped.put(name);
                continue;
            }
            try {
                String safeName = name.replaceAll("[\\\\/:*?\"<>|]", "_");
                File destination = new File(destinationDir, safeName);
                if (destination.exists()) {
                    String stem = safeName;
                    String suffix = "";
                    int dot = safeName.lastIndexOf('.');
                    if (dot > 0) {
                        stem = safeName.substring(0, dot);
                        suffix = safeName.substring(dot);
                    }
                    destination = new File(destinationDir, stem + "-" + System.currentTimeMillis() + suffix);
                }
                try (InputStream input = resolver.openInputStream(uri);
                     FileOutputStream output = new FileOutputStream(destination)) {
                    if (input == null) {
                        throw new Exception("无法读取文件");
                    }
                    byte[] buffer = new byte[1024 * 1024];
                    int read;
                    while ((read = input.read(buffer)) > 0) {
                        output.write(buffer, 0, read);
                    }
                }
                JSONObject item = new JSONObject();
                item.put("name", name);
                item.put("path", destination.getAbsolutePath());
                item.put("size", destination.length());
                files.put(item);
            } catch (Exception error) {
                skipped.put(name + "：" + error.getMessage());
            }
        }
        JSONObject result = new JSONObject();
        try {
            result.put("ok", true);
            result.put("source", source);
            result.put("files", files);
            result.put("skipped", skipped);
        } catch (Exception ignored) {
        }
        return result;
    }

    private static String extensionOf(String name) {
        int dot = name.lastIndexOf('.');
        return dot >= 0 ? name.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
    }

    public void toastText(String text) {
        runOnUiThread(() -> {
            if (!destroyed) {
                Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
            }
        });
    }

    public void callback(String method, String json) {
        if (destroyed || method == null || !method.matches("[A-Za-z0-9_]+")) {
            return;
        }
        final String safeJson = json == null ? "{}" : json;
        runOnUiThread(() -> {
            if (destroyed || webView == null) {
                return;
            }
            try {
                String script = "window.NativeUI && window.NativeUI." + method + "("
                        + JSONObject.quote(safeJson) + ")";
                webView.evaluateJavascript(script, null);
            } catch (Exception ignored) {
            }
        });
    }

    @Override
    public void onBackPressed() {
        if (webView == null || destroyed) {
            finish();
            return;
        }
        webView.evaluateJavascript("(window.__handleBack ? window.__handleBack() : false)", value -> {
            if (!"true".equals(value) || destroyed) {
                finish();
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null && !destroyed) {
            webView.onPause();
            webView.evaluateJavascript("window.__nativePause && window.__nativePause()", null);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null && !destroyed) {
            webView.onResume();
            webView.evaluateJavascript("window.__nativeResume && window.__nativeResume()", null);
        }
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        importExecutor.shutdownNow();
        if (bridge != null) {
            bridge.shutdown();
        }
        if (webView != null) {
            try {
                webView.removeJavascriptInterface("Native");
                webView.stopLoading();
                webView.setWebViewClient(new WebViewClient());
                removeFromParent(webView);
                webView.destroy();
            } catch (Exception ignored) {
            }
            webView = null;
        }
        if (localContent != null) {
            localContent.shutdown();
        }
        super.onDestroy();
    }
}
