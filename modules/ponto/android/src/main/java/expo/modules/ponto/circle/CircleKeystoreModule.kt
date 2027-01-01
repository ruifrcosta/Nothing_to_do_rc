package expo.modules.ponto.circle

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec

/**
 * FDAIE Circle key store (docs/ecosystem/KEY-MANAGEMENT.md).
 *
 * Android Keystore does not offer Ed25519 signing and X25519 agreement on every phone this project
 * targets (they need Android 13 and a KeyMint that implements Curve 25519; HarmonyOS and older Android
 * do not), so the Circle keys cannot live inside the Keystore itself. Instead:
 * - one AES-256-GCM wrapping key is generated inside AndroidKeyStore, in StrongBox when the phone has it,
 *   otherwise in the TEE, otherwise in software (the level is reported, never hidden); it cannot be exported;
 * - the 64-byte device secret is generated here by SecureRandom, encrypted with the wrapping key (the alias
 *   is bound as associated data) and stored in private app preferences; the clear copy is wiped;
 * - unwrap() returns the secret to the JavaScript side, which keeps it in memory to sign and run Noise.
 * A wrapped secret copied to another phone (backup, restore) cannot be decrypted there: the wrapping key
 * never leaves this phone. The caller then treats the identity as missing.
 */
class CircleKeystoreModule : Module() {
    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    override fun definition() = ModuleDefinition {
        Name("FdaieCircleKeystore")

        Function("version") { 1 }

        Function("info") { CircleKeystore.info() }

        Function("randomBytes") { n: Int -> CircleKeystore.randomBytes(n) }

        AsyncFunction("create") { alias: String, length: Int -> CircleKeystore.create(ctx, alias, length) }

        AsyncFunction("unwrap") { alias: String -> CircleKeystore.unwrap(ctx, alias) }

        AsyncFunction("remove") { alias: String -> CircleKeystore.remove(ctx, alias) }
    }
}

object CircleKeystore {
    private const val PROVIDER = "AndroidKeyStore"
    private const val WRAP_ALIAS = "fdaie_circle_wrap_v1"
    private const val PREFS = "fdaie_circle"
    private const val FORMAT = "v1"
    private const val TAG_BITS = 128
    private val ALIAS = Regex("^[a-z0-9_-]{1,64}$")
    private val random = SecureRandom()

    @Volatile private var level: String? = null

    private fun keyStore(): KeyStore = KeyStore.getInstance(PROVIDER).apply { load(null) }

    private fun spec(strongBox: Boolean): KeyGenParameterSpec {
        val b = KeyGenParameterSpec.Builder(WRAP_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
        if (strongBox && Build.VERSION.SDK_INT >= 28) b.setIsStrongBoxBacked(true)
        return b.build()
    }

    /** The wrapping key, created on first use: StrongBox first, then the default (TEE or software). */
    @Synchronized
    private fun wrappingKey(): SecretKey {
        val ks = keyStore()
        (ks.getKey(WRAP_ALIAS, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER)
        if (Build.VERSION.SDK_INT >= 28) {
            try {
                gen.init(spec(true))
                return gen.generateKey()
            } catch (e: StrongBoxUnavailableException) {
                // No StrongBox on this phone: fall through to the TEE.
            } catch (e: java.security.ProviderException) {
                // Some phones report StrongBox and then fail to generate in it.
            }
        }
        gen.init(spec(false))
        return gen.generateKey()
    }

    private fun levelOf(key: SecretKey): String {
        return try {
            val info = SecretKeyFactory.getInstance(key.algorithm, PROVIDER).getKeySpec(key, KeyInfo::class.java) as KeyInfo
            if (Build.VERSION.SDK_INT >= 31) {
                when (info.securityLevel) {
                    KeyProperties.SECURITY_LEVEL_STRONGBOX -> "strongbox"
                    KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT -> "tee"
                    KeyProperties.SECURITY_LEVEL_SOFTWARE -> "software"
                    else -> "unknown"
                }
            } else {
                @Suppress("DEPRECATION")
                if (info.isInsideSecureHardware) "tee" else "software"
            }
        } catch (e: Exception) {
            "unknown"
        }
    }

    fun info(): Map<String, Any> {
        return try {
            val key = wrappingKey()
            val l = level ?: levelOf(key).also { level = it }
            mapOf("available" to true, "level" to l, "sdk" to Build.VERSION.SDK_INT, "detail" to "AES-256-GCM em $PROVIDER")
        } catch (e: Exception) {
            mapOf("available" to false, "level" to "unknown", "sdk" to Build.VERSION.SDK_INT, "detail" to (e.message ?: e.javaClass.simpleName))
        }
    }

    fun randomBytes(n: Int): String {
        require(n in 1..4096) { "Pedido de bytes aleatórios fora do intervalo" }
        val b = ByteArray(n)
        random.nextBytes(b)
        val out = Base64.encodeToString(b, Base64.NO_WRAP)
        b.fill(0)
        return out
    }

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun aad(alias: String) = "fdaie-circle/$FORMAT/$alias".toByteArray(Charsets.UTF_8)

    /** Generates and stores a new wrapped secret. False if the alias already exists. */
    @Synchronized
    fun create(ctx: Context, alias: String, length: Int): Boolean {
        require(ALIAS.matches(alias)) { "Nome de chave inválido" }
        require(length in 16..128) { "Tamanho de segredo inválido" }
        val p = prefs(ctx)
        if (p.contains(alias)) return false
        val secret = ByteArray(length)
        random.nextBytes(secret)
        try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            // The Keystore chooses the IV (randomized encryption is required by the key).
            cipher.init(Cipher.ENCRYPT_MODE, wrappingKey())
            cipher.updateAAD(aad(alias))
            val ct = cipher.doFinal(secret)
            val iv = cipher.iv
            val stored = FORMAT + "." + Base64.encodeToString(iv, Base64.NO_WRAP) + "." + Base64.encodeToString(ct, Base64.NO_WRAP)
            return p.edit().putString(alias, stored).commit()
        } finally {
            secret.fill(0)
        }
    }

    /** The secret in Base64, or null when it is missing or cannot be decrypted on this phone. */
    fun unwrap(ctx: Context, alias: String): String? {
        if (!ALIAS.matches(alias)) return null
        val stored = prefs(ctx).getString(alias, null) ?: return null
        val parts = stored.split(".")
        if (parts.size != 3 || parts[0] != FORMAT) return null
        val key = (keyStore().getKey(WRAP_ALIAS, null) as? SecretKey) ?: return null
        var secret: ByteArray? = null
        return try {
            val iv = Base64.decode(parts[1], Base64.NO_WRAP)
            val ct = Base64.decode(parts[2], Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
            cipher.updateAAD(aad(alias))
            secret = cipher.doFinal(ct)
            Base64.encodeToString(secret, Base64.NO_WRAP)
        } catch (e: Exception) {
            null
        } finally {
            secret?.fill(0)
        }
    }

    fun remove(ctx: Context, alias: String): Boolean {
        if (!ALIAS.matches(alias)) return false
        return prefs(ctx).edit().remove(alias).commit()
    }
}
