package com.kbdz.easyread;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Renders PDF pages on demand with PdfRenderer and caches them as PNG files.
 * The H5 reader never sees the PDF bytes themselves, only the rendered pages,
 * which keeps memory bounded even for very large documents.
 */
public class PdfService {
    private final MainActivity activity;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Map<String, Holder> holders = new LinkedHashMap<>(4, 0.75f, true);

    public PdfService(MainActivity activity, android.webkit.WebView webView) {
        this.activity = activity;
    }

    private static class Holder {
        ParcelFileDescriptor descriptor;
        PdfRenderer renderer;

        void close() {
            try {
                if (renderer != null) {
                    renderer.close();
                }
            } catch (Exception ignored) {
            }
            try {
                if (descriptor != null) {
                    descriptor.close();
                }
            } catch (Exception ignored) {
            }
            renderer = null;
            descriptor = null;
        }
    }

    public void info(String id, String path) {
        executor.execute(() -> {
            JSONObject result = new JSONObject();
            try {
                File file = AppPaths.check(activity, path);
                Holder holder = holderFor(file);
                int pages;
                synchronized (holder) {
                    pages = holder.renderer.getPageCount();
                }
                int width = 0;
                int height = 0;
                if (pages > 0) {
                    synchronized (holder) {
                        PdfRenderer.Page page = holder.renderer.openPage(0);
                        try {
                            width = page.getWidth();
                            height = page.getHeight();
                        } finally {
                            page.close();
                        }
                    }
                }
                result.put("id", id);
                result.put("ok", true);
                result.put("pages", pages);
                result.put("width", width);
                result.put("height", height);
            } catch (Exception error) {
                try {
                    result.put("id", id);
                    result.put("ok", false);
                    result.put("error", message(error));
                } catch (Exception ignored) {
                }
            }
            callback("onPdfInfo", result);
        });
    }

    public void page(String id, String path, int index, int width) {
        executor.execute(() -> {
            JSONObject result = new JSONObject();
            try {
                File file = AppPaths.check(activity, path);
                int requested = Math.max(320, Math.min(width, 2400));
                File cacheDir = new File(AppPaths.cache(activity, "Pdf"), AppPaths.hashName(file.getAbsolutePath()));
                if (!cacheDir.exists()) {
                    cacheDir.mkdirs();
                }
                File target = new File(cacheDir, requested + "-" + index + ".png");
                if (!target.isFile() || target.length() == 0) {
                    Holder holder = holderFor(file);
                    synchronized (holder) {
                        PdfRenderer renderer = holder.renderer;
                        if (index < 0 || index >= renderer.getPageCount()) {
                            throw new IllegalArgumentException("页码超出范围");
                        }
                        PdfRenderer.Page page = renderer.openPage(index);
                        Bitmap bitmap = null;
                        try {
                            int pageWidth = page.getWidth();
                            int pageHeight = page.getHeight();
                            int targetWidth = requested;
                            int targetHeight = Math.max(1, Math.round(targetWidth * (float) pageHeight / Math.max(1, pageWidth)));
                            if ((long) targetWidth * (long) targetHeight > 24L * 1024 * 1024) {
                                float scale = (float) Math.sqrt((24.0 * 1024 * 1024) / ((double) targetWidth * targetHeight));
                                targetWidth = Math.max(240, Math.round(targetWidth * scale));
                                targetHeight = Math.max(1, Math.round(targetWidth * (float) pageHeight / Math.max(1, pageWidth)));
                            }
                            bitmap = Bitmap.createBitmap(targetWidth, targetHeight, Bitmap.Config.ARGB_8888);
                            bitmap.eraseColor(Color.WHITE);
                            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                            try (FileOutputStream output = new FileOutputStream(target)) {
                                bitmap.compress(Bitmap.CompressFormat.PNG, 90, output);
                            }
                        } finally {
                            if (bitmap != null) {
                                bitmap.recycle();
                            }
                            page.close();
                        }
                    }
                }
                android.graphics.BitmapFactory.Options options = new android.graphics.BitmapFactory.Options();
                options.inJustDecodeBounds = true;
                android.graphics.BitmapFactory.decodeFile(target.getAbsolutePath(), options);
                result.put("id", id);
                result.put("ok", true);
                result.put("index", index);
                result.put("path", target.getAbsolutePath());
                result.put("width", options.outWidth);
                result.put("height", options.outHeight);
            } catch (Exception error) {
                try {
                    result.put("id", id);
                    result.put("ok", false);
                    result.put("index", index);
                    result.put("error", message(error));
                } catch (Exception ignored) {
                }
            }
            callback("onPdfPage", result);
        });
    }

    public void clear(String path) {
        executor.execute(() -> {
            try {
                File file = AppPaths.check(activity, path);
                String key = file.getAbsolutePath();
                Holder holder = holders.remove(key);
                if (holder != null) {
                    holder.close();
                }
                deleteRecursive(new File(AppPaths.cache(activity, "Pdf"), AppPaths.hashName(key)));
            } catch (Exception ignored) {
            }
        });
    }

    private Holder holderFor(File file) throws Exception {
        String key = file.getAbsolutePath();
        Holder holder = holders.get(key);
        if (holder != null) {
            return holder;
        }
        ParcelFileDescriptor descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
        holder = new Holder();
        holder.descriptor = descriptor;
        holder.renderer = new PdfRenderer(descriptor);
        holders.put(key, holder);
        while (holders.size() > 2) {
            Iterator<Map.Entry<String, Holder>> iterator = holders.entrySet().iterator();
            if (!iterator.hasNext()) {
                break;
            }
            Map.Entry<String, Holder> eldest = iterator.next();
            if (eldest.getKey().equals(key)) {
                break;
            }
            eldest.getValue().close();
            iterator.remove();
        }
        return holder;
    }

    private static void deleteRecursive(File file) {
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursive(child);
                }
            }
        }
        file.delete();
    }

    private static String message(Exception error) {
        String message = error.getMessage();
        if (message == null || message.length() == 0) {
            return error.getClass().getSimpleName();
        }
        return message;
    }

    private void callback(String method, JSONObject payload) {
        activity.callback(method, payload.toString());
    }

    public void shutdown() {
        try {
            executor.execute(() -> {
                for (Holder holder : holders.values()) {
                    holder.close();
                }
                holders.clear();
            });
        } catch (Exception ignored) {
        }
        executor.shutdown();
    }
}