package com.kbdz.easyread;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * AES/GCM authenticated encryption backed by an Android Keystore key.
 *
 * Wire format: standard Base64 (no line wraps) of IV (12 bytes) followed by
 * the GCM ciphertext+tag. The key never leaves the Android Keystore; deleting
 * the key via deleteKey() makes previously stored ciphertexts unreadable.
 */
public final class CredentialStore {
    private static final String KEY_ALIAS = "EasyReadCredentialKey";
    private static final String PROVIDER = "AndroidKeyStore";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int IV_BYTES = 12;

    private CredentialStore() {
    }

    private static SecretKey secretKey(boolean createIfMissing) throws Exception {
        KeyStore keyStore = KeyStore.getInstance(PROVIDER);
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) {
            KeyStore.Entry entry = keyStore.getEntry(KEY_ALIAS, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
            if (entry != null) {
                keyStore.deleteEntry(KEY_ALIAS);
            }
        }
        if (!createIfMissing) {
            return null;
        }
        KeyGenerator generator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES, PROVIDER);
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build();
        generator.init(spec);
        return generator.generateKey();
    }

    public static String encryptToBase64(String plainUtf8) throws Exception {
        if (plainUtf8 == null) {
            throw new IllegalArgumentException("plain value is null");
        }
        SecretKey key = secretKey(true);
        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(Cipher.ENCRYPT_MODE, key);
        byte[] iv = cipher.getIV();
        byte[] ciphertext = cipher.doFinal(plainUtf8.getBytes(StandardCharsets.UTF_8));
        byte[] combined = new byte[iv.length + ciphertext.length];
        System.arraycopy(iv, 0, combined, 0, iv.length);
        System.arraycopy(ciphertext, 0, combined, iv.length, ciphertext.length);
        return Base64.encodeToString(combined, Base64.NO_WRAP);
    }

    public static String decryptFromBase64(String encoded) throws Exception {
        if (encoded == null || encoded.length() == 0) {
            throw new IllegalArgumentException("empty ciphertext");
        }
        byte[] combined = Base64.decode(encoded, Base64.NO_WRAP);
        if (combined.length < IV_BYTES + 16) {
            throw new IllegalArgumentException("ciphertext too short");
        }
        SecretKey key = secretKey(false);
        if (key == null) {
            throw new IllegalStateException("credential key missing");
        }
        byte[] iv = new byte[IV_BYTES];
        byte[] ciphertext = new byte[combined.length - IV_BYTES];
        System.arraycopy(combined, 0, iv, 0, IV_BYTES);
        System.arraycopy(combined, IV_BYTES, ciphertext, 0, ciphertext.length);
        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
        byte[] plain = cipher.doFinal(ciphertext);
        return new String(plain, StandardCharsets.UTF_8);
    }

    public static void deleteKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(PROVIDER);
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) {
            keyStore.deleteEntry(KEY_ALIAS);
        }
    }
}
