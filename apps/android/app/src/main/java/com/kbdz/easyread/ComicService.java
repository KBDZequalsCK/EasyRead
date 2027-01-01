package com.kbdz.easyread;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * Lists and extracts CBZ pages with java.util.zip so a comic can be read
 * without unpacking the whole archive or loading it into the WebView.
 */
public class ComicService {
    private static final String[] IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"};
    /** Upper bound for the rendered page cache of all comics. */
    static final long MAX_CACHE_BYTES = 200L * 1024 * 1024;
    /** Upper bound for the number of rendered page files. */
    static final int MAX_CACHE_FILES = 600;

    private final MainActivity activity;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile boolean shutdown = false;
    private final Map<String, Listing> listings = new LinkedHashMap<String, Listing>(4, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Listing> eldest) {
            return size() > 4;
        }
    };

    public ComicService(MainActivity activity, android.webkit.WebView webView) {
        this.activity = activity;
    }

    private static class Listing {
        long size;
        long modified;
        List<String> entries = new ArrayList<>();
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
                Listing listing = listingFor(file);
                result.put("id", id);
                result.put("ok", true);
                result.put("pages", listing.entries.size());
            } catch (Exception error) {
                try {
                    result.put("id", id);
                    result.put("ok", false);
                    result.put("error", message(error));
                } catch (Exception ignored) {
                }
            }
            if (!shutdown) {
                callback("onComicInfo", result);
            }
        });
    }

    public void clear(String path) {
        if (shutdown) {
            return;
        }
        try {
            executor.execute(() -> {
                try {
                    File file = AppPaths.check(activity, path);
                    synchronized (listings) {
                        listings.remove(file.getAbsolutePath());
                    }
                    deleteRecursive(new File(AppPaths.cache(activity, "Comic"),
                            AppPaths.hashName(file.getAbsolutePath())));
                } catch (Exception ignored) {
                }
            });
        } catch (Exception ignored) {
        }
    }

    private static void deleteRecursive(File file) {
        if (file == null || !file.exists()) {
            return;
        }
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

    public void page(String id, String path, int index) {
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
                Listing listing = listingFor(file);
                if (index < 0 || index >= listing.entries.size()) {
                    throw new IllegalArgumentException("页码超出范围");
                }
                String entryName = listing.entries.get(index);
                String extension = extensionOf(entryName);
                File cacheDir = new File(AppPaths.cache(activity, "Comic"), AppPaths.hashName(file.getAbsolutePath()));
                if (!cacheDir.exists()) {
                    cacheDir.mkdirs();
                }
                File target = new File(cacheDir, index + extension);
                if (!target.isFile() || target.length() == 0) {
                    File temporary = new File(cacheDir, index + extension + ".part");
                    try (ZipFile zip = new ZipFile(file)) {
                        ZipEntry entry = zip.getEntry(entryName);
                        if (entry == null) {
                            throw new IllegalArgumentException("找不到图片页");
                        }
                        try (InputStream input = zip.getInputStream(entry);
                             FileOutputStream output = new FileOutputStream(temporary)) {
                            byte[] buffer = new byte[128 * 1024];
                            int read;
                            while ((read = input.read(buffer)) > 0) {
                                output.write(buffer, 0, read);
                            }
                        }
                    }
                    if (!temporary.renameTo(target)) {
                        temporary.delete();
                        throw new IllegalStateException("无法写入图片缓存");
                    }
                }
                android.graphics.BitmapFactory.Options options = new android.graphics.BitmapFactory.Options();
                options.inJustDecodeBounds = true;
                android.graphics.BitmapFactory.decodeFile(target.getAbsolutePath(), options);
                result.put("id", id);
                result.put("ok", true);
                result.put("index", index);
                result.put("path", target.getAbsolutePath());
                result.put("entry", entryName);
                result.put("width", options.outWidth);
                result.put("height", options.outHeight);
                // The page cache is bounded so reading many comics cannot fill
                // the device; the oldest pages are dropped first.
                CacheTrim.trim(AppPaths.cache(activity, "Comic"), MAX_CACHE_BYTES,
                        MAX_CACHE_FILES, target);
            } catch (Exception error) {
                try {
                    result.put("id", id);
                    result.put("ok", false);
                    result.put("index", index);
                    result.put("error", message(error));
                } catch (Exception ignored) {
                }
            }
            if (!shutdown) {
                callback("onComicPage", result);
            }
        });
    }

    private Listing listingFor(File file) throws Exception {
        String key = file.getAbsolutePath();
        synchronized (listings) {
            Listing cached = listings.get(key);
            if (cached != null && cached.size == file.length() && cached.modified == file.lastModified()) {
                return cached;
            }
        }
        Listing listing = new Listing();
        listing.size = file.length();
        listing.modified = file.lastModified();
        try (ZipFile zip = new ZipFile(file)) {
            Enumeration<? extends ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                if (!entry.isDirectory() && isComicImage(entry.getName())) {
                    listing.entries.add(entry.getName());
                }
            }
        }
        Collections.sort(listing.entries, ComicService::naturalCompare);
        synchronized (listings) {
            listings.put(key, listing);
        }
        return listing;
    }

    private static boolean isComicImage(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.startsWith("__macosx/") || lower.startsWith(".")) {
            return false;
        }
        for (String extension : IMAGE_EXTENSIONS) {
            if (lower.endsWith(extension)) {
                return true;
            }
        }
        return false;
    }

    private static String extensionOf(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        for (String extension : IMAGE_EXTENSIONS) {
            if (lower.endsWith(extension)) {
                return extension;
            }
        }
        return ".img";
    }

    /** Compares runs of digits numerically so 2.jpg sorts before 10.jpg. */
    static int naturalCompare(String left, String right) {
        int i = 0;
        int j = 0;
        while (i < left.length() && j < right.length()) {
            char a = left.charAt(i);
            char b = right.charAt(j);
            if (Character.isDigit(a) && Character.isDigit(b)) {
                int startA = i;
                int startB = j;
                while (i < left.length() && Character.isDigit(left.charAt(i))) {
                    i++;
                }
                while (j < right.length() && Character.isDigit(right.charAt(j))) {
                    j++;
                }
                String numberA = stripZeros(left.substring(startA, i));
                String numberB = stripZeros(right.substring(startB, j));
                if (numberA.length() != numberB.length()) {
                    return numberA.length() < numberB.length() ? -1 : 1;
                }
                int compared = numberA.compareTo(numberB);
                if (compared != 0) {
                    return compared < 0 ? -1 : 1;
                }
                continue;
            }
            char lowerA = Character.toLowerCase(a);
            char lowerB = Character.toLowerCase(b);
            if (lowerA != lowerB) {
                return lowerA < lowerB ? -1 : 1;
            }
            i++;
            j++;
        }
        return Integer.compare(left.length() - i, right.length() - j);
    }

    private static String stripZeros(String value) {
        int start = 0;
        while (start < value.length() - 1 && value.charAt(start) == '0') {
            start++;
        }
        return value.substring(start);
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
        shutdown = true;
        executor.shutdownNow();
        synchronized (listings) {
            listings.clear();
        }
    }
}