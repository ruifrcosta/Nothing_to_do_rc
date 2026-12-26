package expo.modules.ponto

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import android.os.CancellationSignal
import android.os.SystemClock
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.view.WindowManager
import expo.modules.kotlin.Promise
import java.security.KeyStore
import java.security.MessageDigest
import java.security.NoSuchAlgorithmException
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec

/**
 * Segurança do NOTHING:
 * - desbloqueio com biometria ou com o bloqueio do telefone (BiometricPrompt do Android, sem androidx);
 * - PIN próprio da app, guardado só como hash PBKDF2 com sal aleatório, com pausa crescente após erros;
 * - FLAG_SECURE e pré-visualização escondida nas apps recentes;
 * - cofre AES-256-GCM com a chave no Android Keystore, para segredos pequenos (chaves de API, tokens).
 * O PIN nunca sai daqui em claro nem é guardado: o JavaScript só recebe ok, errado ou espera.
 */
object Security {
    const val REQUEST = 47031
    private const val PREFS = "nothing_security"
    private const val VAULT_PREFS = "nothing_vault"
    private const val VAULT_ALIAS = "nothing_vault"
    private const val ITERATIONS = 150000
    private const val FREE_TRIES = 5
    private const val BASE_WAIT_MS = 30_000L
    private const val MAX_WAIT_MS = 3_600_000L
    /** Depois de um desbloqueio com biometria ou com o bloqueio do telefone, pode redefinir o PIN durante 2 minutos. */
    private const val RESET_WINDOW_MS = 120_000L

    private var pending: Promise? = null
    private var cancel: CancellationSignal? = null
    @Volatile private var lastStrongAuth = 0L

    private fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun keyguard(ctx: Context): KeyguardManager? = ctx.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager

    private fun deviceSecure(ctx: Context): Boolean {
        val km = keyguard(ctx) ?: return false
        return if (Build.VERSION.SDK_INT >= 23) km.isDeviceSecure else km.isKeyguardSecure
    }

    // ---------------------------------------------------------------- estado

