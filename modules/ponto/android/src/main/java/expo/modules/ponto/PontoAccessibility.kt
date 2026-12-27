package expo.modules.ponto

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Path
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.util.Locale

/**
 * Controlo do telefone pelo FDAIE, com o serviço de acessibilidade do Android.
 * Só funciona depois de a pessoa o ligar em Definições, Acessibilidade, e desliga-se no mesmo sítio.
 * Regras fixas:
 * - campos de palavra-passe nunca são lidos nem escritos;
 * - nada se faz dentro de apps de bancos, carteiras, gestores de palavras-passe, instalador de pacotes
 *   e janela de autorizações do Android, nem nas apps que a pessoa juntar à lista de bloqueio;
 * - o serviço não reage a eventos sozinho: só age quando o FDAIE lhe pede, a partir do chat.
 */
class PontoAccessibility : AccessibilityService() {

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        // Pega do painel do NOTHING por cima das apps (Overlay.kt), se a pessoa a ligou.
        try { Overlay.restore(this) } catch (e: Exception) {}
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        val pkg = event.packageName?.toString() ?: return
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            lastPackage = pkg
            // A última app aberta antes do NOTHING, para "toca em..." pedido no chat agir nessa app.
            if (pkg != packageName && pkg != "com.android.systemui" && !pkg.contains("inputmethod") && !pkg.contains("keyboard")) lastOtherPackage = pkg
            try { Overlay.onWindow(this, pkg) } catch (e: Exception) {}
        }
    }

    override fun onInterrupt() {}

    override fun onUnbind(intent: Intent?): Boolean {
        try { Overlay.release(this) } catch (e: Exception) {}
        if (instance === this) instance = null
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        try { Overlay.release(this) } catch (e: Exception) {}
        if (instance === this) instance = null
        super.onDestroy()
    }

    companion object {
        @Volatile var instance: PontoAccessibility? = null
        @Volatile var lastPackage: String = ""
        @Volatile var lastOtherPackage: String = ""

        private const val PREFS = "ponto_controlo"
        private const val MAX_NODES = 80
        private const val MAX_TEXT = 120

        /** Pacotes onde o FDAIE nunca age. */
        private val DENY = setOf(
            "com.android.packageinstaller", "com.google.android.packageinstaller",
            "com.android.permissioncontroller", "com.google.android.permissioncontroller",
            "com.x8bit.bitwarden", "com.agilebits.onepassword", "com.onepassword.android", "com.lastpass.lpandroid",
            "com.dashlane", "keepass2android.keepass2android", "keepass2android.keepass2android_nonet",
            "com.kunzisoft.keepass.free", "com.kunzisoft.keepass.libre", "com.google.android.apps.authenticator2",
            "com.azure.authenticator", "com.authy.authy", "com.google.android.apps.walletnfcrel",
            "com.paypal.android.p2pmobile", "com.samsung.android.spay", "com.huawei.wallet"
        )

        /** Palavras no nome do pacote que indicam banco, pagamentos ou cofres. */
        private val DENY_WORDS = listOf(
            "bank", "banco", "banking", "wallet", "carteira", "pay", "money", "finance", "password", "passwd",
            "keepass", "vault", "authenticator", "multicaixa", "crypto", "binance", "coinbase", "trading", "invest"
        )

        fun component(ctx: Context) = ComponentName(ctx, PontoAccessibility::class.java)

        /** Ligado e em funcionamento. */
        fun enabled(ctx: Context): Boolean {
            if (instance != null) return true
            val list = try {
                Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
            } catch (e: Exception) { null } ?: return false
            val me = component(ctx)
            return list.split(':').any { it.equals(me.flattenToString(), true) || it.equals(me.flattenToShortString(), true) }
        }

        fun settingsIntent(ctx: Context): Intent {
            val i = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            if (Build.VERSION.SDK_INT >= 33) {
                // Abre directamente o serviço do NOTHING onde o Android o permite.
                i.putExtra(":settings:fragment_args_key", component(ctx).flattenToString())
            }
            return i
        }

        // ---- lista de bloqueio editável pela pessoa

        fun userDeny(ctx: Context): List<String> =
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("deny", "")!!
                .split('\n').map { it.trim() }.filter { it.isNotEmpty() }

        fun setUserDeny(ctx: Context, list: List<String>) {
            val clean = list.map { it.trim() }.filter { it.isNotEmpty() && it.length < 200 }.distinct().take(200)
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("deny", clean.joinToString("\n")).apply()
        }

        fun builtInDeny(): List<String> = DENY.toList().sorted()

        fun isDenied(ctx: Context, pkg: String?): Boolean {
            if (pkg.isNullOrEmpty()) return false
            if (pkg == ctx.packageName) return false
            val p = pkg.lowercase(Locale.ROOT)
            if (DENY.contains(p)) return true
            if (userDeny(ctx).any { it.equals(p, true) }) return true
            val parts = p.split('.', '_')
            return DENY_WORDS.any { w -> parts.any { part -> part == w || (w.length >= 5 && part.contains(w)) } }
        }

        // ---- leitura do ecrã

        private fun svc(): PontoAccessibility? = instance

        private fun root(): AccessibilityNodeInfo? = try { svc()?.rootInActiveWindow } catch (e: Exception) { null }

        private fun currentPackage(): String = root()?.packageName?.toString() ?: lastPackage

        /** Erro comum: serviço desligado ou app bloqueada. Devolve null quando se pode agir. */
        private fun guard(ctx: Context): String? {
            if (svc() == null) return "off"
            if (isDenied(ctx, currentPackage())) return "blocked"
            return null
        }

        /** Toques e escrita nunca acontecem no próprio NOTHING (o FDAIE não pode confirmar por si). */
        private fun actGuard(ctx: Context): String? {
            guard(ctx)?.let { return it }
            if (currentPackage() == ctx.packageName) return "self"
            return null
        }

        private fun label(n: AccessibilityNodeInfo): String {
            if (n.isPassword) return ""
            val t = n.text?.toString()?.trim().orEmpty()
            val d = n.contentDescription?.toString()?.trim().orEmpty()
            val v = if (t.isNotEmpty()) t else d
            return if (v.length > MAX_TEXT) v.substring(0, MAX_TEXT) else v
        }

        private fun walk(n: AccessibilityNodeInfo?, depth: Int, out: MutableList<AccessibilityNodeInfo>) {
            if (n == null || depth > 40 || out.size > 600) return
            out.add(n)
            for (i in 0 until n.childCount) {
                val c = try { n.getChild(i) } catch (e: Exception) { null }
                walk(c, depth + 1, out)
            }
        }

        private fun all(): List<AccessibilityNodeInfo> {
            val out = mutableListOf<AccessibilityNodeInfo>()
            walk(root(), 0, out)
            return out
        }

        /** Texto visível no ecrã, com posição. Campos de palavra-passe ficam de fora. */
        fun readScreen(ctx: Context): Map<String, Any?> {
            val g = guard(ctx)
            val pkg = currentPackage()
            if (g != null) return mapOf("ok" to false, "reason" to g, "package" to pkg, "own" to false, "nodes" to emptyList<Any>())
            val nodes = mutableListOf<Map<String, Any?>>()
            val r = Rect()
            for (n in all()) {
                if (nodes.size >= MAX_NODES) break
                if (!n.isVisibleToUser || n.isPassword) continue
                val text = label(n)
                val editable = n.isEditable
                if (text.isEmpty() && !editable) continue
                n.getBoundsInScreen(r)
                if (r.width() <= 0 || r.height() <= 0) continue
                nodes.add(mapOf(
                    "text" to text,
                    "x" to r.centerX(), "y" to r.centerY(), "w" to r.width(), "h" to r.height(),
                    "click" to (n.isClickable || clickableParent(n) != null),
                    "edit" to editable,
                    "scroll" to n.isScrollable,
                    "focused" to n.isFocused
                ))
            }
            return mapOf("ok" to true, "reason" to null, "package" to pkg, "own" to (pkg == ctx.packageName), "nodes" to nodes)
        }

        private fun clickableParent(n: AccessibilityNodeInfo): AccessibilityNodeInfo? {
            var cur: AccessibilityNodeInfo? = n
            var steps = 0
            while (cur != null && steps < 8) {
                if (cur.isClickable && cur.isEnabled) return cur
                cur = try { cur.parent } catch (e: Exception) { null }
                steps++
            }
            return null
        }

        private fun norm(s: String) = java.text.Normalizer.normalize(s.lowercase(Locale.ROOT), java.text.Normalizer.Form.NFD)
            .replace(Regex("\\p{M}+"), "").trim()

        /** Procura o elemento com esse texto: igual primeiro, depois a começar, depois a conter. */
        private fun find(text: String): AccessibilityNodeInfo? {
            val q = norm(text)
            if (q.isEmpty()) return null
            val list = all().filter { it.isVisibleToUser && !it.isPassword }
            return list.firstOrNull { norm(label(it)) == q }
                ?: list.firstOrNull { norm(label(it)).startsWith(q) }
                ?: list.firstOrNull { norm(label(it)).contains(q) }
        }

        // ---- gestos

        private fun gesture(path: Path, duration: Long): Boolean {
            val s = svc() ?: return false
            return try {
                val g = GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, duration)).build()
                s.dispatchGesture(g, null, null)
            } catch (e: Exception) { false }
        }

        fun tapAt(ctx: Context, x: Float, y: Float, long: Boolean = false): String {
            actGuard(ctx)?.let { return it }
            val p = Path().apply { moveTo(x, y) }
            return if (gesture(p, if (long) 650L else 60L)) "ok" else "failed"
        }

        fun tapText(ctx: Context, text: String, long: Boolean = false): String {
            actGuard(ctx)?.let { return it }
            val n = find(text) ?: return "not_found"
            val target = clickableParent(n)
            val action = if (long) AccessibilityNodeInfo.ACTION_LONG_CLICK else AccessibilityNodeInfo.ACTION_CLICK
            if (target != null && try { target.performAction(action) } catch (e: Exception) { false }) return "ok"
            val r = Rect()
            n.getBoundsInScreen(r)
            if (r.width() <= 0) return "failed"
            return tapAt(ctx, r.exactCenterX(), r.exactCenterY(), long)
        }

        /** Desliza no ecrã. "down" mostra o que está mais abaixo (o dedo sobe). */
        fun scroll(ctx: Context, direction: String): String {
            actGuard(ctx)?.let { return it }
            val dm = ctx.resources.displayMetrics
            val w = dm.widthPixels.toFloat()
            val h = dm.heightPixels.toFloat()
            val p = Path()
            when (direction) {
                "up" -> { p.moveTo(w / 2, h * 0.3f); p.lineTo(w / 2, h * 0.75f) }
                "left" -> { p.moveTo(w * 0.2f, h / 2); p.lineTo(w * 0.8f, h / 2) }
                "right" -> { p.moveTo(w * 0.8f, h / 2); p.lineTo(w * 0.2f, h / 2) }
                else -> { p.moveTo(w / 2, h * 0.75f); p.lineTo(w / 2, h * 0.3f) }
            }
            return if (gesture(p, 320L)) "ok" else "failed"
        }

        /** Escreve no campo com o cursor. Recusa campos de palavra-passe. */
        fun typeText(ctx: Context, text: String): String {
            actGuard(ctx)?.let { return it }
            val r = root() ?: return "failed"
            val focused: AccessibilityNodeInfo? = try { r.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) } catch (e: Exception) { null }
            val f: AccessibilityNodeInfo = focused ?: all().firstOrNull { it.isEditable && it.isVisibleToUser } ?: return "no_field"
            if (f.isPassword) return "password"
            if (!f.isEditable) return "no_field"
            val args = Bundle().apply {
                putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text.take(2000))
            }
            return if (try { f.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args) } catch (e: Exception) { false }) "ok" else "failed"
        }

        /** Acções globais do Android (voltar, início, recentes, notificações, etc.). */
        fun global(ctx: Context, name: String): String {
            val s = svc() ?: return "off"
            val code = when (name) {
                "back" -> AccessibilityService.GLOBAL_ACTION_BACK
                "home" -> AccessibilityService.GLOBAL_ACTION_HOME
                "recents" -> AccessibilityService.GLOBAL_ACTION_RECENTS
                "notifications" -> AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS
                "quick_settings" -> AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS
                "power_dialog" -> AccessibilityService.GLOBAL_ACTION_POWER_DIALOG
                "split_screen" -> AccessibilityService.GLOBAL_ACTION_TOGGLE_SPLIT_SCREEN
                "lock_screen" -> if (Build.VERSION.SDK_INT >= 28) AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN else return "unsupported"
                "screenshot" -> if (Build.VERSION.SDK_INT >= 28) AccessibilityService.GLOBAL_ACTION_TAKE_SCREENSHOT else return "unsupported"
                else -> return "unknown"
            }
            return if (try { s.performGlobalAction(code) } catch (e: Exception) { false }) "ok" else "failed"
        }

        fun foreground(): String = currentPackage()

        /** Última app usada antes do NOTHING (vazio se não há, ou se está na lista de bloqueio). */
        fun previousApp(ctx: Context): String {
            val p = lastOtherPackage
            return if (p.isEmpty() || p == ctx.packageName || isDenied(ctx, p)) "" else p
        }
    }
}
