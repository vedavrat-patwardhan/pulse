package app.pulse.wear;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.time.Instant;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class DeviceKey {
    static final String PREFERENCES = "pulse-workouts";
    private static final String ALIAS = "pulse-watch-device-v1";
    private static final int IV_BYTES = 12;
    private final SharedPreferences storage;

    DeviceKey(SharedPreferences storage) {
        this.storage = storage;
    }

    String get() {
        String encrypted = storage.getString("device-token", null);
        if (encrypted == null) return null;
        try {
            if (storage.getLong("device-expires", 0) <= System.currentTimeMillis()) throw new IllegalStateException();
            byte[] bytes = Base64.decode(encrypted, Base64.NO_WRAP);
            var cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, Arrays.copyOf(bytes, IV_BYTES)));
            return new String(cipher.doFinal(bytes, IV_BYTES, bytes.length - IV_BYTES), StandardCharsets.UTF_8);
        } catch (Exception ignored) {
            clear();
            return null;
        }
    }

    void save(String token, String expiry, String owner) throws Exception {
        var cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, secret());
        byte[] data = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
        byte[] iv = cipher.getIV();
        if (iv.length != IV_BYTES) throw new IllegalStateException("Unexpected encryption parameters");
        byte[] bytes = Arrays.copyOf(iv, iv.length + data.length);
        System.arraycopy(data, 0, bytes, iv.length, data.length);
        storage.edit()
            .putString("owner", owner).putBoolean("can-upload", true).remove("watch-workouts")
            .putString("device-token", Base64.encodeToString(bytes, Base64.NO_WRAP))
            .putLong("device-expires", Instant.parse(expiry).toEpochMilli())
            .apply();
    }

    void clear() {
        storage.edit().remove("device-token").remove("owner").remove("can-upload").remove("device-expires").remove("watch-workouts").apply();
    }

    private SecretKey secret() throws Exception {
        var store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.getKey(ALIAS, null) instanceof SecretKey key) return key;
        var generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return generator.generateKey();
    }
}
