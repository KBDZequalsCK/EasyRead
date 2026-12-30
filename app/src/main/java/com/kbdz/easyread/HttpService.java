package com.kbdz.easyread;

import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.Call;
import okhttp3.Headers;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;
import okio.BufferedSink;

/**
 * OkHttp wrapper that exposes arbitrary WebDAV methods to the H5 layer.
 * Request bodies come from a path, an inline string, or a small Base64
 * payload; responses either stream into a file or come back as text.
 */
public class HttpService {
    private final MainActivity activity;
    private final OkHttpClient client;
    private final ExecutorService executor = Executors.newFixedThreadPool(3);
    private final Handler main = new Handler(Looper.getMainLooper());

    public HttpService(MainActivity activity, android.webkit.WebView webView) {
        this.activity = activity;
        this.client = new OkHttpClient.Builder()
                .connectTimeout(20, TimeUnit.SECONDS)
                .readTimeout(180, TimeUnit.SECONDS)
                .writeTimeout(300, TimeUnit.SECONDS)
                .retryOnConnectionFailure(true)
                .followRedirects(true)
                .build();
    }

    public void request(String id, String method, String url, String headersJson,
                        String bodyPath, String bodyText, String destPath, String contentType) {
        final String verb = method == null ? "GET" : method.toUpperCase();
        executor.execute(() -> {
            JSONObject result = new JSONObject();
            try {
                result.put("id", id);
                Request.Builder builder = new Request.Builder().url(url);
                JSONObject headers = new JSONObject(headersJson == null ? "{}" : headersJson);
                Iterator<String> names = headers.keys();
                while (names.hasNext()) {
                    String name = names.next();
                    builder.addHeader(name, headers.optString(name, ""));
                }

                MediaType type = contentType == null || contentType.length() == 0
                        ? null : MediaType.parse(contentType);
                RequestBody body = null;
                if (bodyText != null && bodyText.length() > 0) {
                    body = RequestBody.create(type == null ? MediaType.parse("text/plain; charset=utf-8") : type,
                            bodyText.getBytes("UTF-8"));
                } else if (bodyPath != null && bodyPath.length() > 0) {
                    File file = AppPaths.check(activity, bodyPath);
                    if (!file.isFile()) {
                        throw new IOException("请求文件不存在");
                    }
                    body = new FileBody(id, file, type);
                }
                if (("GET".equals(verb) || "HEAD".equals(verb)) && body != null) {
                    body = null;
                }
                builder.method(verb, body);

                try (Response response = client.newCall(builder.build()).execute()) {
                    result.put("status", response.code());
                    result.put("ok", response.isSuccessful());
                    result.put("statusText", response.message());
                    JSONObject responseHeaders = new JSONObject();
                    Headers rawHeaders = response.headers();
                    for (int i = 0; i < rawHeaders.size(); i++) {
                        responseHeaders.put(rawHeaders.name(i), rawHeaders.value(i));
                    }
                    result.put("headers", responseHeaders);
                    ResponseBody responseBody = response.body();
                    long expected = responseBody == null ? 0 : responseBody.contentLength();
                    if (destPath != null && destPath.length() > 0 && responseBody != null) {
                        File dest = AppPaths.check(activity, destPath);
                        File parent = dest.getParentFile();
                        if (parent != null && !parent.exists()) {
                            parent.mkdirs();
                        }
                        long total = 0;
                        long lastNotify = 0;
                        try (InputStream input = responseBody.byteStream();
                             java.io.FileOutputStream output = new java.io.FileOutputStream(dest)) {
                            byte[] buffer = new byte[256 * 1024];
                            int read;
                            while ((read = input.read(buffer)) > 0) {
                                output.write(buffer, 0, read);
                                total += read;
                                long now = System.currentTimeMillis();
                                if (now - lastNotify > 250) {
                                    lastNotify = now;
                                    progress(id, "down", total, expected);
                                }
                            }
                        }
                        result.put("size", total);
                        result.put("path", dest.getAbsolutePath());
                    } else if (responseBody != null) {
                        String text = responseBody.string();
                        if (text.length() > 8 * 1024 * 1024) {
                            text = text.substring(0, 8 * 1024 * 1024);
                        }
                        result.put("text", text);
                        result.put("size", text.getBytes("UTF-8").length);
                    } else {
                        result.put("text", "");
                        result.put("size", 0);
                    }
                    callback("onHttpResult", result);
                }
            } catch (Exception error) {
                try {
                    result.put("id", id);
                    result.put("ok", false);
                    result.put("status", 0);
                    result.put("error", describe(error));
                    callback("onHttpResult", result);
                } catch (Exception ignored) {
                }
            }
        });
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
        activity.callback(method, payload.toString());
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
        try {
            executor.shutdownNow();
        } catch (Exception ignored) {
        }
        client.dispatcher().executorService().shutdown();
        client.connectionPool().evictAll();
    }
}