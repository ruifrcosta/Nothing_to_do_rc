package expo.modules.ponto.familia

import org.json.JSONObject
import java.util.Calendar

/**
 * Regras de tempo no telefone da criança: a mesma decisão de packages/services/familia/tempo.ts (decidir), em Kotlin,
 * para valer com a app fechada. A política chega em JSON (definirRegras) e fica guardada no telefone.
 * Ordem: nunca bloquear e sempre permitidas; hora de deitar; precisa de autorização; limites da app, da categoria e
 * total, com o tempo extra aprovado para hoje.
 */
object FamiliaRegras {
    val NUNCA = setOf(
        "com.osam.nothing.familia", "com.osam.nothingapp", "com.android.phone", "com.android.dialer", "com.google.android.dialer",
        "com.samsung.android.dialer", "com.huawei.contacts", "com.android.emergency", "com.android.settings", "com.android.systemui",
        "com.android.server.telecom", "com.android.incallui"
    )

    data class Deitar(val inicio: Int, val fim: Int, val dias: Set<Int>)
    data class Extra(val alvo: String, val minutos: Int, val dia: String)
    data class Politica(
        val porApp: Map<String, Int>, val porCategoria: Map<String, Int>, val total: Int?, val deitar: Deitar?,
        val sempre: Set<String>, val bloqueadas: Set<String>, val autorizadas: Set<String>, val extra: List<Extra>
    )

    enum class Motivo { LIVRE, SEMPRE, DEITAR, BLOQUEADA, LIMITE_APP, LIMITE_CATEGORIA, LIMITE_TOTAL }
    data class Decisao(val permitido: Boolean, val motivo: Motivo, val restanteMs: Long?)

    private fun hhmm(s: String?): Int? {
        val m = Regex("^([01]\\d|2[0-3]):([0-5]\\d)$").find(s ?: return null) ?: return null
        return m.groupValues[1].toInt() * 60 + m.groupValues[2].toInt()
    }

    fun ler(json: String?): Politica? {
        if (json.isNullOrBlank()) return null
        return try {
            val o = JSONObject(json)
            if (o.optInt("v") != 1) return null
            fun mapa(k: String): Map<String, Int> {
                val r = mutableMapOf<String, Int>()
                val x = o.optJSONObject(k) ?: return r
                for (key in x.keys()) { val n = x.optDouble(key, -1.0); if (n >= 0 && n <= 1440) r[key] = n.toInt() }
                return r
            }
            fun lista(k: String): Set<String> {
                val a = o.optJSONArray(k) ?: return emptySet()
                return (0 until a.length()).mapNotNull { a.optString(it, null) }.toSet()
            }
            val d = o.optJSONObject("deitar")
            val deitar = if (d != null) {
                val i = hhmm(d.optString("inicio")); val f = hhmm(d.optString("fim"))
                val dias = d.optJSONArray("dias")?.let { a -> (0 until a.length()).map { a.optInt(it, -1) }.filter { it in 0..6 }.toSet() } ?: emptySet()
                if (i != null && f != null && i != f) Deitar(i, f, dias) else null
            } else null
            val ex = o.optJSONArray("extra")
            val extra = if (ex != null) (0 until ex.length()).mapNotNull { k ->
                val e = ex.optJSONObject(k) ?: return@mapNotNull null
                Extra(e.optString("alvo"), e.optInt("minutos", 0), e.optString("dia"))
            } else emptyList()
            val total = if (o.isNull("total") || !o.has("total")) null else o.optInt("total", -1).takeIf { it in 0..1440 }
            Politica(mapa("porApp"), mapa("porCategoria"), total, deitar, lista("sempre"), lista("bloqueadas"), lista("autorizadas"), extra)
        } catch (e: Exception) { null }
    }

    fun dia(t: Long): String {
        val c = Calendar.getInstance().apply { timeInMillis = t }
        return String.format("%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))
    }

    fun dentroDeitar(d: Deitar?, t: Long): Boolean {
        if (d == null) return false
        val c = Calendar.getInstance().apply { timeInMillis = t }
        val m = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE)
        val hoje = c.get(Calendar.DAY_OF_WEEK) - 1 // 0 = domingo, como em JavaScript
        val ontem = (hoje + 6) % 7
        return if (d.inicio < d.fim) m >= d.inicio && m < d.fim && hoje in d.dias
        else if (m >= d.inicio) hoje in d.dias
        else if (m < d.fim) ontem in d.dias
        else false
    }

    private fun extra(p: Politica, alvo: String, dia: String) = p.extra.filter { it.alvo == alvo && it.dia == dia }.sumOf { maxOf(0, it.minutos) }

