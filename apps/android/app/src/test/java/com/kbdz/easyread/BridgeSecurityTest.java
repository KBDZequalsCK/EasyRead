package com.kbdz.easyread;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.webkit.JavascriptInterface;

import org.junit.Test;

import java.lang.reflect.Method;
import java.util.HashSet;
import java.util.Set;

public class BridgeSecurityTest {
    @Test
    public void tokenComparisonRejectsNullAndWrongTokens() {
        String expected = "0123456789abcdef0123456789abcdef";
        assertTrue(Bridge.isValidTokenValue(expected, expected));
        assertFalse(Bridge.isValidTokenValue(expected, expected + "0"));
        assertFalse(Bridge.isValidTokenValue(expected, "0123456789abcdef0123456789abcdeg"));
        assertFalse(Bridge.isValidTokenValue(expected, ""));
        assertFalse(Bridge.isValidTokenValue(null, expected));
        assertFalse(Bridge.isValidTokenValue(expected, null));
    }

    @Test
    public void secretKeysRejectTraversalAndControlCharacters() {
        assertTrue(Bridge.isValidSecretKey("webdav.password"));
        assertFalse(Bridge.isValidSecretKey(""));
        assertFalse(Bridge.isValidSecretKey(null));
        assertFalse(Bridge.isValidSecretKey("../shared_prefs/x"));
        assertFalse(Bridge.isValidSecretKey("a b"));
        assertFalse(Bridge.isValidSecretKey("a\nb"));
        StringBuilder longKey = new StringBuilder();
        for (int i = 0; i < 129; i++) longKey.append('a');
        assertFalse(Bridge.isValidSecretKey(longKey.toString()));
    }

    @Test
    public void everyJavascriptInterfaceMethodTakesTokenFirstAndNamesAreUnique() throws Exception {
        Method[] methods = Bridge.class.getDeclaredMethods();
        int bridgeMethodCount = 0;
        Set<String> names = new HashSet<>();
        for (Method method : methods) {
            boolean exposed = method.getAnnotation(JavascriptInterface.class) != null
                    || method.isAnnotationPresent(JavascriptInterface.class);
            if (!exposed) {
                continue;
            }
            bridgeMethodCount++;
            assertTrue("Bridge method must be public: " + method.getName(),
                    java.lang.reflect.Modifier.isPublic(method.getModifiers()));
            Class<?>[] params = method.getParameterTypes();
            assertTrue("Method " + method.getName() + " must have token first",
                    params.length >= 1 && params[0] == String.class);
            assertTrue("Duplicate bridge method name (overloads break JS bridge): " + method.getName(),
                    names.add(method.getName()));
        }
        assertTrue("Expected at least 30 bridge methods, found " + bridgeMethodCount,
                bridgeMethodCount >= 30);

        // Token accessors and lifecycle methods must never be exposed to JS.
        for (String helper : new String[]{"tokenValue", "isValidToken", "isValidTokenValue", "shutdown"}) {
            for (Method method : methods) {
                if (method.getName().equals(helper)) {
                    assertFalse(method.getName() + " must not be @JavascriptInterface",
                            method.isAnnotationPresent(JavascriptInterface.class));
                }
            }
        }
        assertNotNull(Bridge.class.getMethod("version", String.class));
        assertNotNull(Bridge.class.getMethod("debugFlag", String.class));
        assertNotNull(Bridge.class.getMethod("readChunkBase64", String.class, String.class, long.class, int.class));
        assertNotNull(Bridge.class.getMethod("sha256Async", String.class, String.class, String.class));
        assertNotNull(Bridge.class.getMethod("httpCancel", String.class, String.class));
        assertNotNull(Bridge.class.getMethod("secretPut", String.class, String.class, String.class));
        assertNotNull(Bridge.class.getMethod("secretGet", String.class, String.class));
        assertNotNull(Bridge.class.getMethod("secretDelete", String.class, String.class));
    }

    @Test
    public void hexEncodesBytes() {
        assertEquals("00ff10", Bridge.hex(new byte[]{0, (byte) 0xff, 0x10}));
    }
}
