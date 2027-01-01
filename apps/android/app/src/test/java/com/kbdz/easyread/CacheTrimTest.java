package com.kbdz.easyread;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * The rendered page caches of the comic and PDF readers must stay inside a
 * size budget, and the page that was just rendered must survive the trim.
 */
public class CacheTrimTest {

    private static CacheTrim.Entry entry(String path, long size, long modified) {
        return new CacheTrim.Entry(path, size, modified);
    }

    @Test
    public void nothingIsRemovedWhileTheBudgetHolds() {
        List<CacheTrim.Entry> entries = Arrays.asList(
                entry("/a/1.jpg", 100, 10),
                entry("/a/2.jpg", 100, 20));
        assertTrue(CacheTrim.selectForDeletion(entries, 1000, 10, "/a/2.jpg").isEmpty());
        assertTrue(CacheTrim.selectForDeletion(entries, 1000, 10, "").isEmpty());
    }

    @Test
    public void theOldestFilesAreRemovedWhenTheFileCountIsExceeded() {
        List<CacheTrim.Entry> entries = Arrays.asList(
                entry("/a/old.jpg", 10, 10),
                entry("/a/mid.jpg", 10, 20),
                entry("/a/new.jpg", 10, 30));
        List<String> doomed = CacheTrim.selectForDeletion(entries, 1000, 2, "/a/new.jpg");
        assertEquals(Arrays.asList("/a/old.jpg"), doomed);
    }

    @Test
    public void theOldestFilesAreRemovedWhenTheByteBudgetIsExceeded() {
        List<CacheTrim.Entry> entries = Arrays.asList(
                entry("/a/old.jpg", 100, 10),
                entry("/a/mid.jpg", 100, 20),
                entry("/a/new.jpg", 100, 30));
        List<String> doomed = CacheTrim.selectForDeletion(entries, 250, 10, "/a/new.jpg");
        assertEquals(Arrays.asList("/a/old.jpg"), doomed);
    }

    @Test
    public void thePageThatWasJustRenderedIsNeverRemoved() {
        List<CacheTrim.Entry> entries = Arrays.asList(
                entry("/a/keep.jpg", 100, 5),
                entry("/a/other.jpg", 100, 50));
        List<String> doomed = CacheTrim.selectForDeletion(entries, 100, 1, "/a/keep.jpg");
        assertEquals(Arrays.asList("/a/other.jpg"), doomed);
        assertTrue(!doomed.contains("/a/keep.jpg"));
    }

    @Test
    public void trimRemovesTheOldFilesOnDisk() throws Exception {
        File root = File.createTempFile("easyread-cache", "");
        assertTrue(root.delete());
        assertTrue(root.mkdirs());
        File nested = new File(root, "book");
        assertTrue(nested.mkdirs());
        try {
            List<String> names = Arrays.asList("1.jpg", "2.jpg", "3.jpg");
            List<CacheTrim.Entry> entries = new ArrayList<>();
            for (int i = 0; i < names.size(); i++) {
                File file = new File(nested, names.get(i));
                try (FileOutputStream output = new FileOutputStream(file)) {
                    output.write("0123456789".getBytes(StandardCharsets.UTF_8));
                }
                assertTrue(file.setLastModified(1000L + i));
                entries.add(new CacheTrim.Entry(file.getAbsolutePath(), file.length(),
                        file.lastModified()));
            }
            File keep = new File(nested, "3.jpg");
            // Three pages of ten bytes each, but only 25 bytes may stay.
            CacheTrim.trim(root, 25, 100, keep);
            assertTrue("the newest page must survive", keep.isFile());
            assertEquals("only the pages over the budget are removed", 2, countFiles(nested));
        } finally {
            deleteRecursive(root);
        }
    }

    private static int countFiles(File dir) {
        File[] children = dir.listFiles();
        if (children == null) {
            return 0;
        }
        int total = 0;
        for (File child : children) {
            total += child.isDirectory() ? countFiles(child) : 1;
        }
        return total;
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
}
