package com.kbdz.easyread;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.Call;
import okhttp3.Headers;
import okhttp3.HttpUrl;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;
import okio.BufferedSink;

/**
 * OkHttp wrapper that exposes arbitrary WebDAV methods to the H5 layer.
 * Request bodies come from a path or an inline string; responses stream into
 * a temporary .part file before an atomic rename, or come back as bounded text.
 */
public class HttpService {
    private static final long MAX_TEXT_BYTES = 32L * 1024 * 1024;
    private static final long MAX_ERROR_TEXT_BYTES = 1024 * 1024;
    private static final int MAX_REDIRECTS = 5;

    /** Where the results of a request go. */
    interface ResultSink {
        void send(String method, String payload);
    }

    private final MainActivity activity;
    private final ResultSink sink;
    private final OkHttpClient client;
    private final ExecutorService executor = Executors.newFixedThreadPool(6);
    private final ConcurrentHashMap<String, Call> inFlight = new ConcurrentHashMap<>();
    private volatile boolean shutdown = false;

    public HttpService(MainActivity activity, android.webkit.WebView webView) {
        this(activity, webView, new ResultSink() {
            @Override
            public void send(String method, String payload) {
                activity.callback(method, payload);
            }
        });
    }

    HttpService(MainActivity activity, android.webkit.WebView webView, ResultSink sink) {
        this.activity = activity;
        this.sink = sink;
        this.client = new OkHttpClient.Builder()
                .connectTimeout(20, TimeUnit.SECONDS)
                .readTimeout(60, TimeUnit.SECONDS)
                .writeTimeout(60, TimeUnit.SECONDS)
                .retryOnConnectionFailure(true)
                // Redirects are handled below so HTTPS downgrade and cross-host
                // credential forwarding rules are enforced in one place.
                .followRedirects(false)
                .followSslRedirects(false)
                .build();
        this.client.dispatcher().setMaxRequests(16);
        this.client.dispatcher().setMaxRequestsPerHost(8);
    }

    /**
     * Pure URL policy for redirect targets: no non-http(s) schemes, no https
     * downgrade to http, no embedded userinfo credentials.
     */
    static boolean isSafeRedirectUrl(String originalUrl, String redirectUrl) {
        try {
            if (originalUrl == null || redirectUrl == null) {
                return false;
            }
            URI from = new URI(originalUrl);
            URI to = new URI(redirectUrl);
            String fromScheme = from.getScheme() == null ? "" : from.getScheme().toLowerCase(Locale.ROOT);
            String toScheme = to.getScheme() == null ? "" : to.getScheme().toLowerCase(Locale.ROOT);
            if (!"http".equals(toScheme) && !"https".equals(toScheme)) {
                return false;
            }
            if ("https".equals(fromScheme) && !"https".equals(toScheme)) {
                return false;
            }
            if (to.getHost() == null || to.getHost().length() == 0 || to.getUserInfo() != null) {
                return false;
            }
            return from.getHost() != null && from.getHost().length() > 0;
        } catch (Exception error) {
            return false;
        }
    }

    static boolean sameOrigin(String firstUrl, String secondUrl) {
        try {
            URI a = new URI(firstUrl);
            URI b = new URI(secondUrl);
            String schemeA = a.getScheme() == null ? "" : a.getScheme().toLowerCase(Locale.ROOT);
            String schemeB = b.getScheme() == null ? "" : b.getScheme().toLowerCase(Locale.ROOT);
            if (!schemeA.equals(schemeB)) {
                return false;
            }
            String hostA = a.getHost() == null ? "" : a.getHost().toLowerCase(Locale.ROOT);
            String hostB = b.getHost() == null ? "" : b.getHost().toLowerCase(Locale.ROOT);
            if (!hostA.equals(hostB)) {
                return false;
            }
            int portA = a.getPort() >= 0 ? a.getPort() : ("https".equals(schemeA) ? 443 : 80);
            int portB = b.getPort() >= 0 ? b.getPort() : ("https".equals(schemeB) ? 443 : 80);
            return portA == portB;
        } catch (Exception error) {
            return false;
        }
    }

    /** The redirect may be followed against the same origin. */
    static final int REDIRECT_FOLLOW = 0;
    /** The redirect leaves the origin and must not be followed. */
    static final int REDIRECT_ABORT = 1;

