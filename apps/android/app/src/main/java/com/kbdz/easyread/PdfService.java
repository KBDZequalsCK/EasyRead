package com.kbdz.easyread;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Renders PDF pages on demand with PdfRenderer and caches them as JPEG files.
 * PdfRenderer itself only accepts ARGB_8888 bitmaps, so memory pressure is
 * bounded with a strict pixel budget and white background fill; JPEG q85
 * keeps the on-disk page cache compact.
 */
public class PdfService {
    private static final long MAX_BITMAP_PIXELS = 8L * 1024 * 1024;
    private static final long MAX_CACHE_BYTES = 200L * 1024 * 1024;
    private static final int MAX_CACHE_FILES = 600;

    private final MainActivity activity;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Map<String, Holder> holders = new LinkedHashMap<>(4, 0.75f, true);
    private volatile boolean shutdown = false;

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

    /**
     * Fits (requestedWidth, scaledHeight) inside maxPixels without ever
     * exceeding maxPixels. Pure math, unit-tested on the JVM.
     */
    static int[] fitWithinPixelBudget(int pageWidth, int pageHeight, int requestedWidth, long maxPixels) {
        int safePageWidth = Math.max(1, pageWidth);
        int safePageHeight = Math.max(1, pageHeight);
        long budget = Math.max(1, maxPixels);
        int width = Math.max(1, requestedWidth);
        int height = Math.max(1, (int) Math.floor((double) width * safePageHeight / safePageWidth));
        if ((long) width * height > budget) {
            double scale = Math.sqrt((double) budget / ((double) width * height));
            width = Math.max(1, (int) Math.floor(width * scale));
            height = Math.max(1, (int) Math.floor((double) width * safePageHeight / safePageWidth));
            while ((long) width * height > budget && width > 1) {
                width--;
                height = Math.max(1, (int) Math.floor((double) width * safePageHeight / safePageWidth));
            }
            if ((long) width * height > budget) {
                height = 1;
            }
        }
        return new int[]{width, height};
    }

    public void info(String id, String path) {
        if (shutdown) {
            return;
        }
        executor.execute(() -> {
            if (shutdown) {
                return;
            }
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
            if (!shutdown) {
                callback("onPdfInfo", result);
            }
        });
    }

    public void page(String id, String path, int index, int width) {
        if (shutdown) {
            return;
        }
        executor.execute(() -> {
            if (shutdown) {
                return;
            }
            JSONObject result = new JSONObject();
            File partFile = null;
            try {
                File file = AppPaths.check(activity, path);
                int requested = Math.max(320, Math.min(width, 2400));
                File cacheDir = new File(AppPaths.cache(activity, "Pdf"), AppPaths.hashName(file.getAbsolutePath()));
                if (!cacheDir.exists()) {
                    cacheDir.mkdirs();
                }
                File target = new File(cacheDir, requested + "-" + index + ".jpg");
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
                            int[] fitted = fitWithinPixelBudget(page.getWidth(), page.getHeight(),
                                    requested, MAX_BITMAP_PIXELS);
                            int targetWidth = fitted[0];
                            int targetHeight = fitted[1];
                            // PdfRenderer rejects non-ARGB_8888 bitmaps ("Unsupported pixel format").
                            bitmap = Bitmap.createBitmap(targetWidth, targetHeight, Bitmap.Config.ARGB_8888);
                            bitmap.eraseColor(Color.WHITE);
                            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                            partFile = new File(cacheDir, requested + "-" + index + ".jpg.part");
                            try (FileOutputStream output = new FileOutputStream(partFile)) {
                                bitmap.compress(Bitmap.CompressFormat.JPEG, 85, output);
                                output.flush();
                            }
                            if (target.exists()) {
                                target.delete();
                            }
                            if (!partFile.renameTo(target)) {
                                throw new IllegalStateException("无法写入 PDF 缓存");
                            }
                            partFile = null;
                        } finally {
                            if (bitmap != null) {
                                bitmap.recycle();
                            }
                            page.close();
                            if (partFile != null && partFile.exists()) {
                                partFile.delete();
                            }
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
                trimCache(AppPaths.cache(activity, "Pdf"), MAX_CACHE_BYTES, MAX_CACHE_FILES, target);
            } catch (Exception error) {
                if (partFile != null && partFile.exists()) {
                    partFile.delete();
                }
                try {
                    result.put("id", id);
                    result.put("ok", false);
                    result.put("index", index);
                    result.put("error", message(error));
                } catch (Exception ignored) {
                }
            }
            if (!shutdown) {
                callback("onPdfPage", result);
            }
        });
    }

    private static void trimCache(File root, long maxBytes, int maxFiles, File keep) {
        try {
            List<File> files = new ArrayList<>();
            collectFiles(root, 0, files);
            long totalBytes = 0;
            for (File file : files) {
                totalBytes += file.length();
            }
            if (files.size() <= maxFiles && totalBytes <= maxBytes) {
                return;
            }
            files.sort(Comparator.comparingLong(File::lastModified));
            String keepPath = keep.getAbsolutePath();
            int remainingCount = files.size();
            for (File file : files) {
                if (remainingCount <= maxFiles && totalBytes <= maxBytes) {
                    break;
                }
                if (file.getAbsolutePath().equals(keepPath)) {
                    continue;
                }
                long length = file.length();
                if (file.delete()) {
                    totalBytes -= length;
                    remainingCount--;
                }
            }
        } catch (Exception ignored) {
        }
    }

    private static void collectFiles(File dir, int depth, List<File> out) {
        if (dir == null || depth > 2 || !dir.isDirectory()) {
            return;
        }
        File[] entries = dir.listFiles();
        if (entries == null) {
            return;
        }
        for (File entry : entries) {
            if (entry.isDirectory()) {
                collectFiles(entry, depth + 1, out);
            } else {
                out.add(entry);
            }
        }
    }

    public void clear(String path) {
        try {
            executor.execute(() -> {
                try {
                    File file = AppPaths.check(activity, path);
                    String key = file.getAbsolutePath();
                    synchronized (holders) {
                        Holder holder = holders.remove(key);
                        if (holder != null) {
                            holder.close();
                        }
                    }
                    deleteRecursive(new File(AppPaths.cache(activity, "Pdf"), AppPaths.hashName(key)));
                } catch (Exception ignored) {
                }
            });
        } catch (Exception ignored) {
        }
    }

    private Holder holderFor(File file) throws Exception {
        String key = file.getAbsolutePath();
        synchronized (holders) {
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
        if (shutdown) {
            return;
        }
        shutdown = true;
        executor.shutdownNow();
        synchronized (holders) {
            for (Holder holder : holders.values()) {
                holder.close();
            }
            holders.clear();
        }
    }
}
