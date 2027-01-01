package com.kbdz.easyread;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The narrow bridge between the H5 application and Android.
 * Every @JavascriptInterface method takes the per-process secret token as its
 * first parameter and rejects calls without it in constant time. The token is
 * injected only into the served index.html and never exposed by a bridge method.
 */
public class Bridge {
    private static final long MAX_SINGLE_READ_BYTES = 64L * 1024 * 1024;
    private static final long MAX_WRITE_BYTES = 64L * 1024 * 1024;
    private static final int MAX_CHUNK_BYTES = 4 * 1024 * 1024;
    private static final String SECRET_PREFS = "easyread_credentials";

    private final MainActivity activity;
    private final HttpService http;
    private final PdfService pdf;
    private final ComicService comic;
    private final ExecutorService shaExecutor = Executors.newFixedThreadPool(2);
    private final String token;
    private volatile boolean shutdown = false;

    public Bridge(MainActivity activity, android.webkit.WebView webView) {
        this.activity = activity;
        byte[] random = new byte[32];
        new SecureRandom().nextBytes(random);
        this.token = hex(random);
        this.http = new HttpService(activity, webView);
        this.pdf = new PdfService(activity, webView);
        this.comic = new ComicService(activity, webView);
    }

    // Package-private, deliberately not a @JavascriptInterface method.
    String tokenValue() {
        return token;
    }

    private boolean isValidToken(String provided) {
        return isValidTokenValue(token, provided);
    }

