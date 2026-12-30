package com.kbdz.easyread;

import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * The narrow, synchronous bridge between the H5 application and Android.
 * Large payloads travel as files or Base64 strings; HTTP and PDF work is
 * asynchronous and reports back through window.NativeUI.
 */
public class Bridge {
    private final MainActivity activity;
    private final WebView webView;
    private final HttpService http;
    private final PdfService pdf;
    private final ComicService comic;

    public Bridge(MainActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        this.http = new HttpService(activity, webView);
        this.pdf = new PdfService(activity, webView);
        this.comic = new ComicService(activity, webView);
    }

    @JavascriptInterface
    public String version() {
        return "1.0.0";
    }

    @JavascriptInterface
    public String paths() {
        try {
            JSONObject root = new JSONObject();
            root.put("files", activity.getFilesDir().getAbsolutePath() + "/EasyRead");
            root.put("cache", activity.getCacheDir().getAbsolutePath() + "/EasyRead");
            root.put("books", activity.getFilesDir().getAbsolutePath() + "/EasyRead/Books");
            root.put("cloudBooks", activity.getFilesDir().getAbsolutePath() + "/EasyRead/ZenReaderBooks");
            return root.toString();
        } catch (Exception error) {
            return "{}";
        }
    }

    private File checked(String path) throws Exception {
        return AppPaths.check(activity, path);
    }

    @JavascriptInterface
    public String readText(String path) {
        try {
            byte[] bytes = readAll(checked(path));
            String text = new String(bytes, StandardCharsets.UTF_8);
            if (text.startsWith("\uFEFF")) {
                text = text.substring(1);
            }
            return text;
        } catch (Exception error) {
            return "";
        }
    }

    @JavascriptInterface
    public String readBase64(String path) {
        try {
            byte[] bytes = readAll(checked(path));
            return android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP);
        } catch (Exception error) {
            return "";
        }
    }

    @JavascriptInterface
    public boolean writeBase64(String path, String base64) {
        try {
            File file = checked(path);
            File parent = file.getParentFile();
            if (parent != null && !parent.exists()) {
                parent.mkdirs();
            }
            byte[] bytes = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
            try (FileOutputStream output = new FileOutputStream(file)) {
                output.write(bytes);
            }
            return true;
        } catch (Exception error) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean writeText(String path, String text) {
        try {
            File file = checked(path);
            File parent = file.getParentFile();
            if (parent != null && !parent.exists()) {
                parent.mkdirs();
            }
            try (FileOutputStream output = new FileOutputStream(file)) {
                output.write(text.getBytes(StandardCharsets.UTF_8));
            }
            return true;
        } catch (Exception error) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean exists(String path) {
        try {
            return checked(path).exists();
        } catch (Exception error) {
            return false;
        }
    }

    @JavascriptInterface
    public long fileSize(String path) {
        try {
            return checked(path).length();
        } catch (Exception error) {
            return 0;
        }
    }

    @JavascriptInterface
    public long mtime(String path) {
        try {
            return checked(path).lastModified();
        } catch (Exception error) {
            return 0;
        }
    }

    @JavascriptInterface
    public String list(String path) {
        JSONArray result = new JSONArray();
        try {
            File directory = checked(path);
            File[] entries = directory.listFiles();
            if (entries != null) {
                List<String> names = new ArrayList<>();
                for (File entry : entries) {
                    names.add(entry.getName());
                }
                names.sort(String::compareTo);
                for (String name : names) {
                    result.put(name);
                }
            }
        } catch (Exception ignored) {
        }
        return result.toString();
    }

    @JavascriptInterface
    public boolean delete(String path) {
        try {
            return deleteRecursive(checked(path));
        } catch (Exception error) {
            return false;
        }
    }

    private boolean deleteRecursive(File file) {
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursive(child);
                }
            }
        }
        return file.delete();
    }

    @JavascriptInterface
    public boolean mkdirs(String path) {
        try {
            File file = checked(path);
            return file.isDirectory() || file.mkdirs();
        } catch (Exception error) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean rename(String from, String to) {
        try {
            File source = checked(from);
            File target = checked(to);
            File parent = target.getParentFile();
            if (parent != null && !parent.exists()) {
                parent.mkdirs();
            }
            return source.renameTo(target);
        } catch (Exception error) {
            return false;
        }
    }

    @JavascriptInterface
    public String sha256(String path) {
        try {
            File file = checked(path);
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream input = new FileInputStream(file)) {
                byte[] buffer = new byte[1024 * 1024];
                int read;
                while ((read = input.read(buffer)) > 0) {
                    digest.update(buffer, 0, read);
                }
            }
            return hex(digest.digest());
        } catch (Exception error) {
            return "";
        }
    }

    static String hex(byte[] bytes) {
        StringBuilder builder = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) {
            builder.append(Character.forDigit((value >> 4) & 0xF, 16));
            builder.append(Character.forDigit(value & 0xF, 16));
        }
        return builder.toString();
    }

    static byte[] readAll(File file) throws Exception {
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[(int) Math.max(1024, Math.min(file.length(), 8 * 1024 * 1024))];
            java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
            int read;
            while ((read = input.read(buffer)) > 0) {
                output.write(buffer, 0, read);
            }
            return output.toByteArray();
        }
    }

    @JavascriptInterface
    public void importBooks(String source) {
        activity.startImport(source);
    }

    @JavascriptInterface
    public void httpRequest(String id, String method, String url, String headersJson,
                            String bodyPath, String bodyText, String destPath, String contentType) {
        http.request(id, method, url, headersJson, bodyPath, bodyText, destPath, contentType);
    }

    @JavascriptInterface
    public void pdfInfo(String id, String path) {
        pdf.info(id, path);
    }

    @JavascriptInterface
    public void pdfPage(String id, String path, int index, int width) {
        pdf.page(id, path, index, width);
    }

    @JavascriptInterface
    public void pdfClear(String path) {
        pdf.clear(path);
    }

    @JavascriptInterface
    public void comicInfo(String id, String path) {
        comic.info(id, path);
    }

    @JavascriptInterface
    public void comicPage(String id, String path, int index) {
        comic.page(id, path, index);
    }

    @JavascriptInterface
    public void setTheme(String bg, String fg, boolean lightBars) {
        activity.applyTheme(bg, fg, lightBars);
    }

    @JavascriptInterface
    public void setImmersive(boolean immersive) {
        activity.setImmersive(immersive);
    }

    @JavascriptInterface
    public void keepScreenOn(boolean keep) {
        activity.keepScreenOn(keep);
    }

    @JavascriptInterface
    public void keyboardOverlay(boolean overlay) {
        activity.keyboardOverlay(overlay);
    }

    @JavascriptInterface
    public void openExternal(String url) {
        activity.openExternal(android.net.Uri.parse(url));
    }

    @JavascriptInterface
    public void toast(String text) {
        activity.toastText(text);
    }

    @JavascriptInterface
    public void finishApp() {
        activity.runOnUiThread(activity::finish);
    }

    @JavascriptInterface
    public String tmpDir() {
        return AppPaths.cache(activity, "Tmp").getAbsolutePath();
    }

    public void shutdown() {
        http.shutdown();
        pdf.shutdown();
        comic.shutdown();
    }
}