    /**
     * Decides what happens after a redirect response.
     *
     * Only a redirect that stays on the same origin is followed. A redirect
     * to another host must never receive the request body (a whole book on
     * an upload) and must never receive the credentials, so the request is
     * aborted instead of being replayed somewhere else.
     */
    static int redirectDecision(String currentUrl, String nextUrl) {
        return sameOrigin(currentUrl, nextUrl) ? REDIRECT_FOLLOW : REDIRECT_ABORT;
    }

    /** What a redirect hop is allowed to carry to the next URL. */
    static final class RedirectHop {
        /** Whether the redirect may be followed at all. */
        final boolean follow;
        /** Whether the request body may be replayed. */
        final boolean carryBody;
        /** Whether the credentials may be replayed. */
        final boolean carryCredentials;

        RedirectHop(boolean follow, boolean carryBody, boolean carryCredentials) {
            this.follow = follow;
            this.carryBody = carryBody;
            this.carryCredentials = carryCredentials;
        }
    }

    /**
     * Decides what a redirect hop may carry.
     *
     * A hop that leaves the origin carries nothing at all: the request is
     * aborted, so neither the book body nor the Authorization header can
     * reach the other host. The decision is a pure function so it can be
     * checked on the JVM.
     */
    static RedirectHop redirectHop(String currentUrl, String nextUrl, boolean hasBody,
        boolean hasCredentials) {
        if (redirectDecision(currentUrl, nextUrl) != REDIRECT_FOLLOW) {
            return new RedirectHop(false, false, false);
        }
        return new RedirectHop(true, hasBody, hasCredentials);
    }

    public void cancel(String id) {
        if (id == null) {
            return;
        }
        Call call = inFlight.get(id);
        if (call != null) {
            try {
                call.cancel();
            } catch (Exception ignored) {
            }
        }
    }

    public void request(String id, String method, String url, String headersJson,
                        String bodyPath, String bodyText, String destPath, String contentType) {
        if (shutdown) {
            return;
        }
        final String verb = method == null ? "GET" : method.toUpperCase(Locale.ROOT);
        final String requestId = id;
        final String initialUrl = url;
        final String initialHeaders = headersJson == null ? "{}" : headersJson;
        try {
            executor.execute(() -> executeRequest(requestId, verb, initialUrl, initialHeaders,
                    bodyPath, bodyText, destPath, contentType));
        } catch (Exception rejected) {
            callbackError(requestId, 0, "请求队列已关闭");
        }
    }