    static boolean isValidTokenValue(String expected, String provided) {
        if (expected == null || provided == null) {
            return false;
        }
        return MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8),
                provided.getBytes(StandardCharsets.UTF_8));
    }

    static boolean isValidSecretKey(String key) {
        if (key == null || key.length() == 0 || key.length() > 128) {
            return false;
        }
        for (int i = 0; i < key.length(); i++) {
            char c = key.charAt(i);
            boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
                    || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-';
            if (!ok) {
                return false;
            }
        }
        return true;
    }

    @JavascriptInterface
    public String version(String token) {
        if (!isValidToken(token)) return "";
        return "1.0.0";
    }

    /**
     * Whether this is a debug build. The release build must not print
     * payloads that may contain personal data, so the page uses this to
     * decide how much it may log.
     */
    @JavascriptInterface
    public boolean debugFlag(String token) {
        if (!isValidToken(token)) return false;
        return BuildConfig.DEBUG;
    }

    @JavascriptInterface
    public String paths(String token) {
        if (!isValidToken(token)) return "";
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
        if (path == null || path.length() == 0) {
            throw new SecurityException("路径为空");
        }
        return AppPaths.check(activity, path);
    }

    @JavascriptInterface
    public String readText(String token, String path) {
        if (!isValidToken(token)) return "";
        try {
            File file = checked(path);
            if (file.length() > MAX_SINGLE_READ_BYTES) {
                return "";
            }
            byte[] bytes = readAll(file);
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
    public String readBase64(String token, String path) {
        if (!isValidToken(token)) return "";
        try {
            File file = checked(path);
            if (!file.isFile() || file.length() > MAX_SINGLE_READ_BYTES) {
                return "";
            }
            byte[] bytes = readAll(file);
            return android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP);
        } catch (Exception error) {
            return "";
        }
    }

    @JavascriptInterface
    public String readChunkBase64(String token, String path, long offset, int length) {
        if (!isValidToken(token)) return "";
        if (offset < 0 || length <= 0 || length > MAX_CHUNK_BYTES) {
            return "";
        }
        try (RandomAccessFile input = new RandomAccessFile(checked(path), "r")) {
            long fileLength = input.length();
            if (offset >= fileLength) {
                return "";
            }
            int wanted = (int) Math.min((long) length, fileLength - offset);
            byte[] buffer = new byte[wanted];
            input.seek(offset);
            int total = 0;
            while (total < wanted) {
                int read = input.read(buffer, total, wanted - total);
                if (read < 0) {
                    break;
                }
                total += read;
            }
            if (total <= 0) {
                return "";
            }
            if (total != wanted) {
                byte[] partial = new byte[total];
                System.arraycopy(buffer, 0, partial, 0, total);
                return android.util.Base64.encodeToString(partial, android.util.Base64.NO_WRAP);
            }
            return android.util.Base64.encodeToString(buffer, android.util.Base64.NO_WRAP);
        } catch (Exception error) {
            return "";
        }
    }

    @JavascriptInterface
    public boolean writeBase64(String token, String path, String base64) {
        if (!isValidToken(token)) return false;
        if (base64 == null || base64.length() > (MAX_WRITE_BYTES / 3) * 4 + 16) {
            return false;
        }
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
    public boolean writeText(String token, String path, String text) {
        if (!isValidToken(token)) return false;
        if (text == null || text.length() > MAX_WRITE_BYTES) {
            return false;
        }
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
    public boolean exists(String token, String path) {
        if (!isValidToken(token)) return false;
        try {
            return checked(path).exists();
        } catch (Exception error) {
            return false;
        }
    }

    @JavascriptInterface
    public long fileSize(String token, String path) {
        if (!isValidToken(token)) return 0;
        try {
            return checked(path).length();
        } catch (Exception error) {
            return 0;
        }
    }

    @JavascriptInterface
    public long mtime(String token, String path) {
        if (!isValidToken(token)) return 0;
        try {
            return checked(path).lastModified();
        } catch (Exception error) {
            return 0;
        }
    }

    @JavascriptInterface
    public String list(String token, String path) {
        if (!isValidToken(token)) return "[]";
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
    public boolean delete(String token, String path) {
        if (!isValidToken(token)) return false;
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
    public boolean mkdirs(String token, String path) {
        if (!isValidToken(token)) return false;
        try {
            File file = checked(path);
            return file.isDirectory() || file.mkdirs();
        } catch (Exception error) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean rename(String token, String from, String to) {
        if (!isValidToken(token)) return false;
        try {
            File source = checked(from);
            File target = checked(to);
            if (!source.exists()) {
                return false;
            }
            File parent = target.getParentFile();
            if (parent != null && !parent.exists()) {
                parent.mkdirs();
            }
            // POSIX rename(2) atomically replaces an existing regular file.
            try {
                android.system.Os.rename(source.getAbsolutePath(), target.getAbsolutePath());
                return true;
            } catch (Exception renameError) {
                return source.renameTo(target);
            }
        } catch (Exception error) {
            return false;
        }
    }

    @JavascriptInterface
    public String sha256(String token, String path) {
        if (!isValidToken(token)) return "";
        try {
            return sha256HexOf(checked(path));
        } catch (Exception error) {
            return "";
        }
    }

    @JavascriptInterface
    public void sha256Async(String token, String id, String path) {
        if (!isValidToken(token)) return;
        if (shutdown || id == null || id.length() == 0 || path == null) {
            return;
        }
        final String taskId = id;
        final String taskPath = path;
        try {
            shaExecutor.execute(() -> {
                if (shutdown) {
                    return;
                }
                JSONObject result = new JSONObject();
                try {
                    String digest = sha256HexOf(checked(taskPath));
                    result.put("id", taskId);
                    result.put("ok", true);
                    result.put("sha256", digest);
                } catch (Exception error) {
                    try {
                        result.put("id", taskId);
                        result.put("ok", false);
                        result.put("error", error.getMessage() != null ? error.getMessage() : "SHA-256 失败");
                    } catch (Exception ignored) {
                    }
                }
                if (!shutdown) {
                    activity.callback("onSha256Result", result.toString());
                }
            });
        } catch (Exception ignored) {
        }
    }

    private static String sha256HexOf(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[1024 * 1024];
            int read;
            while ((read = input.read(buffer)) > 0) {
                digest.update(buffer, 0, read);
            }
        }
        return hex(digest.digest());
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
    public boolean secretPut(String token, String key, String plainValue) {
        if (!isValidToken(token)) return false;
        if (!isValidSecretKey(key)) return false;
        try {
            SharedPreferences prefs = activity.getSharedPreferences(SECRET_PREFS, Context.MODE_PRIVATE);
            if (plainValue == null || plainValue.length() == 0) {
                return prefs.edit().remove(key).commit();
            }
            String encrypted = CredentialStore.encryptToBase64(plainValue);
            return prefs.edit().putString(key, encrypted).commit();
        } catch (Exception error) {
            return false;
        }
    }

    @JavascriptInterface
    public String secretGet(String token, String key) {
        if (!isValidToken(token)) return "";
        if (!isValidSecretKey(key)) return "";
        try {
            SharedPreferences prefs = activity.getSharedPreferences(SECRET_PREFS, Context.MODE_PRIVATE);
            String stored = prefs.getString(key, "");
            if (stored == null || stored.length() == 0) {
                return "";
            }
            return CredentialStore.decryptFromBase64(stored);
        } catch (Exception error) {
            return "";
        }
    }

    @JavascriptInterface
    public boolean secretDelete(String token, String key) {
        if (!isValidToken(token)) return false;
        if (!isValidSecretKey(key)) return false;
        try {
            SharedPreferences prefs = activity.getSharedPreferences(SECRET_PREFS, Context.MODE_PRIVATE);
            return prefs.edit().remove(key).commit();
        } catch (Exception error) {
            return false;
        }
    }

    @JavascriptInterface
    public void importBooks(String token, String source) {
        if (!isValidToken(token)) return;
        activity.startImport(source);
    }

    @JavascriptInterface
    public void httpRequest(String token, String id, String method, String url, String headersJson,
                            String bodyPath, String bodyText, String destPath, String contentType) {
        if (!isValidToken(token)) return;
        http.request(id, method, url, headersJson, bodyPath, bodyText, destPath, contentType);
    }

    @JavascriptInterface
    public void httpCancel(String token, String id) {
        if (!isValidToken(token)) return;
        http.cancel(id);
    }

    @JavascriptInterface
    public void pdfInfo(String token, String id, String path) {
        if (!isValidToken(token)) return;
        pdf.info(id, path);
    }

    @JavascriptInterface
    public void pdfPage(String token, String id, String path, int index, int width) {
        if (!isValidToken(token)) return;
        pdf.page(id, path, index, width);
    }

    @JavascriptInterface
    public void pdfClear(String token, String path) {
        if (!isValidToken(token)) return;
        pdf.clear(path);
    }

    @JavascriptInterface
    public void comicInfo(String token, String id, String path) {
        if (!isValidToken(token)) return;
        comic.info(id, path);
    }

    @JavascriptInterface
    public void comicPage(String token, String id, String path, int index) {
        if (!isValidToken(token)) return;
        comic.page(id, path, index);
    }

    @JavascriptInterface
    public void comicClear(String token, String path) {
        if (!isValidToken(token)) return;
        comic.clear(path);
    }

    @JavascriptInterface
    public void setTheme(String token, String bg, String fg, boolean lightBars) {
        if (!isValidToken(token)) return;
        activity.applyTheme(bg, fg, lightBars);
    }

    @JavascriptInterface
    public void setImmersive(String token, boolean immersive) {
        if (!isValidToken(token)) return;
        activity.setImmersive(immersive);
    }

    @JavascriptInterface
    public void keepScreenOn(String token, boolean keep) {
        if (!isValidToken(token)) return;
        activity.keepScreenOn(keep);
    }

    @JavascriptInterface
    public void keyboardOverlay(String token, boolean overlay) {
        if (!isValidToken(token)) return;
        activity.keyboardOverlay(overlay);
    }

    @JavascriptInterface
    public void openExternal(String token, String url) {
        if (!isValidToken(token)) return;
        activity.openExternal(android.net.Uri.parse(url));
    }

    @JavascriptInterface
    public void toast(String token, String text) {
        if (!isValidToken(token)) return;
        activity.toastText(text);
    }

    @JavascriptInterface
    public void finishApp(String token) {
        if (!isValidToken(token)) return;
        activity.runOnUiThread(activity::finish);
    }

    @JavascriptInterface
    public String tmpDir(String token) {
        if (!isValidToken(token)) return "";
        return AppPaths.cache(activity, "Tmp").getAbsolutePath();
    }

    public void shutdown() {
        if (shutdown) {
            return;
        }
        shutdown = true;
        http.shutdown();
        shaExecutor.shutdownNow();
        pdf.shutdown();
        comic.shutdown();
    }
}
