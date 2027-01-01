package expo.modules.ponto.keyboard

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.widget.AbsListView
import android.widget.BaseAdapter
import android.widget.GridView
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView
import expo.modules.ponto.Lingua
import expo.modules.ponto.R

/** Acções dos painéis de emojis e da área de transferência. */
interface PanelHost {
    fun onPanelText(text: String, emoji: Boolean)
    /** Procurar emojis: o painel fecha-se e o teclado escreve na pesquisa. */
    fun onPanelSearch() {}
    fun onPanelDelete()
    fun onPanelBack()
    fun onPanelHaptic(v: View)
}

private fun Context.dp(v: Float): Int = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics).toInt()

private fun pill(color: Int, radius: Float): GradientDrawable = GradientDrawable().apply { setColor(color); cornerRadius = radius }

/** Barra de baixo dos painéis: ABC para voltar às letras e apagar. */
private fun bottomBar(ctx: Context, p: Palette, host: PanelHost, middle: View?): LinearLayout = LinearLayout(ctx).apply {
    orientation = LinearLayout.HORIZONTAL
    gravity = Gravity.CENTER_VERTICAL
    val pad = ctx.dp(4f)
    setPadding(pad, pad, pad, pad)
    val abc = TextView(ctx).apply {
        text = "ABC"; gravity = Gravity.CENTER; setTextColor(p.specialText); textSize = 15f
        background = pill(p.special, ctx.dp(10f).toFloat()); contentDescription = Lingua.s(ctx, R.string.kb_voltar_letras)
        setOnClickListener { v -> host.onPanelHaptic(v); host.onPanelBack() }
    }
    addView(abc, LinearLayout.LayoutParams(ctx.dp(64f), ViewGroup.LayoutParams.MATCH_PARENT))
    if (middle != null) addView(middle, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f).apply { setMargins(pad, 0, pad, 0) })
    else addView(View(ctx), LinearLayout.LayoutParams(0, 1, 1f))
    val del = TextView(ctx).apply {
        text = "\u232B"; gravity = Gravity.CENTER; setTextColor(p.specialText); textSize = 18f
        background = pill(p.special, ctx.dp(10f).toFloat()); contentDescription = Lingua.s(ctx, R.string.kb_apagar)
        setOnClickListener { v -> host.onPanelHaptic(v); host.onPanelDelete() }
    }
    addView(del, LinearLayout.LayoutParams(ctx.dp(64f), ViewGroup.LayoutParams.MATCH_PARENT))
}

/** Painel de emojis: separadores por grupo (primeiro os recentes) e grelha que desliza. */
@SuppressLint("ViewConstructor")
class EmojiPanel(ctx: Context, private val p: Palette, private val host: PanelHost, private val recent: () -> List<String>) : LinearLayout(ctx) {
    private val groups: List<Emoji.Group> = KeyboardStore.drawableGroups()
    private var items: List<String> = emptyList()
    private val tabs = LinearLayout(ctx)
    private val grid = GridView(ctx)
    private var selected = -1

    private val adapter = object : BaseAdapter() {
        override fun getCount() = items.size
        override fun getItem(position: Int) = items[position]
        override fun getItemId(position: Int) = position.toLong()
        override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
            val tv = (convertView as? TextView) ?: TextView(context).apply {
                gravity = Gravity.CENTER
                textSize = 26f
                layoutParams = AbsListView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, context.dp(48f))
            }
            tv.text = items[position]
            tv.contentDescription = items[position]
            return tv
        }
    }

    init {
        orientation = VERTICAL
        setBackgroundColor(p.bg)
        tabs.orientation = HORIZONTAL
        // Procurar: o teclado volta às letras e a faixa mostra os emojis que batem com o que se escreve.
        tabs.addView(TextView(ctx).apply {
            text = "\uD83D\uDD0D"; gravity = Gravity.CENTER; textSize = 18f; contentDescription = Lingua.s(ctx, R.string.kb_procurar_emojis)
            setOnClickListener { v -> host.onPanelHaptic(v); host.onPanelSearch() }
        }, LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        val all = listOf("🕘" to Lingua.s(ctx, R.string.kb_recentes)) + groups.map { it.icon to it.name }
        for ((i, t) in all.withIndex()) {
            val tv = TextView(ctx).apply {
                text = t.first; gravity = Gravity.CENTER; textSize = 18f; contentDescription = t.second
                setOnClickListener { v -> host.onPanelHaptic(v); select(i) }
            }
            tabs.addView(tv, LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        }
        addView(tabs, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ctx.dp(42f)))
        grid.numColumns = GridView.AUTO_FIT
        grid.columnWidth = ctx.dp(46f)
        grid.stretchMode = GridView.STRETCH_COLUMN_WIDTH
        grid.adapter = adapter
        grid.isVerticalScrollBarEnabled = false
        grid.selector = pill(p.pressedKey, ctx.dp(10f).toFloat())
        grid.setOnItemClickListener { _, v, pos, _ -> host.onPanelHaptic(v); host.onPanelText(items[pos], true) }
        addView(grid, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        addView(bottomBar(ctx, p, host, null), LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ctx.dp(50f)))
        select(if (recent().isEmpty()) 1 else 0)
    }

    fun select(i: Int) {
        selected = i
        items = if (i == 0) recent().ifEmpty { groups.firstOrNull()?.items ?: emptyList() } else groups.getOrNull(i - 1)?.items ?: emptyList()
        // O primeiro separador é o de procurar: os grupos começam no segundo.
        for (k in 1 until tabs.childCount) {
            val v = tabs.getChildAt(k)
            v.background = if (k - 1 == i) pill(p.special, context.dp(10f).toFloat()) else null
        }
        adapter.notifyDataSetChanged()
        grid.setSelection(0)
    }

    fun refresh() { if (selected == 0) select(0) }
}

