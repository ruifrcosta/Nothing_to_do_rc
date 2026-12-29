package expo.modules.ponto

/**
 * Regras puras da configuração inicial (SetupStatus.kt): sem classes do Android, para se poderem
 * compilar e testar fora do telefone. Decidem se a app veio de uma loja, como ler o estado das
 * definições restritas e quando avisar do Bloqueio automático da Samsung.
 */
object SetupRules {

    /** Lojas que instalam por sessão do PackageInstaller: o Android não marca estas apps com definições restritas. */
    val STORES: Set<String> = setOf(
        "com.android.vending",
        "com.google.android.feedback",
        "com.huawei.appmarket",
        "com.sec.android.app.samsungapps",
        "com.xiaomi.market",
        "com.xiaomi.mipicks",
        "com.oppo.market",
        "com.heytap.market",
        "com.bbk.appstore",
        "com.amazon.venezia",
        "org.fdroid.fdroid",
        "org.fdroid.basic",
        "com.aurora.store",
        "com.apkpure.aegon",
        "com.uptodown",
        "com.osam.nothing.store",
        "com.osam.nothingapp"
    )

    /** Modos do AppOpsManager (valores públicos e estáveis). */
    const val MODE_ALLOWED = 0
    const val MODE_IGNORED = 1
    const val MODE_ERRORED = 2
    const val MODE_DEFAULT = 3

    fun isStore(installer: String?): Boolean = installer != null && installer in STORES

    /** Instalada fora de uma loja: ficheiro APK aberto no gestor de ficheiros, no navegador ou por adb. */
    fun sideloaded(installer: String?): Boolean = !isStore(installer)

    /**
     * Estado das definições restritas a partir do modo da operação "android:access_restricted_settings".
     * null quando a operação não existe ou não se pôde ler (Android 12 ou anterior, ou Android 15 e seguintes,
     * que usam outro mecanismo).
     */
    fun restrictedFromMode(mode: Int?, sdk: Int): String = when {
        sdk < 33 -> "allowed"
        mode == null -> "unknown"
        mode == MODE_ALLOWED -> "allowed"
        mode == MODE_IGNORED || mode == MODE_ERRORED -> "restricted"
        else -> "unknown"
    }

    /** Samsung com One UI 6 ou seguinte (Android 14 ou superior) pode ter o Bloqueio automático ligado. */
    fun autoBlockerHint(manufacturer: String?, sdk: Int): Boolean =
        sdk >= 34 && (manufacturer ?: "").trim().equals("samsung", ignoreCase = true)

    fun isSamsung(manufacturer: String?, brand: String?): Boolean =
        (manufacturer ?: "").trim().equals("samsung", true) || (brand ?: "").trim().equals("samsung", true)

    fun isHuawei(manufacturer: String?, brand: String?): Boolean {
        val m = (manufacturer ?: "").trim().lowercase()
        val b = (brand ?: "").trim().lowercase()
        return m == "huawei" || m == "honor" || b == "huawei" || b == "honor"
    }

    /** Lista "a/b:c/d" das definições seguras contém o componente (nome completo ou curto, sem distinguir maiúsculas). */
    fun listHasComponent(flat: String?, full: String, short: String): Boolean {
        if (flat.isNullOrBlank()) return false
        return flat.split(':').map { it.trim() }.any { it.equals(full, true) || it.equals(short, true) }
    }

    /** Lista de ouvintes de notificações contém algum componente do pacote. */
    fun listHasPackage(flat: String?, pkg: String): Boolean {
        if (flat.isNullOrBlank()) return false
        return flat.split(':').any { it.trim().substringBefore('/').equals(pkg, true) }
    }

    /** One UI a partir da propriedade ro.build.version.oneui (60100 dá 6.1); null fora da Samsung. */
    fun oneUi(prop: String?): String? {
        val n = prop?.trim()?.toIntOrNull() ?: return null
        if (n <= 0) return null
        val major = n / 10000
        val minor = (n / 100) % 100
        return "$major.$minor"
    }
}