    /** Estado da biometria: available, none-enrolled, no-hardware, unavailable ou unknown (Android 9, sem forma de perguntar). */
    @Suppress("DEPRECATION")
    private fun biometric(ctx: Context): String {
        if (Build.VERSION.SDK_INT < 28) return "no-hardware"
        if (Build.VERSION.SDK_INT >= 29) {
            val bm = ctx.getSystemService(android.hardware.biometrics.BiometricManager::class.java) ?: return "unavailable"
            val r = try {
                if (Build.VERSION.SDK_INT >= 30) bm.canAuthenticate(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG)
                else bm.canAuthenticate()
            } catch (e: Exception) { return "unavailable" }
            return when (r) {
                android.hardware.biometrics.BiometricManager.BIOMETRIC_SUCCESS -> "available"
                android.hardware.biometrics.BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "none-enrolled"
                android.hardware.biometrics.BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "no-hardware"
                else -> "unavailable"
            }
        }
        val pm = ctx.packageManager
        val hw = pm.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT) ||
            pm.hasSystemFeature("android.hardware.biometrics.face") || pm.hasSystemFeature("android.hardware.biometrics.iris")
        return if (hw) "unknown" else "no-hardware"
    }

    fun info(ctx: Context): Map<String, Any?> {
        val p = prefs(ctx)
        return mapOf(
            "sdk" to Build.VERSION.SDK_INT,
            "biometric" to biometric(ctx),
            "deviceSecure" to deviceSecure(ctx),
            "pinSet" to (p.getString("pin_hash", null) != null),
            "pinLength" to p.getInt("pin_len", 0),
            "pinWaitMs" to waitLeft(p).toDouble(),
            "pinFails" to p.getInt("pin_fails", 0),
            "vault" to (Build.VERSION.SDK_INT >= 23),
            "recentsHide" to (Build.VERSION.SDK_INT >= 33)
        )
    }

    // ---------------------------------------------------------------- biometria e bloqueio do telefone

    private fun result(kind: String, message: String) = mapOf("result" to kind, "message" to message)

    private fun finish(kind: String, message: String) {
        val p = pending ?: return
        pending = null
        cancel = null
        if (kind == "ok") lastStrongAuth = SystemClock.elapsedRealtime()
        p.resolve(result(kind, message))
    }

    /**
     * Pede a impressão digital (ou outra biometria forte) e, no Android 10 ou superior, aceita também o PIN,
     * padrão ou palavra-passe do telefone. Em versões anteriores, ou sem biometria, usa a confirmação do bloqueio do telefone.
     * Resolve com result: ok, cancel, error ou none.
     */
    fun authenticate(ctx: Context, activity: Activity?, title: String, subtitle: String, promise: Promise) {
        if (activity == null) { promise.resolve(result("error", "O NOTHING não está à frente. Abra a app e tente de novo.")); return }
        // Um pedido antigo que ficou aberto é dado como cancelado.
        pending?.resolve(result("cancel", "Pedido substituído."))
        try { cancel?.cancel() } catch (e: Exception) {}
        pending = promise
        cancel = null
        val bio = biometric(ctx)
        val useBiometricPrompt = Build.VERSION.SDK_INT >= 30 ||
            (Build.VERSION.SDK_INT >= 28 && (bio == "available" || bio == "unknown" || (Build.VERSION.SDK_INT == 29 && deviceSecure(ctx))))
        if (useBiometricPrompt) {
            if (Build.VERSION.SDK_INT >= 30 && bio != "available" && !deviceSecure(ctx)) {
                finish("none", "Este telefone não tem impressão digital nem bloqueio de ecrã configurados.")
                return
            }
            prompt(ctx, activity, title, subtitle)
        } else {
            confirmCredential(ctx, activity, title, subtitle)
        }
    }

    private fun prompt(ctx: Context, activity: Activity, title: String, subtitle: String) {
        if (Build.VERSION.SDK_INT < 28) { confirmCredential(ctx, activity, title, subtitle); return }
        val executor = activity.mainExecutor
        try {
            val b = android.hardware.biometrics.BiometricPrompt.Builder(activity).setTitle(title)
            if (subtitle.isNotBlank()) b.setSubtitle(subtitle)
            when {
                Build.VERSION.SDK_INT >= 30 -> b.setAllowedAuthenticators(
                    android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG or
                        android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL
                )
                Build.VERSION.SDK_INT == 29 && deviceSecure(ctx) -> {
                    @Suppress("DEPRECATION")
                    b.setDeviceCredentialAllowed(true)
                }
                else -> b.setNegativeButton("Cancelar", executor) { _, _ -> finish("cancel", "Cancelado.") }
            }
            if (Build.VERSION.SDK_INT >= 29) b.setConfirmationRequired(false)
            val signal = CancellationSignal()
            cancel = signal
            b.build().authenticate(signal, executor, object : android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(r: android.hardware.biometrics.BiometricPrompt.AuthenticationResult?) {
                    finish("ok", "Desbloqueado.")
                }

                override fun onAuthenticationError(code: Int, text: CharSequence?) {
                    when (code) {
                        android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED,
                        android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_CANCELED,
                        android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_NEGATIVE_BUTTON -> finish("cancel", "Cancelado.")
                        android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_NO_BIOMETRICS,
                        android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_HW_NOT_PRESENT,
                        android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_HW_UNAVAILABLE -> {
                            // Android 9: sem impressão digital registada, tenta o bloqueio do telefone.
                            if (Build.VERSION.SDK_INT < 30 && deviceSecure(ctx)) confirmCredential(ctx, activity, title, subtitle)
                            else finish("none", "Não há impressão digital registada neste telefone. Registe uma nas definições do Android ou use o PIN do NOTHING.")
                        }
                        android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT ->
                            finish("error", "Demasiadas tentativas com a impressão digital. Espere 30 segundos ou use o PIN.")
                        android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT ->
                            finish("error", "A impressão digital ficou bloqueada. Desbloqueie o telefone com o PIN do Android e tente de novo.")
                        android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_TIMEOUT ->
                            finish("cancel", "O pedido expirou. Toque de novo para tentar.")
                        else -> {
                            if (Build.VERSION.SDK_INT >= 29 && code == android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_NO_DEVICE_CREDENTIAL)
                                finish("none", "Este telefone não tem bloqueio de ecrã configurado.")
                            else finish("error", "A verificação falhou. Tente de novo ou use o PIN.")
                        }
                    }
                }

                // Uma leitura não reconhecida: a janela do Android continua aberta e deixa tentar de novo.
                override fun onAuthenticationFailed() {}
            })
        } catch (e: Exception) {
            if (deviceSecure(ctx)) confirmCredential(ctx, activity, title, subtitle)
            else finish("error", "O Android não abriu a verificação. Tente de novo ou use o PIN.")
        }
    }

    @Suppress("DEPRECATION")
    private fun confirmCredential(ctx: Context, activity: Activity, title: String, subtitle: String) {
        val km = keyguard(ctx)
        if (km == null || !deviceSecure(ctx)) { finish("none", "Este telefone não tem bloqueio de ecrã configurado. Use o PIN do NOTHING."); return }
        val intent = try { km.createConfirmDeviceCredentialIntent(title, subtitle) } catch (e: Exception) { null }
        if (intent == null) { finish("none", "Este telefone não permite confirmar o bloqueio. Use o PIN do NOTHING."); return }
        try {
            activity.startActivityForResult(intent, REQUEST)
        } catch (e: Exception) {
            finish("error", "O Android não abriu a verificação. Tente de novo ou use o PIN.")
        }
    }

    /** Chamado pelo OnActivityResult do PontoModule, ao lado do DeviceCheck. */
    fun onResult(requestCode: Int, resultCode: Int) {
        if (requestCode != REQUEST) return
        if (resultCode == Activity.RESULT_OK) finish("ok", "Desbloqueado.") else finish("cancel", "Cancelado.")
    }

    // ---------------------------------------------------------------- PIN

    private fun algorithm(): String = try {
        SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256"); "PBKDF2WithHmacSHA256"
    } catch (e: NoSuchAlgorithmException) {
        "PBKDF2WithHmacSHA1"
    }

    private fun derive(pin: String, salt: ByteArray, iterations: Int, alg: String): ByteArray {
        val chars = pin.toCharArray()
        val spec = PBEKeySpec(chars, salt, iterations, 256)
        try {
            return SecretKeyFactory.getInstance(alg).generateSecret(spec).encoded
        } finally {
            spec.clearPassword()
            java.util.Arrays.fill(chars, '\u0000')
        }
    }

    private fun b64(bytes: ByteArray) = Base64.encodeToString(bytes, Base64.NO_WRAP)
    private fun unb64(s: String): ByteArray = Base64.decode(s, Base64.NO_WRAP)

    private fun validPin(pin: String) = pin.length in 4..8 && pin.all { it in '0'..'9' }

    /** Pausa: 30 segundos depois de 5 erros, a dobrar a cada erro seguinte, até uma hora. */
    private fun waitFor(fails: Int): Long {
        if (fails < FREE_TRIES) return 0L
        val steps = (fails - FREE_TRIES).coerceAtMost(7)
        return (BASE_WAIT_MS shl steps).coerceAtMost(MAX_WAIT_MS)
    }

    /**
     * Tempo de espera restante. Guarda o relógio de parede e o tempo desde o arranque: mudar a hora do telefone
     * não encurta a pausa enquanto o telefone não reiniciar.
     */
    private fun waitLeft(p: SharedPreferences): Long {
        val untilWall = p.getLong("pin_until_wall", 0L)
        if (untilWall == 0L) return 0L
        val now = System.currentTimeMillis()
        val byWall = untilWall - now
        val startElapsed = p.getLong("pin_wait_elapsed", -1L)
        val length = p.getLong("pin_wait_len", 0L)
        val elapsedNow = SystemClock.elapsedRealtime()
        val byElapsed = if (startElapsed in 0..elapsedNow) startElapsed + length - elapsedNow else byWall
        return maxOf(byWall, byElapsed, 0L).coerceAtMost(MAX_WAIT_MS)
    }

    private fun verify(p: SharedPreferences, pin: String): Boolean {
        val hash = p.getString("pin_hash", null) ?: return false
        val salt = p.getString("pin_salt", null) ?: return false
        val iterations = p.getInt("pin_iter", ITERATIONS)
        val alg = p.getString("pin_alg", null) ?: "PBKDF2WithHmacSHA256"
        val got = try { derive(pin, unb64(salt), iterations, alg) } catch (e: Exception) { return false }
        return MessageDigest.isEqual(got, unb64(hash))
    }

    private fun checkState(p: SharedPreferences): Map<String, Any?> = mapOf(
        "waitMs" to waitLeft(p).toDouble(),
        "fails" to p.getInt("pin_fails", 0),
        "left" to (FREE_TRIES - p.getInt("pin_fails", 0)).coerceAtLeast(0)
    )

    /** Confere um PIN. Devolve ok, waitMs (pausa em curso), fails (erros seguidos) e left (tentativas antes da pausa). */
    @Synchronized
    fun pinCheck(ctx: Context, pin: String): Map<String, Any?> {
        val p = prefs(ctx)
        if (p.getString("pin_hash", null) == null) return mapOf("ok" to false, "set" to false) + checkState(p)
        if (waitLeft(p) > 0) return mapOf("ok" to false, "set" to true) + checkState(p)
        val ok = validPin(pin) && verify(p, pin)
        if (ok) {
            p.edit().putInt("pin_fails", 0).putLong("pin_until_wall", 0L).putLong("pin_wait_elapsed", -1L).putLong("pin_wait_len", 0L).apply()
        } else {
            val fails = p.getInt("pin_fails", 0) + 1
            val wait = waitFor(fails)
            val e = p.edit().putInt("pin_fails", fails)
            if (wait > 0) e.putLong("pin_until_wall", System.currentTimeMillis() + wait).putLong("pin_wait_elapsed", SystemClock.elapsedRealtime()).putLong("pin_wait_len", wait)
            e.commit()
        }
        return mapOf("ok" to ok, "set" to true) + checkState(p)
    }

    /** Autorização para mudar ou apagar o PIN: o PIN actual certo, ou um desbloqueio forte há menos de 2 minutos. */
    private fun authorize(ctx: Context, old: String?): String {
        val p = prefs(ctx)
        if (p.getString("pin_hash", null) == null) return "ok"
        val recent = lastStrongAuth > 0 && SystemClock.elapsedRealtime() - lastStrongAuth < RESET_WINDOW_MS
        if (old.isNullOrEmpty()) return if (recent) "ok" else "wrong"
        val r = pinCheck(ctx, old)
        return when {
            r["ok"] == true -> "ok"
            ((r["waitMs"] as? Double) ?: 0.0) > 0.0 -> "wait"
            else -> "wrong"
        }
    }

    /** Grava um PIN novo (4 a 8 algarismos). Resultado: ok, invalid, wrong (PIN actual errado) ou wait (pausa em curso). */
    @Synchronized
    fun pinSet(ctx: Context, pin: String, old: String?): String {
        if (!validPin(pin)) return "invalid"
        val auth = authorize(ctx, old)
        if (auth != "ok") return auth
        val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
        val alg = algorithm()
        val hash = try { derive(pin, salt, ITERATIONS, alg) } catch (e: Exception) { return "invalid" }
        val ok = prefs(ctx).edit()
            .putString("pin_hash", b64(hash))
            .putString("pin_salt", b64(salt))
            .putString("pin_alg", alg)
            .putInt("pin_iter", ITERATIONS)
            .putInt("pin_len", pin.length)
            .putInt("pin_fails", 0)
            .putLong("pin_until_wall", 0L)
            .putLong("pin_wait_elapsed", -1L)
            .putLong("pin_wait_len", 0L)
            .commit()
        return if (ok) "ok" else "invalid"
    }

    @Synchronized
    fun pinRemove(ctx: Context, old: String?): String {
        val auth = authorize(ctx, old)
        if (auth != "ok") return auth
        prefs(ctx).edit()
            .remove("pin_hash").remove("pin_salt").remove("pin_alg").remove("pin_iter").remove("pin_len")
            .putInt("pin_fails", 0).putLong("pin_until_wall", 0L).putLong("pin_wait_elapsed", -1L).putLong("pin_wait_len", 0L)
            .commit()
        return "ok"
    }

    // ---------------------------------------------------------------- janela

    /** FLAG_SECURE: a janela não aparece em capturas de ecrã, gravações nem nas apps recentes. */
    fun setSecure(activity: Activity?, on: Boolean): Boolean {
        val act = activity ?: return false
        act.runOnUiThread {
            try {
                if (on) act.window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
                else act.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            } catch (e: Exception) {}
        }
        return true
    }

    /** Android 13 ou superior: as apps recentes mostram um cartão vazio em vez da imagem do ecrã. */
    fun setRecentsHidden(activity: Activity?, on: Boolean): Boolean {
        val act = activity ?: return false
        if (Build.VERSION.SDK_INT < 33) return false
        act.runOnUiThread { try { act.setRecentsScreenshotEnabled(!on) } catch (e: Exception) {} }
        return true
    }

    // ---------------------------------------------------------------- cofre

    private val vaultName = Regex("^[A-Za-z0-9:._-]{1,80}$")
    private const val VAULT_MAX = 8192

    private fun vaultKey(): SecretKey? {
        if (Build.VERSION.SDK_INT < 23) return null
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(VAULT_ALIAS, null) as? SecretKey)?.let { return it }
        val kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        kg.init(
            KeyGenParameterSpec.Builder(VAULT_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return kg.generateKey()
    }

    private fun vaultPrefs(ctx: Context) = ctx.getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE)

    fun vaultAvailable(): Boolean = Build.VERSION.SDK_INT >= 23

    @Synchronized
    fun vaultSet(ctx: Context, name: String, value: String): Boolean {
        if (!vaultName.matches(name) || value.length > VAULT_MAX) return false
        val key = try { vaultKey() } catch (e: Exception) { null } ?: return false
        return try {
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.ENCRYPT_MODE, key)
            // O nome entra como dados associados: um valor copiado para outro nome não se decifra.
            c.updateAAD(name.toByteArray(Charsets.UTF_8))
            val iv = c.iv
            val ct = c.doFinal(value.toByteArray(Charsets.UTF_8))
            vaultPrefs(ctx).edit().putString(name, b64(iv) + ":" + b64(ct)).commit()
        } catch (e: Exception) {
            false
        }
    }

    @Synchronized
    fun vaultGet(ctx: Context, name: String): String? {
        if (!vaultName.matches(name)) return null
        val raw = vaultPrefs(ctx).getString(name, null) ?: return null
        val parts = raw.split(":")
        if (parts.size != 2) return null
        val key = try { vaultKey() } catch (e: Exception) { null } ?: return null
        return try {
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, unb64(parts[0])))
            c.updateAAD(name.toByteArray(Charsets.UTF_8))
            String(c.doFinal(unb64(parts[1])), Charsets.UTF_8)
        } catch (e: Exception) {
            null
        }
    }

    @Synchronized
    fun vaultDelete(ctx: Context, name: String): Boolean {
        if (!vaultName.matches(name)) return false
        return vaultPrefs(ctx).edit().remove(name).commit()
    }
}
