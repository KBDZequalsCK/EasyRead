package com.kbdz.easyread;

import android.content.Context;

import java.io.File;
import java.io.IOException;

/** Shared locations and the sandbox check for every native file operation. */
final class AppPaths {
    private AppPaths() {
    }

    static File dataRoot(Context context) {
        return new File(context.getFilesDir(), "EasyRead");
    }

    static File cacheRoot(Context context) {
        return new File(context.getCacheDir(), "EasyRead");
    }

    static File books(Context context) {
        return new File(dataRoot(context), "Books");
    }

    static File cloudBooks(Context context) {
        return new File(dataRoot(context), "ZenReaderBooks");
    }

    static File cache(Context context, String name) {
        File dir = new File(cacheRoot(context), name);
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    static void prepare(Context context) {
        File[] dirs = {
                dataRoot(context),
                books(context),
                cloudBooks(context),
                cacheRoot(context),
                cache(context, "Reader"),
                cache(context, "Covers"),
                cache(context, "Comic"),
                cache(context, "Pdf"),
                cache(context, "Models"),
                cache(context, "Tmp")
        };
        for (File dir : dirs) {
            if (!dir.exists()) {
                dir.mkdirs();
            }
        }
    }

    static File check(Context context, String path) throws IOException {
        File file = new File(path).getCanonicalFile();
        String target = file.getAbsolutePath();
        for (File root : new File[]{context.getFilesDir(), context.getCacheDir()}) {
            String base = root.getCanonicalPath();
            if (target.equals(base) || target.startsWith(base + File.separator)) {
                return file;
            }
        }
        throw new SecurityException("路径不在应用目录内");
    }

    static String hashName(String value) {
        try {
            java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest(value.getBytes("UTF-8"));
            return Bridge.hex(bytes).substring(0, 24);
        } catch (Exception error) {
            return Integer.toHexString(value.hashCode());
        }
    }
}