    private void executeRequest(String id, String verb, String initialUrl, String headersJson,
                                String bodyPath, String bodyText, String destPath, String contentType) {
        if (shutdown) {
            return;
        }
        String currentUrl = initialUrl;
        String currentVerb = verb;
        File partFile = null;
        int httpStatus = 0;
        try {
            JSONObject headerObject = new JSONObject(headersJson);
            MediaType type = contentType == null || contentType.length() == 0
                    ? null : MediaType.parse(contentType);
            RequestBody initialBody = null;
            if (bodyText != null && bodyText.length() > 0) {
                MediaType effectiveType = type == null ? MediaType.parse("text/plain; charset=utf-8") : type;
                initialBody = RequestBody.create(effectiveType, bodyText.getBytes("UTF-8"));
            } else if (bodyPath != null && bodyPath.length() > 0) {
                File file = AppPaths.check(activity, bodyPath);
                if (!file.isFile()) {
                    throw new IOException("请求文件不存在");
                }
                initialBody = new FileBody(id, file, type);
            }
            RequestBody currentBody = ("GET".equals(currentVerb) || "HEAD".equals(currentVerb))
                    ? null : initialBody;

            int hop = 0;
            boolean stripCredentials = false;
            while (true) {
                if (shutdown) {
                    throw new IOException("应用正在关闭");
                }
                Request.Builder builder = new Request.Builder().url(currentUrl);
                Iterator<String> names = headerObject.keys();
                while (names.hasNext()) {
                    String name = names.next();
                    if (stripCredentials && name.equalsIgnoreCase("Authorization")) {
                        continue;
                    }
                    builder.addHeader(name, headerObject.optString(name, ""));
                }
                if ("GET".equals(currentVerb) || "HEAD".equals(currentVerb)) {
                    currentBody = null;
                }
                Request request = builder.method(currentVerb, currentBody).build();
                Call call = client.newCall(request);
                inFlight.put(id, call);
                Response response = null;
                try {
                    response = call.execute();
                    httpStatus = response.code();
                    int code = httpStatus;
                    if (hop < MAX_REDIRECTS && (code == 301 || code == 302 || code == 303
                            || code == 307 || code == 308)) {
                        String location = response.header("Location");
                        if (location != null && location.length() > 0) {
                            HttpUrl next = request.url().resolve(location);
                            String nextUrl = next != null ? next.toString() : "";
                            response.close();
                            response = null;
                            if (!isSafeRedirectUrl(currentUrl, nextUrl)) {
                                throw new IOException("不安全的重定向");
                            }
                            RedirectHop decision = redirectHop(currentUrl, nextUrl,
                                    currentBody != null, hasAuthorization(headerObject));
                            if (!decision.follow) {
                                // Leaving the origin would hand the book body
                                // and the credentials to another host.
                                throw new IOException("跨源重定向已中止");
                            }
                            if (!decision.carryBody) {
                                currentBody = null;
                            }
                            stripCredentials = !decision.carryCredentials;
                            if (code == 303 || ((code == 301 || code == 302) && "POST".equals(currentVerb))) {
                                currentVerb = "GET";
                                currentBody = null;
                            }
                            currentUrl = nextUrl;
                            hop++;
                            continue;
                        }
                    }

                    JSONObject result = new JSONObject();
                    result.put("id", id);
                    result.put("status", code);
                    result.put("statusText", response.message());
                    JSONObject responseHeaders = new JSONObject();
                    Headers rawHeaders = response.headers();
                    for (int i = 0; i < rawHeaders.size(); i++) {
                        responseHeaders.put(rawHeaders.name(i).toLowerCase(Locale.ROOT), rawHeaders.value(i));
                    }
                    result.put("headers", responseHeaders);

                    ResponseBody responseBody = response.body();
                    long expected = responseBody == null ? 0 : responseBody.contentLength();
                    if (destPath != null && destPath.length() > 0 && response.isSuccessful()
                            && responseBody != null) {
                        File dest = AppPaths.check(activity, destPath);
                        File parent = dest.getParentFile();
                        if (parent != null && !parent.exists()) {
                            parent.mkdirs();
                        }
                        File temporary = new File(dest.getAbsolutePath() + ".part");
                        partFile = temporary;
                        long total = 0;
                        long lastNotify = 0;
                        try (InputStream input = responseBody.byteStream();
                             FileOutputStream output = new FileOutputStream(temporary)) {
                            byte[] buffer = new byte[256 * 1024];
                            int read;
                            while ((read = input.read(buffer)) > 0) {
                                if (shutdown) {
                                    throw new IOException("应用正在关闭");
                                }
                                output.write(buffer, 0, read);
                                total += read;
                                long now = System.currentTimeMillis();
                                if (now - lastNotify > 250) {
                                    lastNotify = now;
                                    progress(id, "down", total, expected);
                                }
                            }
                            output.flush();
                        }
                        if (!renameReplacing(temporary, dest)) {
                            throw new IOException("无法保存下载文件");
                        }
                        partFile = null;
                        result.put("ok", true);
                        result.put("size", total);
                        result.put("text", "");
                        result.put("path", dest.getAbsolutePath());
                    } else {
                        long limit = response.isSuccessful() ? MAX_TEXT_BYTES : MAX_ERROR_TEXT_BYTES;
                        ByteArrayOutputStream collected = new ByteArrayOutputStream();
                        long total = 0;
                        boolean tooLarge = false;
                        if (responseBody != null) {
                            try (InputStream input = responseBody.byteStream()) {
                                byte[] buffer = new byte[64 * 1024];
                                int read;
                                while ((read = input.read(buffer)) > 0) {
                                    total += read;
                                    if (total > limit) {
                                        tooLarge = true;
                                        break;
                                    }
                                    collected.write(buffer, 0, read);
                                }
                            }
                        }
                        if (tooLarge) {
                            result.put("ok", false);
                            result.put("text", "");
                            result.put("size", total);
                            result.put("error", "响应超过大小上限");
                        } else {
                            byte[] bytes = collected.toByteArray();
                            String text;
                            if (response.isSuccessful()) {
                                MediaType mediaType = responseBody != null ? responseBody.contentType() : null;
                                java.nio.charset.Charset charset = mediaType != null
                                        ? mediaType.charset() : null;
                                if (charset != null) {
                                    text = new String(bytes, charset);
                                } else {
                                    text = new String(bytes, StandardCharsets.UTF_8);
                                }
                            } else {
                                text = new String(bytes, StandardCharsets.UTF_8);
                            }
                            result.put("ok", response.isSuccessful());
                            result.put("text", text);
                            result.put("size", bytes.length);
                            if (!response.isSuccessful()) {
                                result.put("error", "HTTP " + code);
                            }
                            if (destPath != null && destPath.length() > 0) {
                                result.put("path", destPath);
                            }
                        }
                    }
                    callback("onHttpResult", result);
                    return;
                } finally {
                    if (response != null) {
                        response.close();
                    }
                    Call active = inFlight.get(id);
                    if (active == call) {
                        inFlight.remove(id);
                    }
                }
            }
        } catch (Exception error) {
            if (partFile != null) {
                try {
                    partFile.delete();
                } catch (Exception ignored) {
                }
            }
            callbackError(id, httpStatus, describe(error));
        }
    }

