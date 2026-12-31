package com.kbdz.easyread;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class HttpAndPdfSecurityTest {
    @Test
    public void redirectSafetyBlocksDowngradeAndDangerousSchemes() {
        assertTrue(HttpService.isSafeRedirectUrl(
                "https://dav.jianguoyun.com/dav/", "https://dav.jianguoyun.com/dav/ZenReader/v1/"));
        assertTrue(HttpService.isSafeRedirectUrl(
                "https://a.example.com/", "http://a.example.com".replace("http:", "https:")));
        assertFalse(HttpService.isSafeRedirectUrl(
                "https://dav.jianguoyun.com/dav/", "http://dav.jianguoyun.com/dav/"));
        assertFalse(HttpService.isSafeRedirectUrl(
                "https://dav.jianguoyun.com/dav/", "http://evil.example.com/"));
        assertFalse(HttpService.isSafeRedirectUrl(
                "https://a.example.com/", "javascript:alert(1)"));
        assertFalse(HttpService.isSafeRedirectUrl(
                "https://a.example.com/", "file:///sdcard/x"));
        assertFalse(HttpService.isSafeRedirectUrl(
                "https://a.example.com/", "https://user:pass@b.example.com/"));
        assertFalse(HttpService.isSafeRedirectUrl("https://a.example.com/", "not a url"));
        assertFalse(HttpService.isSafeRedirectUrl(null, "https://a.example.com/"));
    }

    @Test
    public void sameOriginComparesSchemeHostAndEffectivePort() {
        assertTrue(HttpService.sameOrigin("https://Dav.Example.com/a", "https://dav.example.com:443/b"));
        assertTrue(HttpService.sameOrigin("http://dav.example.com:80/a", "http://dav.example.com/b"));
        assertFalse(HttpService.sameOrigin("https://dav.example.com/a", "http://dav.example.com/a"));
        assertFalse(HttpService.sameOrigin("https://dav.example.com/a", "https://other.example.com/a"));
        assertFalse(HttpService.sameOrigin("https://dav.example.com:8443/a", "https://dav.example.com/a"));
    }

    @Test
    public void pixelBudgetIsNeverExceeded() {
        long budget = 8L * 1024 * 1024;
        int[] normal = PdfService.fitWithinPixelBudget(1000, 1500, 1200, budget);
        assertEquals(1200, normal[0]);
        assertEquals(1800, normal[1]);

        int[] huge = PdfService.fitWithinPixelBudget(10000, 10000, 10000, budget);
        assertTrue(huge[0] >= 1 && huge[1] >= 1);
        assertTrue((long) huge[0] * huge[1] <= budget);

        int[] tall = PdfService.fitWithinPixelBudget(10, 100000, 2400, budget);
        assertTrue(tall[0] >= 1 && tall[1] >= 1);
        assertTrue((long) tall[0] * tall[1] <= budget);

        int[] wide = PdfService.fitWithinPixelBudget(100000, 10, 2400, budget);
        assertTrue(wide[0] >= 1 && wide[1] >= 1);
        assertTrue((long) wide[0] * wide[1] <= budget);
    }
}