/** Painel da área de transferência: textos copiados na última hora, só com o histórico ligado. */
@SuppressLint("ViewConstructor")
class ClipPanel(ctx: Context, private val p: Palette, private val host: PanelHost, private val enabled: Boolean) : LinearLayout(ctx) {
    private var items: List<String> = emptyList()
    private val list = ListView(ctx)
    private val empty = TextView(ctx)

    private val adapter = object : BaseAdapter() {
        override fun getCount() = items.size
        override fun getItem(position: Int) = items[position]
        override fun getItemId(position: Int) = position.toLong()
        override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
            val tv = (convertView as? TextView) ?: TextView(context).apply {
                setTextColor(p.keyText); textSize = 15f; maxLines = 3; ellipsize = TextUtils.TruncateAt.END
                val pad = context.dp(12f)
                setPadding(pad, pad, pad, pad)
                background = pill(p.key, context.dp(12f).toFloat())
            }
            tv.text = items[position]
            return tv
        }
    }

    init {
        orientation = VERTICAL
        setBackgroundColor(p.bg)
        val header = LinearLayout(ctx).apply {
            orientation = HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            val pad = ctx.dp(12f)
            setPadding(pad, 0, ctx.dp(4f), 0)
            addView(TextView(ctx).apply {
                text = Lingua.s(ctx, R.string.kb_area_transferencia); setTextColor(p.keyText); textSize = 15f; typeface = Typeface.DEFAULT_BOLD
            }, LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            if (enabled) addView(TextView(ctx).apply {
                text = Lingua.s(ctx, R.string.kb_limpar); setTextColor(p.accent); textSize = 15f; gravity = Gravity.CENTER
                val pd = ctx.dp(10f); setPadding(pd, pd, pd, pd)
                contentDescription = Lingua.s(ctx, R.string.kb_limpar_historico)
                setOnClickListener { v -> host.onPanelHaptic(v); KeyboardStore.clearClips(); reload() }
            })
        }
        addView(header, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ctx.dp(44f)))
        list.adapter = adapter
        list.divider = null
        list.dividerHeight = ctx.dp(6f)
        list.setPadding(ctx.dp(8f), 0, ctx.dp(8f), 0)
        list.clipToPadding = false
        list.selector = pill(p.pressedKey, ctx.dp(12f).toFloat())
        list.setOnItemClickListener { _, v, pos, _ -> host.onPanelHaptic(v); host.onPanelText(items[pos], false) }
        list.setOnItemLongClickListener { _, v, pos, _ ->
            v.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
            KeyboardStore.removeClip(items[pos]); reload(); true
        }
        empty.setTextColor(p.hint); empty.textSize = 14f; empty.gravity = Gravity.CENTER
        val pad = ctx.dp(20f)
        empty.setPadding(pad, pad, pad, pad)
        addView(list, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        addView(empty, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        addView(bottomBar(ctx, p, host, null), LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ctx.dp(50f)))
        reload()
    }

    fun reload() {
        items = if (enabled) KeyboardStore.clips().map { it.text } else emptyList()
        adapter.notifyDataSetChanged()
        val none = items.isEmpty()
        list.visibility = if (none) View.GONE else View.VISIBLE
        empty.visibility = if (none) View.VISIBLE else View.GONE
        empty.text = if (!enabled) "O histórico da área de transferência está desligado. Ligue-o em Definições, Teclado. Fica só neste telefone e apaga-se ao fim de uma hora."
        else "Não copiou nenhum texto na última hora."
    }
}