    fun decidir(pacote: String, categoria: String, uso: Map<String, Long>, categorias: Map<String, String>, p: Politica?, agora: Long): Decisao {
        if (p == null || pacote in NUNCA || pacote in p.sempre) return Decisao(true, if (p == null) Motivo.LIVRE else Motivo.SEMPRE, null)
        if (dentroDeitar(p.deitar, agora)) return Decisao(false, Motivo.DEITAR, 0)
        if (pacote in p.bloqueadas && pacote !in p.autorizadas) return Decisao(false, Motivo.BLOQUEADA, 0)
        val hoje = dia(agora)
        val limites = mutableListOf<Pair<Motivo, Long>>()
        p.porApp[pacote]?.let { l -> limites.add(Motivo.LIMITE_APP to ((l + extra(p, pacote, hoje)) * 60_000L - (uso[pacote] ?: 0L))) }
        p.porCategoria[categoria]?.let { l ->
            val usado = uso.filter { (k, _) -> (categorias[k] ?: "outras") == categoria && k !in p.sempre && k !in NUNCA }.values.sum()
            limites.add(Motivo.LIMITE_CATEGORIA to ((l + extra(p, categoria, hoje)) * 60_000L - usado))
        }
        p.total?.let { l ->
            val usado = uso.filter { (k, _) -> k !in p.sempre && k !in NUNCA }.values.sum()
            limites.add(Motivo.LIMITE_TOTAL to ((l + extra(p, "total", hoje)) * 60_000L - usado))
        }
        if (limites.isEmpty()) return Decisao(true, Motivo.LIVRE, null)
        val pior = limites.minByOrNull { it.second }!!
        return if (pior.second <= 0) Decisao(false, pior.first, 0) else Decisao(true, Motivo.LIVRE, pior.second)
    }

    fun texto(d: Decisao, nome: String): String = when (d.motivo) {
        Motivo.DEITAR -> "Está na hora de deitar. Só as apps sempre permitidas ficam abertas."
        Motivo.BLOQUEADA -> "$nome precisa de autorização. Pode pedir à família."
        Motivo.LIMITE_APP -> "Acabou o tempo de hoje para $nome."
        Motivo.LIMITE_CATEGORIA -> "Acabou o tempo de hoje para este tipo de apps."
        Motivo.LIMITE_TOTAL -> "Acabou o tempo de ecrã de hoje."
        else -> ""
    }

    /** Categoria do Android (ApplicationInfo.category) para as do NOTHING, como em tempo.ts (categoriaAndroid). */
    fun categoria(c: Int): String = when (c) {
        0 -> "jogos"; 1 -> "musica"; 2 -> "video"; 3 -> "fotografia"; 4 -> "social"; 5 -> "noticias"; 6 -> "mapas"; 7 -> "produtividade"
        else -> "outras"
    }
}

/** Distâncias e lugares: o mesmo cálculo de packages/services/familia/geo.ts (avaliarLugares). */
object FamiliaGeo {
    data class Lugar(val id: String, val lat: Double, val lon: Double, val raio: Double, val chegada: Boolean, val saida: Boolean, val membros: Set<String>)
    data class Evento(val lugar: String, val tipo: String)

    fun distanciaM(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val r = Math.PI / 180
        val dLat = (lat2 - lat1) * r; val dLon = (lon2 - lon1) * r
        val x = Math.sin(dLat / 2).let { it * it } + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2).let { it * it }
        return 2 * 6371000.0 * Math.asin(minOf(1.0, Math.sqrt(x)))
    }

    /** Devolve o estado novo (dentro ou fora por lugar) e os eventos. A primeira leitura de cada lugar não avisa. */
    fun avaliar(anterior: Map<String, String>, lat: Double, lon: Double, precisao: Double?, lugares: List<Lugar>, eu: String): Pair<Map<String, String>, List<Evento>> {
        val estado = mutableMapOf<String, String>()
        val eventos = mutableListOf<Evento>()
        for (g in lugares) {
            if (g.membros.isNotEmpty() && eu !in g.membros) continue
            val antes = anterior[g.id]
            if (precisao != null && precisao > maxOf(200.0, g.raio * 2)) { if (antes != null) estado[g.id] = antes; continue }
            val d = distanciaM(lat, lon, g.lat, g.lon)
            val margem = maxOf(50.0, minOf(g.raio, precisao ?: 50.0))
            val agora = if (antes == "dentro") (if (d > g.raio + margem) "fora" else "dentro") else (if (d <= g.raio) "dentro" else "fora")
            estado[g.id] = agora
            if (antes != null && antes != agora) {
                if (agora == "dentro" && g.chegada) eventos.add(Evento(g.id, "chegou"))
                if (agora == "fora" && g.saida) eventos.add(Evento(g.id, "saiu"))
            }
        }
        return estado to eventos
    }
}
