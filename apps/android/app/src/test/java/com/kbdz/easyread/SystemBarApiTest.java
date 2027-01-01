package com.kbdz.easyread;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/**
 * The window API levels the app supports. minSdk is 24, so anything that only
 * exists on a later platform has to be guarded before it is called.
 */
public class SystemBarApiTest {
    @Test
    public void navigationBarDividerColourNeedsApi28() {
        assertFalse(MainActivity.shouldSetNavigationBarDividerColor(24));
        assertFalse(MainActivity.shouldSetNavigationBarDividerColor(25));
        assertFalse(MainActivity.shouldSetNavigationBarDividerColor(26));
        assertFalse(MainActivity.shouldSetNavigationBarDividerColor(27));
        assertTrue(MainActivity.shouldSetNavigationBarDividerColor(28));
        assertTrue(MainActivity.shouldSetNavigationBarDividerColor(29));
        assertTrue(MainActivity.shouldSetNavigationBarDividerColor(34));
    }
}
