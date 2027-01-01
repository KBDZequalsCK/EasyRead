package com.kbdz.easyread;

import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/**
 * Keeps the page caches of the PDF and CBZ readers inside a size budget.
 *
 * The rendered pages of a comic or a PDF are written to the app cache and
 * were never removed again, so reading a few big books filled the device.
 * The oldest pages are dropped first, and the page that was just rendered is
 * never removed.
 *
 * The decision itself is a pure function over the file list so it can be
 * unit-tested on the JVM without touching the file system.
 */
final class CacheTrim {
    private CacheTrim() {
    }

    /** One cached file with the two numbers the trim decision needs. */
    static final class Entry {
        final String path;
        final long size;
        final long modified;

        Entry(String path, long size, long modified) {
            this.path = path;
            this.size = size;
            this.modified = modified;
        }
    }

    /**
     * Chooses the files to delete, oldest first.
     *
     * Files are removed until both limits hold again. The file that was
     * just written is never removed, not even when it is the oldest one.
     */
    static List<String> selectForDeletion(List<Entry> entries, long maxBytes, int maxFiles,
        String keepPath) {
        List<String> chosen = new ArrayList<>();
        if (entries == null || entries.isEmpty()) {
            return chosen;
        }
        long limitBytes = Math.max(0L, maxBytes);
        int limitFiles = Math.max(0, maxFiles);
        long totalBytes = 0L;
        for (Entry entry : entries) {
            totalBytes += Math.max(0L, entry.size);
        }
        if (entries.size() <= limitFiles && totalBytes <= limitBytes) {
            return chosen;
        }
        List<Entry> sorted = new ArrayList<>(entries);
        Collections.sort(sorted, new Comparator<Entry>() {
            @Override
            public int compare(Entry left, Entry right) {
                int byAge = Long.compare(left.modified, right.modified);
                if (byAge != 0) {
                    return byAge;
                }
                return left.path.compareTo(right.path);
            }
        });
        int remaining = entries.size();
        for (Entry entry : sorted) {
            if (remaining <= limitFiles && totalBytes <= limitBytes) {
                break;
            }
            if (entry.path.equals(keepPath)) {
                continue;
            }
            chosen.add(entry.path);
            totalBytes -= Math.max(0L, entry.size);
            remaining--;
        }
        return chosen;
    }

    /** Removes the cached files that exceed the budget, oldest first. */
    static void trim(File root, long maxBytes, int maxFiles, File keep) {
        try {
            if (root == null || !root.isDirectory()) {
                return;
            }
            List<Entry> entries = new ArrayList<>();
            collect(root, 0, entries);
            String keepPath = keep == null ? "" : keep.getAbsolutePath();
            List<String> doomed = selectForDeletion(entries, maxBytes, maxFiles, keepPath);
            for (int i = 0; i < doomed.size(); i++) {
                try {
                    new File(doomed.get(i)).delete();
                } catch (Exception ignored) {
                }
            }
        } catch (Exception ignored) {
        }
    }

    private static void collect(File dir, int depth, List<Entry> out) {
        if (dir == null || depth > 2 || !dir.isDirectory()) {
            return;
        }
        File[] children = dir.listFiles();
        if (children == null) {
            return;
        }
        for (File child : children) {
            if (child.isDirectory()) {
                collect(child, depth + 1, out);
            } else {
                out.add(new Entry(child.getAbsolutePath(), child.length(), child.lastModified()));
            }
        }
    }
}
