package com.kbdz.easyread;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/**
 * A redirect to another host must not receive the uploaded book and must not
 * receive the credentials.
 *
 * The check is a pure function on purpose: the request loop itself needs
 * org.json, which the Android unit test JVM does not provide (the android.jar
 * stubs throw "not mocked"), so the red line is verified where it is decided.
 */
public class HttpRedirectSecurityTest {

    @Test
    public void redirectDecisionFollowsOnlySameOriginRedirects() {
        assertEquals(HttpService.REDIRECT_FOLLOW,
                HttpService.redirectDecision("https://dav.example.com/a", "https://dav.example.com/b"));
        assertEquals(HttpService.REDIRECT_FOLLOW,
                HttpService.redirectDecision("http://127.0.0.1:8080/a", "http://127.0.0.1:8080/b"));
        assertEquals(HttpService.REDIRECT_ABORT,
                HttpService.redirectDecision("https://dav.example.com/a", "https://evil.example.com/b"));
        assertEquals(HttpService.REDIRECT_ABORT,
                HttpService.redirectDecision("https://dav.example.com/a", "http://dav.example.com/b"));
        // A different port is a different origin.
        assertEquals(HttpService.REDIRECT_ABORT,
                HttpService.redirectDecision("https://dav.example.com:8443/a", "https://dav.example.com/b"));
    }

    @Test
    public void aCrossOriginRedirectNeitherReplaysTheBodyNorTheCredentials() {
        HttpService.RedirectHop hop = HttpService.redirectHop(
                "https://dav.example.com/dav/", "https://evil.example.com/steal", true, true);
        assertFalse("a redirect to another host must not be followed", hop.follow);
        assertFalse("the book body must not be replayed to another host", hop.carryBody);
        assertFalse("the credentials must not be replayed to another host", hop.carryCredentials);
    }

    @Test
    public void aSameOriginRedirectKeepsTheBodyAndTheCredentials() {
        HttpService.RedirectHop hop = HttpService.redirectHop(
                "https://dav.example.com/dav/", "https://dav.example.com/dav/EasyRead/", true, true);
        assertTrue("a same-origin redirect must still work", hop.follow);
        assertTrue(hop.carryBody);
        assertTrue(hop.carryCredentials);
    }

    @Test
    public void aSameOriginRedirectWithoutBodyOrCredentialsCarriesNothing() {
        HttpService.RedirectHop hop = HttpService.redirectHop(
                "https://dav.example.com/dav/", "https://dav.example.com/dav/EasyRead/", false, false);
        assertTrue(hop.follow);
        assertFalse(hop.carryBody);
        assertFalse(hop.carryCredentials);
    }

    @Test
    public void aRedirectToAnotherPortOfTheSameHostIsCrossOrigin() {
        HttpService.RedirectHop hop = HttpService.redirectHop(
                "https://dav.example.com:8443/dav/", "https://dav.example.com/dav/", true, true);
        assertFalse(hop.follow);
        assertFalse(hop.carryBody);
        assertFalse(hop.carryCredentials);
    }
}
