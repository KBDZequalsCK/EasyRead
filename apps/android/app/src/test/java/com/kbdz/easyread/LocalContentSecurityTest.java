package com.kbdz.easyread;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class LocalContentSecurityTest {
    private static final String HTML = "<!DOCTYPE html><html><head></head><body>" +
            "<div id=\"app\"></div><script src=\"app.js\"></script></body></html>";

    @Test
    public void bootTokenInjectedRightBeforeBundleScript() {
        String token = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
        String out = LocalContent.injectBridgeToken(HTML, token);
        int bootAt = out.indexOf("window.__EASYREAD_BOOT_TOKEN__=\"" + token + "\";");
        int bundleAt = out.indexOf("<script src=\"app.js\">");
        assertTrue("token script must be present", bootAt > 0);
        assertTrue("token script must come immediately before bundle script", bundleAt > bootAt);
        assertEquals(out.indexOf("er-boot"), out.lastIndexOf("er-boot"));
        assertFalse("in-memory injection must not mutate original HTML",
                HTML.contains("__EASYREAD_BOOT_TOKEN__"));
    }

    @Test
    public void nonHexTokenIsNeverInjected() {
        String evil = "abc\"></script><script>alert(1)</script>";
        assertEquals(HTML, LocalContent.injectBridgeToken(HTML, evil));
        assertEquals(HTML, LocalContent.injectBridgeToken(HTML, ""));
        assertEquals(HTML, LocalContent.injectBridgeToken(HTML, null));
    }

    @Test
    public void bootTokenFallsBackBeforeBodyEndOrAppends() {
        String noBundle = "<html><body><p>hi</p></body></html>";
        String out = LocalContent.injectBridgeToken(noBundle, "abcd1234");
        assertTrue(out.indexOf("er-boot") < out.lastIndexOf("</body>"));
        String fragment = "<p>only fragment</p>";
        assertTrue(LocalContent.injectBridgeToken(fragment, "abcd1234").startsWith(fragment));
    }

    @Test
    public void parentPageGetsAContentSecurityPolicyWithAFreshNonce() {
        String html = "<html><head><meta http-equiv=\"Content-Security-Policy\" "
                + "content=\"__EASYREAD_PARENT_CSP__\"/></head><body>"
                + "<script src=\"app.js\"></script></body></html>";
        String out = LocalContent.injectBridgeToken(html, "abcd1234");
        assertFalse("the placeholder must be replaced", out.contains("__EASYREAD_PARENT_CSP__"));
        assertTrue("the page must not load anything by default", out.contains("default-src 'none'"));
        assertTrue("scripts are limited to the app itself and the nonce",
                out.contains("script-src 'self' 'nonce-"));
        assertTrue(out.contains("object-src 'none'"));
        assertTrue(out.contains("base-uri 'none'"));
        assertTrue(out.contains("form-action 'none'"));

        int nonceAt = out.indexOf("'nonce-") + 7;
        String nonce = out.substring(nonceAt, out.indexOf('\'', nonceAt));
        assertTrue("the inline token script must carry the nonce of the policy",
                out.contains("nonce=\"" + nonce + "\""));

        String second = LocalContent.injectBridgeToken(html, "abcd1234");
        assertFalse("every page must get its own nonce", second.contains("'nonce-" + nonce + "'"));
    }

    @Test
    public void aPageWithoutThePlaceholderKeepsWorking() {
        String out = LocalContent.injectBridgeToken(HTML, "abcd1234");
        assertTrue("the token must still be injected", out.contains("er-boot"));
        assertFalse(out.contains("__EASYREAD_PARENT_CSP__"));
    }

    @Test
    public void sanitizeRejectsTraversal() {
        assertEquals("app.js", LocalContent.sanitize("app.js"));
        assertEquals("sub/app.js", LocalContent.sanitize("sub/app.js"));
        assertEquals(null, LocalContent.sanitize("../secret"));
        assertEquals(null, LocalContent.sanitize("a/../../b"));
        assertEquals(null, LocalContent.sanitize("a/.."));
        assertEquals(null, LocalContent.sanitize("..\\..\\secret"));
        assertEquals(null, LocalContent.sanitize(""));
        assertEquals(null, LocalContent.sanitize(null));
    }

    @Test
    public void navigationDecisionEnforcesMainAndSubFrameRules() {
        assertEquals("allow", LocalContent.navigationDecision("https://easyread.local/", true));
        assertEquals("allow", LocalContent.navigationDecision("https://easyread.local/index.html", true));
        assertEquals("allow", LocalContent.navigationDecision("https://easyread.local/assets/index.html", true));
        assertEquals("block", LocalContent.navigationDecision("https://easyread.local/book/b1/index.html", true));
        assertEquals("block", LocalContent.navigationDecision("https://easyread.local/files?path=/a", true));

        assertEquals("allow", LocalContent.navigationDecision("https://easyread.local/book/b1/index.html?v=123", false));
        assertEquals("block", LocalContent.navigationDecision("https://easyread.local/assets/index.html", false));
        assertEquals("block", LocalContent.navigationDecision("https://easyread.local/files?path=/data/data/x", false));
        assertEquals("block", LocalContent.navigationDecision("https://easyread.local/book/../assets/index.html", false));

        assertEquals("external", LocalContent.navigationDecision("https://example.com/page", true));
        assertEquals("external", LocalContent.navigationDecision("http://example.com/page", false));
        assertEquals("external", LocalContent.navigationDecision("https://easyread.local@evil.example.com/", true));
        assertEquals("external", LocalContent.navigationDecision("https://easyread.local.evil.example.com/", true));

        assertEquals("block", LocalContent.navigationDecision("javascript:alert(1)", true));
        assertEquals("block", LocalContent.navigationDecision("data:text/html,<script>alert(1)</script>", false));
        assertEquals("block", LocalContent.navigationDecision("intent://scan", true));
        assertEquals("block", LocalContent.navigationDecision("mailto:a@b.c", true));
        assertEquals("block", LocalContent.navigationDecision("about:blank", false));
        assertEquals("block", LocalContent.navigationDecision("", true));
        assertEquals("block", LocalContent.navigationDecision(null, true));
    }

    @Test
    public void cacheHeadersOnlyLongLivedForBookAssets() {
        assertEquals("no-cache", LocalContent.cacheControlForBookPath("index.html"));
        assertEquals("no-cache", LocalContent.cacheControlForBookPath("index.html?x=1.html".substring(0, 10)));
        assertEquals("private, max-age=3600", LocalContent.cacheControlForBookPath("assets/images/p1.png"));
        assertEquals("private, max-age=3600", LocalContent.cacheControlForBookPath("fonts/a.woff2"));
    }
}
