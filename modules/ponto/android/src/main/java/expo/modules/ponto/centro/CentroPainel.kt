package expo.modules.ponto.centro

import android.annotation.SuppressLint
import android.app.Notification
import android.app.RemoteInput
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.database.ContentObserver
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.service.notification.StatusBarNotification
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextClock
import android.widget.TextView
import expo.modules.ponto.Central
import expo.modules.ponto.MediaState
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * Painel do centro próprio: relógio, controlos, brilho e volume, música e notificações agrupadas, com as cores,
 * as letras, os cantos e os pontos do tema do NOTHING. Desce a seguir ao dedo e fecha a deslizar para cima,
 * no botão de voltar, ao tocar na pega, com o botão de início ou quando outra app vem para a frente.
 */
@SuppressLint("ViewConstructor")
class CentroPainel(private val s: CentroService, private val aoFechado: () -> Unit) : FrameLayout(s) {

    private val main = Handler(Looper.getMainLooper())
    private var tema = CentroEstado.tema(s)
    private var progresso = 0f
    private var aAnimar = false
    private var fechado = false

    private val folha = LinearLayout(s)
    private val scroll = ScrollView(s)
    private val conteudo = LinearLayout(s)
    private val caixaControlos = LinearLayout(s)
    private val caixaDeslizadores = LinearLayout(s)
    private val caixaMedia = LinearLayout(s)
    private val caixaNotificacoes = LinearLayout(s)
    private val pega = FrameLayout(s)
    private var bateria: TextView? = null

    private val mosaicos = LinkedHashMap<String, Mosaico>()
    private var brilho: Deslizador? = null
    private var volume: Deslizador? = null
    private var maisControlos = false
    private val expandidos = HashSet<String>()
    /** Uma resposta a ser escrita: o redesenho das notificações espera, para não perder o texto. */
    private var aEscrever = false
    private var adiarAberto: String? = null
    private var respostaAberta: String? = null

    private var topo = 0
    private var fundoInset = 0

    // ---------------------------------------------------------------- construção

    private fun sp(v: Float) = s.dpi(v * tema.densidade)

    private fun aplicarMargens() {
        val lado = sp(16f)
        folha.setPadding(lado, topo + sp(10f), lado, 0)
        pega.setPadding(0, 0, 0, fundoInset)
    }

    /** Volta a desenhar tudo (tema novo, rotação do ecrã). */
    fun reconstruir() {
        tema = CentroEstado.tema(s)
        removeAllViews()
        folha.removeAllViews(); conteudo.removeAllViews(); scroll.removeAllViews(); pega.removeAllViews()
        mosaicos.clear()
        construir()
        aplicarMargens()
        aplicarProgresso(progresso)
    }

    private fun construir() {
        folha.orientation = LinearLayout.VERTICAL
        val r = s.dp(tema.raioL)
        folha.background = GradientDrawable().apply {
            setColor(alfa(tema.fundo, tema.opacidadeFundo))
            cornerRadii = floatArrayOf(0f, 0f, 0f, 0f, r, r, r, r)
        }
        folha.isClickable = true
        addView(folha, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))

