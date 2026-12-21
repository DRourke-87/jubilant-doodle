package app.namechange.hub;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.function.Consumer;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Fingerprint / face unlock. Her app password is encrypted with an AES key held in the Android Keystore
 * (secure hardware where available). The key can only be used straight after a strong biometric match,
 * and Android destroys it if a new fingerprint or face is added to the phone. The encrypted password is
 * kept in this app's private storage, which is excluded from backups.
 */
final class Biometrics {
    private static final String KEY_ALIAS = "name-change-hub-biometric";
    private static final String PREFS = "biometric";
    private final Activity activity;
    private final SharedPreferences prefs;

    Biometrics(Activity activity) {
        this.activity = activity;
        this.prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** {"available":…, "enrolled":…, "enabled":…} */
    @SuppressWarnings("deprecation")
    String status() {
        BiometricManager bm = activity.getSystemService(BiometricManager.class);
        int r = bm == null ? BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE
            : Build.VERSION.SDK_INT >= 30 ? bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) : bm.canAuthenticate();
        boolean enrolled = r == BiometricManager.BIOMETRIC_SUCCESS;
        boolean available = enrolled || r == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED;
        boolean enabled = enrolled && prefs.contains("ct");
        return "{\"available\":" + available + ",\"enrolled\":" + enrolled + ",\"enabled\":" + enabled + "}";
    }

    void disable() {
        prefs.edit().clear().apply();
        try { KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null); ks.deleteEntry(KEY_ALIAS); } catch (Exception ignored) { }
    }

    /** Ask for a fingerprint/face, then store the password encrypted. */
    void enable(String password, Runnable ok, Consumer<String> err) {
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, newKey());
            prompt("Turn on fingerprint / face unlock", c, done -> {
                try {
                    byte[] ct = done.doFinal(password.getBytes(StandardCharsets.UTF_8));
                    prefs.edit().putString("ct", Base64.encodeToString(ct, Base64.NO_WRAP))
                        .putString("iv", Base64.encodeToString(done.getIV(), Base64.NO_WRAP)).apply();
                    ok.run();
                } catch (Exception e) { disable(); err.accept("Couldn't turn it on (" + e.getMessage() + ")."); }
            }, err);
        } catch (Exception e) { disable(); err.accept("Couldn't turn it on (" + e.getMessage() + ")."); }
    }

    /** Ask for a fingerprint/face, then hand back the stored password. */
    void unlock(Consumer<String> ok, Consumer<String> err) {
        String ct = prefs.getString("ct", null), iv = prefs.getString("iv", null);
        if (ct == null || iv == null) { err.accept("Fingerprint unlock isn't turned on."); return; }
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
            SecretKey key = (SecretKey) ks.getKey(KEY_ALIAS, null);
            if (key == null) { disable(); err.accept("Fingerprint unlock was reset. Use your password."); return; }
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            prompt("Unlock Name Change Hub", c, done -> {
                try { ok.accept(new String(done.doFinal(Base64.decode(ct, Base64.NO_WRAP)), StandardCharsets.UTF_8)); }
                catch (Exception e) { err.accept("Couldn't unlock (" + e.getMessage() + "). Use your password."); }
            }, err);
        } catch (KeyPermanentlyInvalidatedException e) {
            disable();
            err.accept("The fingerprints or face on this phone changed, so fingerprint unlock was switched off. Use your password, then turn it back on in Settings.");
        } catch (Exception e) { err.accept("Couldn't unlock (" + e.getMessage() + "). Use your password."); }
    }

    private SecretKey newKey() throws Exception {
        KeyGenParameterSpec.Builder b = new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= 30) b.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(b.build());
        return kg.generateKey(); // replaces any earlier key with this alias
    }

    private void prompt(String title, Cipher cipher, Consumer<Cipher> ok, Consumer<String> err) {
        BiometricPrompt.Builder pb = new BiometricPrompt.Builder(activity)
            .setTitle(title)
            .setNegativeButton("Use password", activity.getMainExecutor(), (d, w) -> err.accept("cancelled"));
        if (Build.VERSION.SDK_INT >= 30) pb.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        pb.build().authenticate(new BiometricPrompt.CryptoObject(cipher), new CancellationSignal(), activity.getMainExecutor(),
            new BiometricPrompt.AuthenticationCallback() {
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) { ok.accept(r.getCryptoObject().getCipher()); }
                @Override public void onAuthenticationError(int code, CharSequence msg) {
                    // ("Use password" goes to the negative-button listener above, not here.)
                    boolean cancelled = code == BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED || code == BiometricPrompt.BIOMETRIC_ERROR_CANCELED;
                    err.accept(cancelled ? "cancelled" : String.valueOf(msg));
                }
                // onAuthenticationFailed (finger not recognised): the prompt stays open for another try.
            });
    }
}