    private static boolean renameReplacing(File source, File target) {
        try {
            android.system.Os.rename(source.getAbsolutePath(), target.getAbsolutePath());
            return true;
        } catch (Exception error) {
            if (target.exists() && !target.delete()) {
                return false;
            }
            return source.renameTo(target);
        }
    }

    private void callbackError(String id, int status, String message) {
        try {
            JSONObject result = new JSONObject();
            result.put("id", id);
            result.put("ok", false);
            result.put("status", status);
            result.put("error", message);
            callback("onHttpResult", result);
        } catch (Exception ignored) {
        }
    }

    private static boolean hasAuthorization(JSONObject headers) {
        Iterator<String> names = headers.keys();
        while (names.hasNext()) {
            if ("Authorization".equalsIgnoreCase(names.next())) {
                return true;
            }
        }
        return false;
    }

    private static String describe(Exception error) {
        String message = error.getMessage();
        if (message == null || message.length() == 0) {
            message = error.getClass().getSimpleName();
        }
        return message;
    }

    private void progress(String id, String direction, long bytes, long total) {
        try {
            JSONObject payload = new JSONObject();
            payload.put("id", id);
            payload.put("direction", direction);
            payload.put("bytes", bytes);
            payload.put("total", total);
            callback("onHttpProgress", payload);
        } catch (Exception ignored) {
        }
    }

    private void callback(String method, JSONObject payload) {
        if (shutdown) {
            return;
        }
        sink.send(method, payload.toString());
    }

    private class FileBody extends RequestBody {
        private final String id;
        private final File file;
        private final MediaType type;

        FileBody(String id, File file, MediaType type) {
            this.id = id;
            this.file = file;
            this.type = type;
        }

        @Override
        public MediaType contentType() {
            return type == null ? MediaType.parse("application/octet-stream") : type;
        }

        @Override
        public long contentLength() {
            return file.length();
        }

        @Override
        public void writeTo(BufferedSink sink) throws IOException {
            long total = file.length();
            long sent = 0;
            long lastNotify = 0;
            byte[] buffer = new byte[256 * 1024];
            try (InputStream input = new FileInputStream(file)) {
                int read;
                while ((read = input.read(buffer)) > 0) {
                    if (shutdown) {
                        throw new IOException("已取消上传");
                    }
                    sink.write(buffer, 0, read);
                    sent += read;
                    long now = System.currentTimeMillis();
                    if (now - lastNotify > 250) {
                        lastNotify = now;
                        progress(id, "up", sent, total);
                    }
                }
            }
            sink.flush();
        }
    }

    public void shutdown() {
        if (shutdown) {
            return;
        }
        shutdown = true;
        try {
            for (Call call : inFlight.values()) {
                try {
                    call.cancel();
                } catch (Exception ignored) {
                }
            }
            inFlight.clear();
            executor.shutdownNow();
        } catch (Exception ignored) {
        }
        client.dispatcher().executorService().shutdown();
        client.connectionPool().evictAll();
    }
}