        folha.addView(cabecalho(), LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))

        conteudo.orientation = LinearLayout.VERTICAL
        conteudo.setPadding(0, sp(12f), 0, sp(24f))
        scroll.isVerticalScrollBarEnabled = false
        scroll.overScrollMode = View.OVER_SCROLL_NEVER
        scroll.isFillViewport = true
        scroll.addView(conteudo, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        folha.addView(scroll, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))

        for (c in listOf(caixaControlos, caixaDeslizadores, caixaMedia, caixaNotificacoes)) {
            c.removeAllViews()
            c.orientation = LinearLayout.VERTICAL
            conteudo.addView(c, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = sp(14f) })
        }
        construirControlos()
        construirDeslizadores()
        actualizarMedia()
        actualizarNotificacoes()

        // Pega em baixo: tocar ou deslizar para cima fecha.
        val traco = View(s).apply { background = fundo(s, alfa(tema.tinta, 90), 3f) }
        pega.addView(traco, LayoutParams(s.dpi(40f), s.dpi(4f), Gravity.CENTER_HORIZONTAL or Gravity.TOP).apply { topMargin = s.dpi(10f) })
        pega.minimumHeight = s.dpi(30f)
        pega.contentDescription = "Fechar o centro"
        pega.isClickable = true
        pega.setOnClickListener { fechar() }
        pega.setOnTouchListener(FecharAoDeslizar())
        folha.addView(pega, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
    }

    private fun cabecalho(): View {
        val linha = LinearLayout(s).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val esquerda = LinearLayout(s).apply { orientation = LinearLayout.VERTICAL }
        val relogio = TextClock(s).apply {
            format24Hour = "HH:mm"; format12Hour = "h:mm"
            setTextColor(tema.tinta)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 40f)
            typeface = Letras.titulo(s, tema)
            includeFontPadding = false
            if (tema.titulosPontos) letterSpacing = 0.04f
        }
        val data = TextClock(s).apply {
            val padrao = android.text.format.DateFormat.getBestDateTimePattern(java.util.Locale.getDefault(), "EEEEdMMMM")
            format24Hour = padrao; format12Hour = padrao
            setTextColor(tema.apagado)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Letras.corpo(s, tema)
        }
        esquerda.addView(relogio)
        val sub = LinearLayout(s).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        sub.addView(data)
        sub.addView(View(s).apply { background = fundo(s, tema.destaque, 999f) }, LinearLayout.LayoutParams(s.dpi(5f), s.dpi(5f)).apply { leftMargin = sp(8f); rightMargin = sp(8f) })
        val bat = texto(s, tema, "", 13f, tema.apagado)
        bateria = bat
        sub.addView(bat)
        esquerda.addView(sub, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = s.dpi(4f) })
        linha.addView(esquerda, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        linha.addView(pilula(s, tema, "Android") { CentroJanela.abrirPainelAndroid() }.apply {
            contentDescription = "Abrir o painel do Android"
        })
        val defs = FrameLayout(s).apply {
            val r = if (tema.pilula) 999f else tema.raioS
            background = fundo(s, alfa(tema.tinta, 18), r, alfa(tema.tinta, 30), tema.traco)
            contentDescription = "Definições do centro"
            isClickable = true
            setOnClickListener { abrirDefinicoesDoCentro() }
            addView(Glifo(s, "definicoes", tema), LayoutParams(s.dpi(18f), s.dpi(18f), Gravity.CENTER))
        }
        linha.addView(defs, LinearLayout.LayoutParams(s.dpi(40f), s.dpi(40f)).apply { leftMargin = sp(8f) })
        lerBateria()
        // Puxar para cima no cabeçalho também fecha.
        linha.isClickable = true
        linha.setOnTouchListener(FecharAoDeslizar())
        return linha
    }

    private fun lerBateria() {
        val i = try { s.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) } catch (e: Throwable) { null } ?: return
        val nivel = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val escala = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100).coerceAtLeast(1)
        val carga = i.getIntExtra(BatteryManager.EXTRA_STATUS, -1).let { it == BatteryManager.BATTERY_STATUS_CHARGING || it == BatteryManager.BATTERY_STATUS_FULL }
        if (nivel < 0) return
        val pct = nivel * 100 / escala
        bateria?.text = if (carga) "$pct %, a carregar" else "$pct %"
    }

    private fun abrirDefinicoesDoCentro() {
        fechar {
            try {
                s.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/ponto/centro")).setPackage(s.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (e: Throwable) {
                s.packageManager.getLaunchIntentForPackage(s.packageName)?.let { try { s.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (t: Throwable) {} }
            }
        }
    }

    // ---------------------------------------------------------------- controlos

    private fun construirControlos() {
        caixaControlos.removeAllViews()
        mosaicos.clear()
        val estado = CentroSistema.estado(s)
        val ap = CentroSistema.aparelho(s, estado)
        val disponiveis = Capacidades.ORDEM.map { Capacidades.capacidade(it, ap) }.filter { it.modo != Modo.INDISPONIVEL }
        val mostrados = if (maisControlos) disponiveis else disponiveis.take(6)
        val colunas = 3
        mostrados.chunked(colunas).forEach { grupo ->
            val linha = LinearLayout(s).apply { orientation = LinearLayout.HORIZONTAL }
            grupo.forEachIndexed { i, c ->
                val m = Mosaico(s, tema, c.id, c.nome)
                m.setOnClickListener { tocarControlo(c.id) }
                m.setOnLongClickListener { it.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); fechar { CentroSistema.abrirDefinicoes(s, c.id) }; true }
                mosaicos[c.id] = m
                linha.addView(m, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { if (i > 0) leftMargin = sp(8f) })
            }
            repeat(colunas - grupo.size) { linha.addView(View(s), LinearLayout.LayoutParams(0, 1, 1f).apply { leftMargin = sp(8f) }) }
            caixaControlos.addView(linha, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = sp(8f) })
        }
        if (disponiveis.size > 6) {
            val mais = texto(s, tema, if (maisControlos) "Menos controlos" else "Mais controlos", 13f, tema.destaque, negrito = true).apply {
                setPadding(0, sp(4f), 0, sp(4f))
                isClickable = true
                setOnClickListener { maisControlos = !maisControlos; construirControlos() }
            }
            caixaControlos.addView(mais)
        }
        actualizarControlos(estado)
    }

    private fun legenda(c: Capacidade, ligado: Boolean?): String = when (c.modo) {
        Modo.AUTORIZAR -> "Autorizar"
        Modo.PAINEL -> if (ligado == null) "Painel do Android" else if (ligado) "Ligado, painel do Android" else "Desligado, painel do Android"
        Modo.DEFINICOES -> if (ligado == null) "Definições do Android" else if (ligado) "Ligado, definições" else "Desligado, definições"
        Modo.PEDIDO -> if (ligado == true) "Ligado, definições" else "Desligado, o Android pede"
        else -> when (ligado) { true -> "Ligado"; false -> "Desligado"; null -> "" }
    }

    fun actualizarControlos(estado: Map<String, Any?> = CentroSistema.estado(s)) {
        val ap = CentroSistema.aparelho(s, estado)
        for ((id, m) in mosaicos) {
            val c = Capacidades.capacidade(id, ap)
            val l = CentroSistema.ligado(id, estado)
            m.mostrar(l, c.modo, legenda(c, l))
        }
        brilho?.let { d ->
            val pode = Settings.System.canWrite(s)
            d.bloqueado = !pode
            val b = (estado["brightness"] as? Number)?.toInt() ?: -1
            if (b >= 0) d.valor = sqrt(((b - 1).coerceAtLeast(0)) / 254f)
        }
        volume?.let { d ->
            val v = (estado["volume"] as? Number)?.toFloat() ?: 0f
            val max = (estado["volumeMax"] as? Number)?.toFloat() ?: 1f
            d.valor = if (max > 0) v / max else 0f
        }
    }

    private fun tocarControlo(id: String) {
        performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
        val estado = CentroSistema.estado(s)
        val cap = Capacidades.capacidade(id, CentroSistema.aparelho(s, estado))
        val bloqueado = CentroSistema.bloqueado(s) && CentroSistema.seguro(s)
        // No bloqueio seguro, os ecrãs do Android não abrem por cima: só os controlos directos funcionam.
        if (bloqueado && cap.modo != Modo.DIRECTO) { mosaicos[id]?.mostrar(CentroSistema.ligado(id, estado), cap.modo, "Desbloqueie primeiro"); return }
        if (cap.modo == Modo.DIRECTO) {
            when (CentroSistema.tocar(s, id, estado)) {
                CentroSistema.Efeito.ABRIU -> fechar()
                else -> main.postDelayed({ actualizarControlos() }, 150)
            }
            return
        }
        // Painel ou definições do Android: o centro fecha primeiro, para o ecrã do sistema ficar à frente.
        fechar { CentroSistema.tocar(s, id, CentroSistema.estado(s)) }
    }

    private fun construirDeslizadores() {
        caixaDeslizadores.removeAllViews()
        val b = Deslizador(s, tema, "brilho", "Brilho")
        b.aoMudar = { v, final -> mudarBrilho(v, final) }
        b.aoBloqueado = { fechar { CentroSistema.abrir(s, listOf(Central.writeSettingsIntent(s))) } }
        brilho = b
        val v = Deslizador(s, tema, "volume", "Volume da música")
        v.aoMudar = { x, _ ->
            val am = s.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            Central.setVolume(s, Math.round(x * max))
        }
        volume = v
        caixaDeslizadores.addView(b, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = sp(8f) })
        caixaDeslizadores.addView(v, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        if (!Settings.System.canWrite(s)) {
            caixaDeslizadores.addView(texto(s, tema, "Para mudar o brilho e a rotação aqui, toque no brilho e autorize Modificar definições do sistema.", 12f, tema.apagado, linhas = 3),
                LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = sp(6f) })
        }
    }

    private var ultimoBrilho = 0L

    private fun mudarBrilho(v: Float, final: Boolean) {
        val agora = System.currentTimeMillis()
        if (!final && agora - ultimoBrilho < 40) return
        ultimoBrilho = agora
        // Curva aproximada da percepção: metade do deslizador dá cerca de um quarto do brilho.
        Central.setBrightness(s, (1 + 254 * v * v).toInt())
    }

    // ---------------------------------------------------------------- música

    private val tique = object : Runnable {
        override fun run() {
            if (!isAttachedToWindow || fechado) return
            barraMusica?.valor = if (MediaState.dur > 0) MediaState.positionNow().toFloat() / MediaState.dur else 0f
            if (MediaState.playing) main.postDelayed(this, 1000)
        }
    }
    private var barraMusica: Deslizador? = null

    fun actualizarMedia() {
        caixaMedia.removeAllViews()
        barraMusica = null
        main.removeCallbacks(tique)
        if (MediaState.controller == null || MediaState.title.isBlank()) { caixaMedia.visibility = View.GONE; return }
        caixaMedia.visibility = View.VISIBLE
        val cartao = LinearLayout(s).apply {
            orientation = LinearLayout.VERTICAL
            background = fundoCartao(s, tema)
            val p = sp(14f); setPadding(p, p, p, p)
        }
        val topoMusica = LinearLayout(s).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        MediaState.art?.takeIf { !it.isRecycled }?.let { bmp ->
            val img = ImageView(s).apply {
                setImageBitmap(bmp); scaleType = ImageView.ScaleType.CENTER_CROP
                clipToOutline = true
                background = fundo(s, tema.cartao, tema.raioS)
                importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
            }
            topoMusica.addView(img, LinearLayout.LayoutParams(s.dpi(52f), s.dpi(52f)).apply { rightMargin = sp(12f) })
        }
        val textos = LinearLayout(s).apply { orientation = LinearLayout.VERTICAL }
        textos.addView(texto(s, tema, MediaState.title, 15f, tema.tinta, negrito = true))
        val app = if (MediaState.pkg.isNotEmpty()) CentroSistema.nomeApp(s, MediaState.pkg) else ""
        textos.addView(texto(s, tema, listOf(MediaState.artist, app).filter { it.isNotBlank() }.joinToString(", "), 13f, tema.apagado))
        topoMusica.addView(textos, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        cartao.addView(topoMusica)
        val botoes = LinearLayout(s).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
        fun botao(rotulo: String, accao: String, cheio: Boolean) = pilula(s, tema, rotulo, cheio) {
            Central.mediaAction(s, accao)
            main.postDelayed({ actualizarMedia() }, 250)
        }
        botoes.addView(botao("Anterior", "previous", false), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        botoes.addView(botao(if (MediaState.playing) "Pausa" else "Tocar", "toggle", true), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1.2f).apply { leftMargin = sp(8f); rightMargin = sp(8f) })
        botoes.addView(botao("Seguinte", "next", false), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        if (MediaState.canSeek && MediaState.dur > 0) {
            val barra = Deslizador(s, tema, "", "Posição da música").apply {
                valor = MediaState.positionNow().toFloat() / MediaState.dur
                aoMudar = { v, final -> if (final) Central.mediaSeek((v * MediaState.dur).toLong()) }
            }
            barraMusica = barra
            cartao.addView(barra, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, s.dpi(10f)).apply { topMargin = sp(12f) })
            if (MediaState.playing) main.postDelayed(tique, 1000)
        }
        cartao.addView(botoes, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = sp(12f) })
        // Tocar no cartão abre a app que está a tocar.
        cartao.isClickable = true
        cartao.setOnClickListener {
            val pi = MediaState.controller?.sessionActivity
            fechar {
                try {
                    if (pi != null) pi.send() else s.packageManager.getLaunchIntentForPackage(MediaState.pkg)?.let { s.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                } catch (e: Throwable) {}
            }
        }
        caixaMedia.addView(cartao)
    }

    // ---------------------------------------------------------------- notificações

    fun actualizarNotificacoes() {
        if (aEscrever) return
        caixaNotificacoes.removeAllViews()
        val bloqueado = CentroSistema.bloqueado(s)
        val seguro = CentroSistema.seguro(s)
        val accoes = Bloqueio.accoesPermitidas(bloqueado, seguro)
        val l = CentroSistema.ler(s, bloqueado, seguro, CentroEstado.conteudoNoBloqueio(s))
        val cab = LinearLayout(s).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        cab.addView(texto(s, tema, "Notificações", 20f, tema.tinta).apply { typeface = Letras.titulo(s, tema) },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        if (accoes && l.grupos.any { it.limpavel }) cab.addView(pilula(s, tema, "Limpar tudo") { Central.dismissAll(); main.postDelayed({ actualizarNotificacoes() }, 200) })
        caixaNotificacoes.addView(cab, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = sp(10f) })

        if (!l.acesso) {
            caixaNotificacoes.addView(aviso("O centro precisa do acesso às notificações para as mostrar.", "Dar acesso") {
                fechar { CentroSistema.abrir(s, listOf(MediaState.accessIntent(s))) }
            })
            return
        }
        if (!accoes && l.escondidas > 0) {
            caixaNotificacoes.addView(aviso("${l.escondidas} com o conteúdo escondido. Desbloqueie o telefone para ver e responder.", null, null))
        }
        if (l.grupos.isEmpty()) {
            caixaNotificacoes.addView(vazio())
            return
        }
        var seccao: Seccao? = null
        for (g in l.grupos) {
            if (g.seccao != seccao) {
                seccao = g.seccao
                if (g.seccao != Seccao.ALERTAS || l.grupos.any { it.seccao == Seccao.CONVERSAS }) {
                    caixaNotificacoes.addView(texto(s, tema, g.seccao.titulo.uppercase(), 11f, tema.apagado, negrito = true).apply { letterSpacing = 0.08f },
                        LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = sp(6f); bottomMargin = sp(6f) })
                }
            }
            caixaNotificacoes.addView(vistaGrupo(g, l, accoes), LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = sp(8f) })
        }
    }

    private fun aviso(msg: String, botao: String?, accao: (() -> Unit)?): View {
        val c = LinearLayout(s).apply { orientation = LinearLayout.VERTICAL; background = fundoCartao(s, tema); val p = sp(14f); setPadding(p, p, p, p) }
        c.addView(texto(s, tema, msg, 14f, tema.suave, linhas = 4))
        if (botao != null && accao != null) c.addView(pilula(s, tema, botao, cheio = true, aoTocar = accao),
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = sp(10f) })
        return c
    }

    /** Sem notificações: três pontos e uma frase curta. */
    private fun vazio(): View {
        val c = LinearLayout(s).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL; setPadding(0, sp(28f), 0, sp(28f)) }
        val pontos = LinearLayout(s).apply { orientation = LinearLayout.HORIZONTAL }
        repeat(3) { i -> pontos.addView(View(s).apply { background = fundo(s, if (i == 1) tema.destaque else alfa(tema.tinta, 70), 999f) }, LinearLayout.LayoutParams(s.dpi(6f), s.dpi(6f)).apply { if (i > 0) leftMargin = s.dpi(6f) }) }
        c.addView(pontos)
        c.addView(texto(s, tema, "Sem notificações", 14f, tema.apagado), LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = sp(10f) })
        return c
    }

    private fun icone(sbn: StatusBarNotification?): View {
        val v = ImageView(s).apply { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }
        try {
            val d = sbn?.notification?.smallIcon?.loadDrawable(s)
            if (d != null) { d.mutate().setTint(tema.tinta); v.setImageDrawable(d) } else v.background = fundo(s, tema.destaque, 999f)
        } catch (e: Throwable) { v.background = fundo(s, tema.destaque, 999f) }
        return v
    }

    private fun vistaGrupo(g: GrupoCentro, l: CentroSistema.Leitura, accoes: Boolean): View {
        val aberto = expandidos.contains(g.id)
        val c = LinearLayout(s).apply { orientation = LinearLayout.VERTICAL; background = fundoCartao(s, tema); val p = sp(14f); setPadding(p, sp(12f), p, sp(12f)) }
        val cab = LinearLayout(s).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        cab.addView(icone(l.sbn[g.itens.first().chave]), LinearLayout.LayoutParams(s.dpi(16f), s.dpi(16f)).apply { rightMargin = sp(8f) })
        val nome = if (g.conversa != null) "${g.app}, ${g.conversa}" else g.app
        cab.addView(texto(s, tema, nome, 12f, tema.suave, negrito = true), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        cab.addView(texto(s, tema, Agrupar.haQuanto(System.currentTimeMillis(), g.tempo), 12f, tema.apagado))
        if (g.itens.size > 1) {
            cab.addView(texto(s, tema, if (aberto) "Recolher" else "${g.itens.size}", 12f, tema.sobreDestaque, negrito = true).apply {
                background = fundo(s, tema.destaque, if (tema.pilula) 999f else tema.raioS)
                setPadding(s.dpi(8f), s.dpi(2f), s.dpi(8f), s.dpi(2f))
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { leftMargin = sp(8f) })
            cab.isClickable = true
            cab.contentDescription = if (aberto) "Recolher $nome" else "Mostrar as ${g.itens.size} notificações de $nome"
            cab.setOnClickListener { if (!expandidos.add(g.id)) expandidos.remove(g.id); actualizarNotificacoes() }
        }
        c.addView(cab)
        val mostrar = if (aberto) g.itens.take(12) else g.itens.take(1)
        val unico = g.itens.size == 1
        for (item in mostrar) c.addView(vistaItem(item, l, accoes, detalhe = aberto || unico),
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = sp(8f) })
        return c
    }

    private fun vistaItem(item: ItemCentro, l: CentroSistema.Leitura, accoes: Boolean, detalhe: Boolean): View {
        val sbn = l.sbn[item.chave]
        val so = l.mostrar[item.chave] == Mostrar.SO_APP
        val v = LinearLayout(s).apply { orientation = LinearLayout.VERTICAL }
        val titulo = if (so) "Conteúdo escondido" else item.titulo
        val corpo = if (so) "Desbloqueie para ver." else item.texto
        if (titulo.isNotBlank()) v.addView(texto(s, tema, titulo, 15f, tema.tinta, negrito = true))
        if (corpo.isNotBlank()) v.addView(texto(s, tema, corpo, 14f, tema.suave, linhas = if (detalhe) 8 else 2),
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = s.dpi(2f) })
        v.contentDescription = listOf(item.app, titulo, corpo).filter { x -> x.isNotBlank() }.joinToString(". ")
        if (!accoes || so) return v
        v.isClickable = true
        v.setOnClickListener { fechar { Central.open(s, item.chave) } }
        if (item.limpavel) v.setOnTouchListener(DeslizarParaLimpar(v) { Central.dismiss(item.chave); main.postDelayed({ actualizarNotificacoes() }, 120) })
        if (detalhe) v.addView(linhaAccoes(item, sbn), LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = sp(10f) })
        return v
    }

    private fun linhaAccoes(item: ItemCentro, sbn: StatusBarNotification?): View {
        val caixa = LinearLayout(s).apply { orientation = LinearLayout.VERTICAL }
        val linha = LinearLayout(s).apply { orientation = LinearLayout.HORIZONTAL }
        val rolar = android.widget.HorizontalScrollView(s).apply { isHorizontalScrollBarEnabled = false; addView(linha) }
        caixa.addView(rolar)
        fun junta(b: View) { linha.addView(b, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { rightMargin = sp(8f) }) }

        if (adiarAberto == item.chave) {
            listOf("15 min" to 15L, "1 hora" to 60L, "2 horas" to 120L).forEach { (r, min) ->
                junta(pilula(s, tema, r) { Central.snooze(item.chave, min * 60_000L); adiarAberto = null; main.postDelayed({ actualizarNotificacoes() }, 150) })
            }
            junta(pilula(s, tema, "Cancelar") { adiarAberto = null; actualizarNotificacoes() })
            return caixa
        }
        val acts: Array<Notification.Action> = sbn?.notification?.actions ?: emptyArray()
        acts.forEachIndexed { i, a ->
            val rotulo = a.title?.toString()?.trim().orEmpty()
            if (rotulo.isEmpty() || a.actionIntent == null || linha.childCount >= 3) return@forEachIndexed
            val resposta = a.remoteInputs?.firstOrNull { r: RemoteInput -> r.allowFreeFormInput }
            junta(pilula(s, tema, rotulo, cheio = resposta != null) {
                if (resposta != null) { respostaAberta = item.chave; aEscrever = false; actualizarNotificacoes() }
                else { Central.action(s, item.chave, i); main.postDelayed({ actualizarNotificacoes() }, 200) }
            })
            if (resposta != null && respostaAberta == item.chave) caixa.addView(campoResposta(item, i, resposta.label?.toString()))
        }
        if (Build.VERSION.SDK_INT >= 26) junta(pilula(s, tema, "Adiar") { adiarAberto = item.chave; actualizarNotificacoes() })
        if (item.limpavel) junta(pilula(s, tema, "Limpar") { Central.dismiss(item.chave); main.postDelayed({ actualizarNotificacoes() }, 120) })
        return caixa
    }

    private fun campoResposta(item: ItemCentro, indice: Int, dica: String?): View {
        val linha = LinearLayout(s).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val campo = EditText(s).apply {
            hint = dica?.takeIf { d -> d.isNotBlank() } ?: "Escrever resposta"
            setHintTextColor(tema.apagado)
            setTextColor(tema.tinta)
            typeface = Letras.corpo(s, tema)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            background = fundo(s, alfa(tema.tinta, 14), tema.raioM, alfa(tema.tinta, 40), tema.traco)
            setPadding(sp(12f), sp(10f), sp(12f), sp(10f))
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            maxLines = 4
            imeOptions = EditorInfo.IME_ACTION_SEND
            setOnFocusChangeListener { _, f -> aEscrever = f }
        }
        val enviar = {
            val txt = campo.text?.toString().orEmpty()
            if (txt.isNotBlank() && Central.reply(s, item.chave, indice, txt)) {
                campo.setText("")
                esconderTeclado(campo)
                aEscrever = false
                respostaAberta = null
                main.postDelayed({ actualizarNotificacoes() }, 300)
            }
        }
        campo.setOnEditorActionListener { _, acao, _ -> if (acao == EditorInfo.IME_ACTION_SEND) { enviar(); true } else false }
        linha.addView(campo, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        linha.addView(pilula(s, tema, "Enviar", cheio = true) { enviar() }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { leftMargin = sp(8f) })
        main.post { campo.requestFocus(); (s.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager)?.showSoftInput(campo, 0) }
        return linha.also { lv -> lv.layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = sp(10f) } }
    }

    private fun esconderTeclado(v: View) {
        try { (s.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager)?.hideSoftInputFromWindow(v.windowToken, 0) } catch (e: Throwable) {}
    }

    // ---------------------------------------------------------------- abrir, arrastar, fechar

    private fun aplicarProgresso(p: Float) {
        progresso = p.coerceIn(0f, 1f)
        val h = if (height > 0) height.toFloat() else resources.displayMetrics.heightPixels.toFloat()
        folha.translationY = -(1f - progresso) * h
        setBackgroundColor(alfa(0xFF000000.toInt(), (progresso * (if (tema.escuro) 110 else 70)).toInt()))
    }

    fun arrastar(dy: Float) {
        if (aAnimar || fechado) return
        val h = if (height > 0) height.toFloat() else resources.displayMetrics.heightPixels.toFloat()
        aplicarProgresso(Gesto.progresso(dy, h * 0.6f))
    }

    fun largar(velocidade: Float, rapido: Float) {
        if (fechado) return
        if (Gesto.abrirAoLargar(progresso, velocidade, rapido)) abrirTudo() else fechar()
    }

    fun abrirTudo() {
        if (fechado) return
        animarPara(1f) {
            requestFocus()
            @Suppress("DEPRECATION") announceForAccessibility("Centro do NOTHING aberto")
        }
    }

    /** Fecha com animação e, no fim, corre depois (por exemplo abrir uma notificação ou um ecrã do Android). */
    fun fechar(depois: (() -> Unit)? = null) {
        if (fechado) { depois?.invoke(); return }
        fechado = true
        esconderTeclado(this)
        animarPara(0f) {
            parar()
            aoFechado()
            depois?.let { main.post(it) }
        }
    }

    private fun animarPara(alvo: Float, fim: () -> Unit) {
        val dur = (tema.duracao * abs(alvo - progresso)).toLong()
        if (dur <= 0L) { aplicarProgresso(alvo); fim(); return }
        aAnimar = true
        val inicio = progresso
        val a = android.animation.ValueAnimator.ofFloat(inicio, alvo)
        a.duration = dur
        a.interpolator = android.view.animation.DecelerateInterpolator(1.6f)
        a.addUpdateListener { aplicarProgresso(it.animatedValue as Float) }
        a.addListener(object : android.animation.AnimatorListenerAdapter() {
            override fun onAnimationEnd(animation: android.animation.Animator) { aAnimar = false; fim() }
        })
        a.start()
    }

    /** Pára o que corre enquanto o painel está aberto. */
    fun parar() {
        fechado = true
        main.removeCallbacksAndMessages(null)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.action == KeyEvent.ACTION_UP) {
                if (respostaAberta != null || adiarAberto != null) { respostaAberta = null; adiarAberto = null; aEscrever = false; actualizarNotificacoes() }
                else fechar()
            }
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    /** Toque fora da folha (na parte escurecida, quando existe) fecha. */
    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_UP) fechar()
        return true
    }

    // ---------------------------------------------------------------- estado dos controlos enquanto aberto

    private val receptor = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, i: Intent?) {
            if (i?.action == Intent.ACTION_BATTERY_CHANGED) lerBateria()
            main.removeCallbacks(actualizar)
            main.postDelayed(actualizar, 100)
        }
    }
    private val actualizar = Runnable { if (!fechado) actualizarControlos() }
    private val observador = object : ContentObserver(main) {
        override fun onChange(selfChange: Boolean) { main.removeCallbacks(actualizar); main.postDelayed(actualizar, 100) }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        val f = IntentFilter().apply {
            addAction(android.net.wifi.WifiManager.WIFI_STATE_CHANGED_ACTION)
            addAction(android.bluetooth.BluetoothAdapter.ACTION_STATE_CHANGED)
            addAction(Intent.ACTION_AIRPLANE_MODE_CHANGED)
            addAction(android.location.LocationManager.MODE_CHANGED_ACTION)
            addAction(AudioManager.RINGER_MODE_CHANGED_ACTION)
            addAction("android.media.VOLUME_CHANGED_ACTION")
            addAction(android.app.NotificationManager.ACTION_INTERRUPTION_FILTER_CHANGED)
            @Suppress("DEPRECATION") addAction(android.net.ConnectivityManager.CONNECTIVITY_ACTION)
            addAction(Intent.ACTION_BATTERY_CHANGED)
            addAction("android.nfc.action.ADAPTER_STATE_CHANGED")
        }
        try {
            if (Build.VERSION.SDK_INT >= 33) s.registerReceiver(receptor, f, Context.RECEIVER_EXPORTED) else s.registerReceiver(receptor, f)
        } catch (e: Throwable) {}
        try {
            s.contentResolver.registerContentObserver(Settings.System.getUriFor(Settings.System.SCREEN_BRIGHTNESS), false, observador)
            s.contentResolver.registerContentObserver(Settings.System.getUriFor(Settings.System.ACCELEROMETER_ROTATION), false, observador)
        } catch (e: Throwable) {}
    }

    override fun onDetachedFromWindow() {
        try { s.unregisterReceiver(receptor) } catch (e: Throwable) {}
        try { s.contentResolver.unregisterContentObserver(observador) } catch (e: Throwable) {}
        main.removeCallbacksAndMessages(null)
        super.onDetachedFromWindow()
    }

    // O init fica depois de todas as propriedades: o Kotlin inicializa pela ordem do ficheiro.
    init {
        isFocusableInTouchMode = true
        clipChildren = false
        construir()
        // Margens do sistema: barra de estado em cima, barra de navegação ou gestos em baixo.
        setOnApplyWindowInsetsListener { _, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val sb = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                topo = sb.top; fundoInset = sb.bottom
            } else {
                @Suppress("DEPRECATION")
                run { topo = insets.systemWindowInsetTop; fundoInset = insets.systemWindowInsetBottom }
            }
            aplicarMargens()
            insets
        }
        aplicarProgresso(0f)
    }

    // ---------------------------------------------------------------- gestos auxiliares

    /** Deslizar para cima no cabeçalho ou na pega fecha; o painel segue o dedo. */
    private inner class FecharAoDeslizar : OnTouchListener {
        private var y0 = 0f
        private var a = false
        private val slop = ViewConfiguration.get(s).scaledTouchSlop
        private var vt: android.view.VelocityTracker? = null

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouch(v: View, e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { y0 = e.rawY; a = false; vt?.recycle(); vt = android.view.VelocityTracker.obtain().also { it.addMovement(e) } }
                MotionEvent.ACTION_MOVE -> {
                    vt?.addMovement(e)
                    val dy = e.rawY - y0
                    if (!a && dy < -slop) a = true
                    if (a && !aAnimar) {
                        val h = if (height > 0) height.toFloat() else 1f
                        aplicarProgresso(1f + dy / (h * 0.6f))
                        return true
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    vt?.addMovement(e); vt?.computeCurrentVelocity(1000)
                    val vel = vt?.yVelocity ?: 0f
                    vt?.recycle(); vt = null
                    if (a) {
                        a = false
                        val rapido = ViewConfiguration.get(s).scaledMinimumFlingVelocity * 6f
                        if (Gesto.abrirAoLargar(progresso, vel, rapido)) animarPara(1f) {} else fechar()
                        return true
                    }
                }
            }
            return false
        }
    }

    /** Deslizar para o lado numa notificação limpa-a. */
    private inner class DeslizarParaLimpar(private val alvo: View, private val limpar: () -> Unit) : OnTouchListener {
        private var x0 = 0f
        private var y0 = 0f
        private var a = false
        private val slop = ViewConfiguration.get(s).scaledTouchSlop

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouch(v: View, e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { x0 = e.rawX; y0 = e.rawY; a = false }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - x0
                    if (!a && abs(dx) > slop * 2 && abs(dx) > abs(e.rawY - y0) * 1.5f) { a = true; v.parent?.requestDisallowInterceptTouchEvent(true) }
                    if (a) { alvo.translationX = dx; alvo.alpha = 1f - (abs(dx) / alvo.width.coerceAtLeast(1)).coerceIn(0f, 0.8f); return true }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    if (a) {
                        a = false
                        val dx = e.rawX - x0
                        if (abs(dx) > alvo.width * 0.35f) {
                            alvo.animate().translationX(if (dx > 0) alvo.width.toFloat() else -alvo.width.toFloat()).alpha(0f)
                                .setDuration(if (tema.duracao > 0) 160 else 0).withEndAction { limpar() }.start()
                        } else alvo.animate().translationX(0f).alpha(1f).setDuration(if (tema.duracao > 0) 160 else 0).start()
                        return true
                    }
                }
            }
            return false
        }
    }
}
