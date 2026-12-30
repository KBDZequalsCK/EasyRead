package com.kbdz.easyread;

import android.net.Uri;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Serves the H5 bundle, extracted reader documents and cached images from the
 * app-private directories under the https://easyread.local origin. Serving
 * everything from one origin keeps publisher CSS, images and iframes working
 * while still denying the page any access to the real file system.
 */
public class LocalContent {
    private final MainActivity activity;

    public LocalContent(MainActivity activity) {
        this.activity = activity;
    }

    public WebResourceResponse respond(Uri uri) {
        if (uri == null || !"easyread.local".equals(uri.getHost())) {
            return null;
        }
        String path = uri.getPath();
        if (path == null) {
            path = "/";
        }
        try {
            if (path.startsWith("/assets/")) {
                return serveAsset(path.substring("/assets/".length()));
            }
            if (path.startsWith("/book/")) {
                return serveBook(path.substring("/book/".length()));
            }
            if (path.equals("/files")) {
                String target = uri.getQueryParameter("path");
                if (target == null || target.length() == 0) {
                    return notFound();
                }
                return serveFile(new File(target));
            }
            if (path.equals("/") || path.equals("/index.html")) {
                return serveAsset("index.html");
            }
        } catch (Exception error) {
            return notFound();
        }
        return notFound();
    }

    private WebResourceResponse serveAsset(String name) {
        String clean = sanitize(name);
        if (clean == null) {
            return notFound();
        }
        try {
            InputStream input = activity.getAssets().open("app/" + clean);
            return response(input, mimeFor(clean), "OK", "no-cache");
        } catch (IOException error) {
            return notFound();
        }
    }

    private WebResourceResponse serveBook(String relative) {
        String clean = sanitize(relative);
        if (clean == null) {
            return notFound();
        }
        String[] parts = clean.split("/", 2);
        if (parts.length < 2) {
            return notFound();
        }
        File root = AppPaths.cache(activity, "Reader");
        File bookDir = new File(root, sanitizeSegment(parts[0]));
        File target = new File(bookDir, parts[1]);
        return serveFile(target);
    }

    private WebResourceResponse serveFile(File target) {
        try {
            File file = target.getCanonicalFile();
            if (!isInside(file, activity.getFilesDir()) && !isInside(file, activity.getCacheDir())) {
                return notFound();
            }
            if (!file.isFile()) {
                return notFound();
            }
            return response(new FileInputStream(file), mimeFor(file.getName()), "OK", "no-cache");
        } catch (Exception error) {
            return notFound();
        }
    }

    private static boolean isInside(File file, File root) throws IOException {
        String target = file.getCanonicalPath();
        String base = root.getCanonicalPath();
        return target.equals(base) || target.startsWith(base + File.separator);
    }

    private static String sanitize(String value) {
        String clean = value.replace('\\', '/');
        while (clean.startsWith("/")) {
            clean = clean.substring(1);
        }
        if (clean.length() == 0 || clean.contains("../") || clean.contains("/..") || clean.equals("..")) {
            return null;
        }
        return clean;
    }

    private static String sanitizeSegment(String value) {
        return value.replaceAll("[^A-Za-z0-9._-]", "_");
    }

    private WebResourceResponse response(InputStream stream, String mime, String status, String cache) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Cache-Control", cache);
        WebResourceResponse result = new WebResourceResponse(mime, "UTF-8", 200, status, headers, stream);
        return result;
    }

    private WebResourceResponse notFound() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", headers,
                new ByteArrayInputStream(new byte[0]));
    }

    static String mimeFor(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        int dot = lower.lastIndexOf('.');
        String extension = dot >= 0 ? lower.substring(dot + 1) : "";
        switch (extension) {
            case "html":
            case "htm":
                return "text/html";
            case "css":
                return "text/css";
            case "js":
            case "mjs":
                return "application/javascript";
            case "json":
                return "application/json";
            case "png":
                return "image/png";
            case "jpg":
            case "jpeg":
                return "image/jpeg";
            case "gif":
                return "image/gif";
            case "webp":
                return "image/webp";
            case "svg":
                return "image/svg+xml";
            case "bmp":
                return "image/bmp";
            case "woff":
                return "font/woff";
            case "woff2":
                return "font/woff2";
            case "ttf":
                return "font/ttf";
            case "otf":
                return "font/otf";
            case "xhtml":
                return "application/xhtml+xml";
            case "xml":
            case "ncx":
            case "opf":
                return "application/xml";
            case "pdf":
                return "application/pdf";
            default:
                String guessed = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
                return guessed != null ? guessed : "application/octet-stream";
        }
    }

    public void shutdown() {
    }
}