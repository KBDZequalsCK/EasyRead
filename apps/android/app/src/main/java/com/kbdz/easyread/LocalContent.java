package com.kbdz.easyread;

import android.net.Uri;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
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
    private volatile String bridgeToken = "";

    public LocalContent(MainActivity activity) {
        this.activity = activity;
    }

    void setBridgeToken(String token) {
        this.bridgeToken = token == null ? "" : token;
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
                return serveFile(new File(target), "no-cache");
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
            if ("index.html".equals(clean)) {
                byte[] raw = readBounded(input, 8 * 1024 * 1024);
                String html = new String(raw, StandardCharsets.UTF_8);
                byte[] injected = injectBridgeToken(html, bridgeToken).getBytes(StandardCharsets.UTF_8);
                return response(new ByteArrayInputStream(injected), "text/html", "OK", "no-cache");
            }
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
        return serveFile(target, cacheControlForBookPath(parts[1]));
    }

    private WebResourceResponse serveFile(File target, String cacheHeader) {
        try {
            File file = target.getCanonicalFile();
            if (!isInside(file, activity.getFilesDir()) && !isInside(file, activity.getCacheDir())) {
                return notFound();
            }
            if (!file.isFile()) {
                return notFound();
            }
            return response(new FileInputStream(file), mimeFor(file.getName()), "OK", cacheHeader);
        } catch (Exception error) {
            return notFound();
        }
    }

    private static byte[] readBounded(InputStream input, int maxBytes) throws IOException {
        try {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            int total = 0;
            int read;
            while ((read = input.read(buffer)) > 0) {
                total += read;
                if (total > maxBytes) {
                    throw new IOException("资源过大");
                }
                output.write(buffer, 0, read);
            }
            return output.toByteArray();
        } finally {
            input.close();
        }
    }

    private static boolean isInside(File file, File root) throws IOException {
        String target = file.getCanonicalPath();
        String base = root.getCanonicalPath();
        return target.equals(base) || target.startsWith(base + File.separator);
    }

    static String sanitize(String value) {
        if (value == null) {
            return null;
        }
        String clean = value.replace('\\', '/');
        while (clean.startsWith("/")) {
            clean = clean.substring(1);
        }
        if (clean.length() == 0 || clean.contains("../") || clean.contains("/..") || clean.equals("..")
                || clean.startsWith("..") || clean.contains("\0")) {
            return null;
        }
        return clean;
    }

    static String cacheControlForBookPath(String relative) {
        if (relative == null) {
            return "no-cache";
        }
        String lower = relative.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html") || lower.endsWith(".htm") || lower.endsWith(".xhtml")) {
            return "no-cache";
        }
        return "private, max-age=3600";
    }

    /**
     * Injects the per-process bridge token immediately before the main bundle
     * script. Only hex tokens are accepted so the snippet cannot break out of
     * the script or string literal. The on-disk index.html never has it.
     *
     * The page also gets a content security policy with a fresh nonce, and
     * the inline snippet carries that nonce, so the parent page does not have
     * to allow inline scripts in general.
     */
    static String injectBridgeToken(String html, String token) {
        if (html == null) {
            return "";
        }
        String nonce = randomNonce();
        String page = applyParentCsp(html, nonce);
        if (token == null || token.length() == 0) {
            return page;
        }
        for (int i = 0; i < token.length(); i++) {
            char c = token.charAt(i);
            boolean hexChar = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
            if (!hexChar) {
                return page;
            }
        }
        String snippet = "<script id=\"er-boot\" data-er-token=\"1\" nonce=\"" + nonce + "\">"
                + "window.__EASYREAD_BOOT_TOKEN__=\"" + token + "\";</script>\n";
        int at = page.indexOf("<script");
        if (at < 0) {
            at = page.lastIndexOf("</body>");
        }
        if (at < 0) {
            return page + snippet;
        }
        return page.substring(0, at) + snippet + page.substring(at);
    }

    /** The placeholder in index.html that carries the policy of the page. */
    static final String CSP_PLACEHOLDER = "__EASYREAD_PARENT_CSP__";

    /**
     * Puts the content security policy of the parent page in place.
     *
     * Without the placeholder there is nothing to fill in, and the page is
     * returned unchanged so it keeps working instead of losing its scripts.
     */
    static String applyParentCsp(String html, String nonce) {
        if (html == null || nonce == null || nonce.length() == 0) {
            return html;
        }
        int at = html.indexOf(CSP_PLACEHOLDER);
        if (at < 0) {
            return html;
        }
        return html.substring(0, at) + parentCsp(nonce)
                + html.substring(at + CSP_PLACEHOLDER.length());
    }

    /**
     * The policy of the parent page.
     *
     * Only the app's own origin may be used, the inline scripts need the
     * nonce and nothing may be loaded from the network.
     */
    static String parentCsp(String nonce) {
        return "default-src 'none'; "
                + "script-src 'self' 'nonce-" + nonce + "'; "
                + "style-src 'self' 'unsafe-inline'; "
                + "img-src 'self' data: blob:; "
                + "font-src 'self' data:; "
                + "media-src 'self'; "
                + "connect-src 'self'; "
                + "frame-src 'self'; "
                + "child-src 'self'; "
                + "object-src 'none'; "
                + "base-uri 'none'; "
                + "form-action 'none'";
    }

    /** A fresh random nonce for the content security policy. */
    static String randomNonce() {
        byte[] random = new byte[16];
        new java.security.SecureRandom().nextBytes(random);
        StringBuilder builder = new StringBuilder(random.length * 2);
        for (byte value : random) {
            builder.append(Character.forDigit((value >> 4) & 0xF, 16));
            builder.append(Character.forDigit(value & 0xF, 16));
        }
        return builder.toString();
    }

    /**
     * Returns "allow", "external" or "block" for a WebView navigation.
     * Pure java.net.URI logic so it can be unit-tested on the JVM.
     */
    static String navigationDecision(String url, boolean isMainFrame) {
        if (url == null || url.length() == 0 || url.length() > 8192) {
            return "block";
        }
        final URI uri;
        try {
            uri = new URI(url);
        } catch (Exception error) {
            return "block";
        }
        String scheme = uri.getScheme();
        if (scheme == null) {
            return "block";
        }
        scheme = scheme.toLowerCase(Locale.ROOT);
        String host = uri.getHost();
        if ("https".equals(scheme) && host != null && "easyread.local".equalsIgnoreCase(host)
                && uri.getUserInfo() == null) {
            String path = uri.getPath();
            if (path == null || path.indexOf("..") >= 0) {
                return "block";
            }
            if (isMainFrame) {
                if (path.equals("/") || path.equals("/index.html") || path.startsWith("/assets/")) {
                    return "allow";
                }
                return "block";
            }
            if (path.startsWith("/book/")) {
                return "allow";
            }
            return "block";
        }
        if ("http".equals(scheme) || "https".equals(scheme)) {
            if (host == null || host.length() == 0) {
                return "block";
            }
            return "external";
        }
        return "block";
    }

    private static String sanitizeSegment(String value) {
        return value.replaceAll("[^A-Za-z0-9._-]", "_");
    }

    private WebResourceResponse response(InputStream stream, String mime, String status, String cache) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", cache);
        headers.put("X-Content-Type-Options", "nosniff");
        return new WebResourceResponse(mime, "UTF-8", 200, status, headers, stream);
    }

    private WebResourceResponse notFound() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-cache");
        headers.put("X-Content-Type-Options", "nosniff");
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
