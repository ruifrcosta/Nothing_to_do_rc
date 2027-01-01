import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ACCENTS, ThemePreview, resolveStyle, useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { hexToHsl, hsl, normHex } from '@nothing/core/temas/cor';
import { FAMILIAS, OPCOES, type Estilo, type Familia, type Modo, type Tema } from '@nothing/core/temas/modelo';
import { TEMAS } from '@nothing/core/temas/catalogo';
import { todosTemas, type TemaPersonalizado } from '@nothing/core/temas/personalizado';
import { tokensDe, paletaDe } from '@nothing/core/temas/tokens';
import { comLetra, ESCALAS_LETRA, PESOS_LETRA, paresDisponiveis, temLetraPropria, type ParLetra } from '@nothing/core/temas/letra';
import { coresTeclado } from '@nothing/core/temas/teclado';
import {
  ajustar, aplicarConjunto, avaliarContraste, conjuntoDoRascunho, destaquesDoFundo, type Conjunto, type Rascunho, type WidgetRascunho,
} from '@nothing/core/personalizar';
import { TIPOS_FUNDO, analiseDaReceita, receitaDoTema, type TipoFundo } from '@nothing/core/fundos/modelo';
import { CENAS, type TipoCena } from '@nothing/core/fundos/animado';
import { escolherImagem, useWall } from '@nothing/core/wallpaper';
import { launcherAvailable } from '@nothing/core/launcher';
import { KEYBOARD_THEMES, THEME_NOTHING, THEME_SYSTEM } from '@nothing/native/keyboard';
import { Ponto, type IconPack } from '@nothing/native';
import { Button, Chip, Chips, Field, Row, SearchField, T, tap } from '@nothing/ui/kit';
import { ICON_SHAPES, ICON_STYLES, listIconPacks, resetThemedIcons } from '@nothing/ui/themedIcons';
import { useProgressive } from '@nothing/ui/progressive';
import { Amostra, AmostraCor, Escolhas, FilaAmostras, Interruptor, Seccao } from '@nothing/ui/personalizar';
import { TemaMiniatura } from '@nothing/services/temas/ui';
import { temaParaCentro } from '@nothing/services/centro/tema';
import { CentroPreview } from '../centroProprio';
import { READY_THEMES } from '../themes';
import { LOCK_STYLES } from '../system';
import { FundoMini } from '../home/fundosUi';
import { InTheme, Schematic } from '../home/ecra/galeria';
import { BAR_POSITIONS, CLOCK_POSITIONS, DENSITIES, DOCK_POSITIONS, GRUPOS, GRUPO_DA_DISPOSICAO, LAYOUTS, PRESETS, presetsPorGrupo } from '../home/ecra/disposicoes';
import { GRIDS, gridOf } from '../home/ecra/grelha';
import { FAMILIES, defaultSpan, getWidgetDef, presetsFor, searchWidgets, type Family } from '../home/widgetRegistry';
import { useProfiles, type Profile } from '../home/profiles';
import { IconePrevia } from './previa';
import { OrganizarGaveta } from '../home/gaveta/definicoes';
import { tLauncher } from '../i18n';

/*
 * Separadores da folha do Personalizar. Cada um só muda o rascunho (pela função `mudar`, que guarda o histórico);
 * nada é escrito no telefone antes de Aplicar.
 */

export type PropsSep = {
  r: Rascunho;
  mudar: (f: (r: Rascunho) => Rascunho, chave?: string) => void;
  tema: Tema;
  modo: Modo;
  meus: TemaPersonalizado[];
  lado: 'inicio' | 'bloqueio';
};

/** Fundos gerados em que a densidade muda o desenho. */
const TEM_DENSIDADE: TipoFundo[] = ['grelha', 'faixa', 'desenho', 'barras', 'cursor', 'pontos', 'linhas'];
const carimbo = () => Date.now().toString(36);

/* ================================================================ Estilo */

export function SepEstilo({ r, mudar, meus, onPerfil }: PropsSep & { onPerfil: (p: Profile) => void }) {
  const { width } = useWindowDimensions();
  const actual = conjuntoDoRascunho(r, PRESETS as Conjunto[]);
  const thumb = Math.min(96, (Math.min(width, 680) - 72) / 3.4);
  const { list } = useProfiles();
  const base = resolveStyle(r.tema, meus);
  const afinar = <K extends keyof Estilo>(titulo: string, k: K, opcoes: readonly (readonly [Estilo[K], string])[]) => (
    <Escolhas rotulo={titulo} valor={(r.ajustes[k] ?? base[k]) as string} opcoes={opcoes as unknown as [string, string][]}
      onMudar={(v) => mudar((x) => ({ ...x, ajustes: ajustar(x.ajustes, base, k, v) }), `ajuste-${String(k)}`)} />
  );
  return (
    <>
      {presetsPorGrupo().map(({ grupo, presets }) => (
        <Seccao key={grupo.id} titulo={grupo.nome} nota={grupo.nota}>
          <FilaAmostras>
            {presets.map((p) => (
              <Amostra key={p.id} escolhida={actual === p.id} largura={thumb} nome={p.name} nota={p.desc} raio={14} onPress={() => mudar((x) => aplicarConjunto(x, p as Conjunto, carimbo()))}>
                <InTheme preset={p}><Schematic style={p.style} width={thumb} pages={p.pages} /></InTheme>
              </Amostra>
            ))}
          </FilaAmostras>
        </Seccao>
      ))}
      {list.length > 0 && (
        <Seccao titulo="Os meus estilos" nota="Guardados com Guardar como estilo. Tocar põe-no na pré-visualização.">
          {list.map((p) => <Row key={p.id} title={p.name} subtitle={p.setup.estilo ? tLauncher('personalizar_separadores.tema', { nome: resolveStyle(p.setup.estilo, meus).nome }) : undefined} onPress={() => { tap('select'); onPerfil(p); }} />)}
        </Seccao>
      )}
      <Seccao titulo="Afinar" nota={`Por cima do tema ${base.nome}. Escolher outro estilo volta aos valores dele.`}>
        {afinar(tLauncher('personalizar_separadores.cantos'), 'raio', OPCOES.raio)}
        {afinar(tLauncher('personalizar_separadores.cartoes_widgets'), 'superficie', OPCOES.superficie)}
        {afinar(tLauncher('personalizar_separadores.densidade'), 'densidade', OPCOES.densidade)}
        {afinar(tLauncher('personalizar_separadores.linhas'), 'traco', OPCOES.traco)}
        {afinar(tLauncher('personalizar_separadores.assinatura'), 'assinatura', OPCOES.assinatura)}
        {afinar(tLauncher('personalizar_separadores.movimento'), 'movimento', OPCOES.movimento)}
      </Seccao>
    </>
  );
}

/* ================================================================ Cores */

const MATIZES = Array.from({ length: 18 }, (_, i) => i * 20);
type Cat = 'todos' | 'meus' | Familia;

export function SepCores({ r, mudar, tema, modo, meus }: PropsSep) {
  const { theme } = useTheme();
  const wall = useWall();
  const pal = paletaDe(tema, modo);
  const [cat, setCat] = useState<Cat>('fdaie');
  const [hex, setHex] = useState(r.destaque ?? '');
  useEffect(() => { setHex(r.destaque ?? ''); }, [r.destaque]);
  const lista = useMemo(() => {
    const todos = todosTemas(meus);
    return cat === 'todos' ? todos : cat === 'meus' ? todos.filter((t) => meus.some((m) => m.id === t.id)) : todos.filter((t) => t.familia === cat && TEMAS.includes(t));
  }, [cat, meus]);
  const visiveis = useProgressive(lista.length, 6, 6);
  const av = avaliarContraste(pal);
  // Cores tiradas do fundo do rascunho: da análise da imagem do Android ou da receita do fundo gerado.
  const analise = r.fundo.tipo === 'gerado'
    ? analiseDaReceita(receitaDoTema(pal, modo, r.fundo.gerado.tipo, { densidade: r.fundo.gerado.densidade, grao: r.fundo.gerado.grao, semente: r.fundo.gerado.semente }))
    : wall.analysis;
  const doFundo = destaquesDoFundo(analise, [pal.bg, pal.card]);
  const [h0] = hexToHsl(r.destaque ?? pal.accent);
  const cor = (c: string | null) => mudar((x) => ({ ...x, destaque: c }), 'destaque');
  const modoOpcoes: ['system' | 'light' | 'dark', string][] = [['system', tLauncher('personalizar_separadores.automatico')], ['light', tLauncher('personalizar_separadores.claro')], ['dark', tLauncher('personalizar_separadores.escuro')]];
  return (
    <>
      <Escolhas rotulo="Modo" valor={r.modo} opcoes={modoOpcoes} onMudar={(v) => mudar((x) => ({ ...x, modo: v }))} />
      <Seccao titulo="Paleta" nota={`${tema.nome}. ${tema.nota}`}>
        <Chips>
          {([['fdaie', 'FDAIE'], ['todos', tLauncher('personalizar_separadores.todas')], ...(meus.length ? [['meus', tLauncher('personalizar_separadores.minhas')]] : []), ...FAMILIAS.filter((f) => f.id !== 'fdaie').map((f) => [f.id, f.nome])] as [Cat, string][]).map(([k, l]) => (
            <Chip key={k} label={l} active={cat === k} onPress={() => { tap('select'); setCat(k); }} />
          ))}
        </Chips>
        <FilaAmostras gap={12}>
          {lista.slice(0, visiveis).map((t) => (
            <Amostra key={t.id} escolhida={r.tema === t.id} largura={76} nome={t.nome} nota={t.nota} raio={12}
              onPress={() => mudar((x) => ({ ...x, tema: t.id, destaque: null, ajustes: {} }))}>
              <TemaMiniatura tema={t} modo={t.modo === 'claro' ? 'light' : t.modo === 'escuro' ? 'dark' : modo} largura={76} />
            </Amostra>
          ))}
        </FilaAmostras>
      </Seccao>
      <Seccao titulo="Cor de destaque" nota="Ajustada sempre para se ler bem sobre o fundo.">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
          <Pressable onPress={() => { tap('select'); cor(null); }} accessibilityRole="radio" accessibilityState={{ selected: !r.destaque }} accessibilityLabel={tLauncher('personalizar_separadores.cor_tema')}
            style={{ height: 40, paddingHorizontal: 12, borderRadius: 20, justifyContent: 'center', borderWidth: !r.destaque ? 2 : StyleSheet.hairlineWidth, borderColor: !r.destaque ? theme.ink : theme.line, marginRight: 4 }}>
            <T size={12} weight="600">{tLauncher('personalizar_separadores.tema_2')}</T>
          </Pressable>
          {doFundo.map((c) => <AmostraCor key={`f${c}`} cor={c} escolhida={r.destaque === c} nome="Cor do fundo" onPress={() => cor(c)} tamanho={34} />)}
          {Object.entries(ACCENTS).map(([k, v]) => <AmostraCor key={k} cor={v} escolhida={r.destaque === v} nome={k} onPress={() => cor(v)} tamanho={30} />)}
        </View>
        {doFundo.length > 0 && <T size={12} muted>{tLauncher('personalizar_separadores.primeiras_cores_vem_fundo')}</T>}
        <View style={{ flexDirection: 'row', borderRadius: theme.rad(12), overflow: 'hidden' }} accessibilityLabel={tLauncher('personalizar_separadores.qualquer_matiz')}>
          {MATIZES.map((m) => (
            <Pressable key={m} onPress={() => cor(hsl(m, 0.75, 0.5))} accessibilityRole="button" accessibilityLabel={tLauncher('personalizar_separadores.matiz_graus', { m })}
              style={{ flex: 1, height: 36, backgroundColor: hsl(m, 0.75, 0.5), borderBottomWidth: Math.abs(h0 - m) < 10 ? 4 : 0, borderColor: theme.ink }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[0.32, 0.42, 0.52, 0.62, 0.72].map((l) => hsl(h0, 0.8, l)).map((c) => (
            <Pressable key={c} onPress={() => cor(c)} accessibilityRole="button" accessibilityLabel={tLauncher('personalizar_separadores.tom', { c })} style={{ flex: 1, height: 30, borderRadius: theme.rad(8), backgroundColor: c, borderWidth: r.destaque === c ? 3 : 0, borderColor: theme.ink }} />
          ))}
        </View>
        <Field label={tLauncher('personalizar_separadores.codigo_cor')} value={hex} onChangeText={(v) => { setHex(v); const n = normHex(v); if (n) cor(n); }} placeholder={tLauncher('personalizar_separadores.codigo_hexadecimal')} autoCapitalize="characters" autoCorrect={false} maxLength={7} />
      </Seccao>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 16, borderRadius: theme.rad(18), backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: av.nivel === 'fraco' ? theme.danger : theme.line }}
        accessibilityLabel={av.frase}>
        <View style={{ width: 52, height: 40, borderRadius: 10, backgroundColor: pal.bg, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: pal.line }}>
          <Text style={{ color: pal.ink, fontWeight: '700' }}>Aa</Text>
          <View style={{ position: 'absolute', right: 6, bottom: 6, width: 8, height: 8, borderRadius: 4, backgroundColor: pal.accent }} />
        </View>
        <T size={13} style={{ flex: 1, color: av.nivel === 'fraco' ? theme.danger : theme.ink }}>{av.frase}</T>
      </View>
    </>
  );
}

/* ================================================================ Letra */

export function SepLetra({ r, mudar, tema, modo, meus }: PropsSep) {
  const { theme } = useTheme();
  const base = resolveStyle(r.tema, meus);
  const pares = paresDisponiveis();
  const amostra = (par: ParLetra | null) => {
    const t = comLetra(base, { ...r.letra, par, pontos: r.letra.pontos });
    const tk = tokensDe(t, 0.5, { ...r.letra, par });
    return { tk, t };
  };
  const linha = (par: ParLetra | null, nome: string, nota: string) => {
    const { tk } = amostra(par);
    const on = r.letra.par === par;
    return (
      <Pressable key={par ?? 'tema'} onPress={() => { tap('select'); mudar((x) => ({ ...x, letra: { ...x.letra, par } })); }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${nome}. ${nota}`}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 12, borderRadius: theme.rad(16), borderWidth: on ? 2 : StyleSheet.hairlineWidth, borderColor: on ? theme.accent : theme.line, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
        <Text style={{ width: 64, fontFamily: tk.dot, fontWeight: tk.dot ? undefined : '700', fontSize: 30, color: theme.ink, letterSpacing: tk.dotSpacing }}>Aa</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: tk.fontBold, fontWeight: tk.fontBold ? undefined : '700', fontSize: 15, color: theme.ink }}>{nome}</Text>
          <Text style={{ fontFamily: tk.font, fontSize: 13, color: theme.muted }} numberOfLines={2}>{nota}</Text>
        </View>
        <Text style={{ fontFamily: tk.numeral, fontSize: 22, color: theme.ink }}>09:41</Text>
      </Pressable>
    );
  };
  return (
    <>
      <Seccao titulo="Par de letras" nota="Títulos, texto, etiquetas e números mudam juntos, em todo o FDAIE, no teclado e no centro.">
        {linha(null, tLauncher('personalizar_separadores.tema_3', { nome: base.nome }), tLauncher('personalizar_separadores.letras_tema_escolheu'))}
        {pares.map((p) => linha(p.id, p.nome, p.nota))}
        {!temLetraPropria() && <T size={12} muted>{tLauncher('personalizar_separadores.letra_propria_fdaie_aparece')}</T>}
      </Seccao>
      <Escolhas rotulo="Tamanho do texto" valor={r.letra.escala} opcoes={ESCALAS_LETRA} onMudar={(v) => mudar((x) => ({ ...x, letra: { ...x.letra, escala: v } }), 'letra-escala')} />
      <Escolhas rotulo="Peso dos títulos" valor={r.letra.peso} opcoes={PESOS_LETRA} onMudar={(v) => mudar((x) => ({ ...x, letra: { ...x.letra, peso: v } }))} />
      <Interruptor titulo="Matriz de pontos" nota="Títulos e números em pontos de luz, com qualquer par." valor={r.letra.pontos} onMudar={(v) => mudar((x) => ({ ...x, letra: { ...x.letra, pontos: v } }))} />
      <ThemePreview tema={tema} mode={modo} letra={r.letra}><AmostraTexto /></ThemePreview>
    </>
  );
}

function AmostraTexto() {
  const { theme } = useTheme();
  const k = theme.fontScale;
  return (
    <View style={{ padding: 16, borderRadius: theme.rad(18), backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, gap: 8 }} accessibilityLabel={tLauncher('personalizar_separadores.exemplo_texto_letra_escolhida')}>
      <Text style={{ fontFamily: theme.label, fontSize: 11 * k, letterSpacing: 1.3, color: theme.muted }}>{tLauncher('personalizar_separadores.quinta_feira_31_dezembro')}</Text>
      <Text style={{ fontFamily: theme.dot, fontWeight: theme.dot ? undefined : '700', fontSize: 28 * k, color: theme.ink, letterSpacing: theme.dotSpacing }}>{tLauncher('personalizar_separadores.reuniao_10_30')}</Text>
      <Text style={{ fontFamily: theme.font, fontSize: 15 * k, lineHeight: 22 * k, color: theme.soft }}>{tLauncher('personalizar_separadores.sala_2_equipa_fdaie')}</Text>
    </View>
  );
}

/* ================================================================ Fundo */

const DENS: [number, string][] = [[0.2, 'Leve'], [0.5, 'Média'], [0.85, 'Densa']];
const GRAO: [number, string][] = [[0, 'Sem grão'], [0.35, 'Fino'], [0.8, 'Marcado']];
const VEL: [number, string][] = [[0.6, 'Calma'], [1, 'Normal'], [1.6, 'Viva']];

export function SepFundo({ r, mudar, tema, modo }: PropsSep) {
  const pal = paletaDe(tema, modo);
  const android = Platform.OS === 'android';
  const f = r.fundo;
  const [aviso, setAviso] = useState<string | null>(null);
  const muda = (p: Partial<Rascunho['fundo']>, chave?: string) => mudar((x) => ({ ...x, fundo: { ...x.fundo, ...p } }), chave);
  const tipos: [Rascunho['fundo']['tipo'], string][] = [['tema', tLauncher('personalizar_separadores.cor_tema')], ['gerado', tLauncher('personalizar_separadores.gerado')], ['animado', tLauncher('personalizar_separadores.animado')], ['imagem', tLauncher('personalizar_separadores.fotografia')], ...(android && Ponto ? [['sistema', tLauncher('personalizar_separadores.android')] as [Rascunho['fundo']['tipo'], string]] : [])];
  const escolher = async () => {
    setAviso(null);
    const uri = await escolherImagem().catch(() => null);
    if (uri) muda({ tipo: 'imagem', imagem: { ...f.imagem, uri } });
    else if (!android) setAviso(tLauncher('personalizar_separadores.galeria_abre_app_instalada'));
  };
  return (
    <>
      <Escolhas rotulo="Tipo de fundo" valor={f.tipo} opcoes={tipos} onMudar={(v) => muda({ tipo: v })} />
      {f.tipo === 'gerado' && (
        <Seccao titulo="Fundos do FDAIE" nota={TIPOS_FUNDO.find((t) => t.id === f.gerado.tipo)?.nota}>
          <FilaAmostras>
            {TIPOS_FUNDO.map((t) => (
              <Amostra key={t.id} escolhida={f.gerado.tipo === t.id} largura={64} nome={t.nome} nota={t.nota} raio={14} onPress={() => muda({ gerado: { ...f.gerado, tipo: t.id as TipoFundo } })}>
                <FundoMini receita={receitaDoTema(pal, modo, t.id as TipoFundo, { densidade: f.gerado.densidade, grao: f.gerado.grao, semente: f.gerado.semente })} largura={64} />
              </Amostra>
            ))}
          </FilaAmostras>
          {TEM_DENSIDADE.includes(f.gerado.tipo) && <Escolhas rotulo="Densidade" valor={DENS.find(([v]) => Math.abs(v - f.gerado.densidade) < 0.1)?.[0] ?? 0.5} opcoes={DENS} onMudar={(v) => muda({ gerado: { ...f.gerado, densidade: v } })} />}
          {(f.gerado.tipo === 'gradiente' || f.gerado.tipo === 'cursor' || f.gerado.tipo === 'faixa') && <Escolhas rotulo="Grão" valor={GRAO.find(([v]) => Math.abs(v - f.gerado.grao) < 0.1)?.[0] ?? 0.35} opcoes={GRAO} onMudar={(v) => muda({ gerado: { ...f.gerado, grao: v } })} />}
          {f.gerado.tipo !== 'amoled' && f.gerado.tipo !== 'disco' && <Button kind="ghost" label={tLauncher('personalizar_separadores.outra_variacao')} onPress={() => { tap('light'); muda({ gerado: { ...f.gerado, semente: (f.gerado.semente * 7919 + 13) % 1000003 } }); }} />}
        </Seccao>
      )}
      {f.tipo === 'animado' && (
        <Seccao titulo="Fundos vivos" nota={`${CENAS.find((c) => c.id === f.animado.tipo)?.nota ?? ''} ${Platform.OS === 'android' ? tLauncher('personalizar_separadores.toque_pre_visualizacao_ver') : tLauncher('personalizar_separadores.web_pre_visualizacao_fica')}`}>
          <FilaAmostras>
            {CENAS.map((c) => (
              <Amostra key={c.id} escolhida={f.animado.tipo === c.id} largura={64} nome={c.nome} nota={c.nota} raio={14} onPress={() => muda({ animado: { ...f.animado, tipo: c.id as TipoCena } })}>
                <FundoMini receita={receitaDoTema(pal, modo, c.id === 'cursor' ? 'cursor' : c.id === 'fluxo' ? 'gradiente' : 'pontos', { densidade: c.id === 'particulas' ? 0.15 : f.animado.densidade })} largura={64} />
              </Amostra>
            ))}
          </FilaAmostras>
          {(f.animado.tipo === 'pontos' || f.animado.tipo === 'particulas') && <Escolhas rotulo="Densidade" valor={DENS.find(([v]) => Math.abs(v - f.animado.densidade) < 0.1)?.[0] ?? 0.5} opcoes={DENS} onMudar={(v) => muda({ animado: { ...f.animado, densidade: v } })} />}
          {f.animado.tipo !== 'pontos' && <Escolhas rotulo="Velocidade" valor={VEL.find(([v]) => Math.abs(v - f.animado.velocidade) < 0.1)?.[0] ?? 1} opcoes={VEL} onMudar={(v) => muda({ animado: { ...f.animado, velocidade: v } })} />}
          <Escolhas rotulo="Fotogramas por segundo" valor={f.animado.fps} opcoes={[[15, tLauncher('personalizar_separadores.15_poupado')], [30, '30'], [60, tLauncher('personalizar_separadores.60_mais_suave')]]} onMudar={(v) => muda({ animado: { ...f.animado, fps: v } })} />
          <Interruptor titulo="Reage ao toque" valor={f.animado.toque} onMudar={(v) => muda({ animado: { ...f.animado, toque: v } })} />
        </Seccao>
      )}
      {f.tipo === 'imagem' && (
        <Seccao titulo="Fotografia" nota="A imagem fica no telefone. O FDAIE adapta os widgets às cores dela.">
          <Button kind="accent" label={f.imagem.uri ? tLauncher('personalizar_separadores.escolher_outra_galeria') : tLauncher('personalizar_separadores.escolher_galeria')} onPress={() => { escolher().catch(() => {}); }} />
          {!!aviso && <T size={12} muted>{aviso}</T>}
          <T size={13} weight="600" muted>{tLauncher('personalizar_separadores.imagens_temas')}</T>
          <FilaAmostras gap={10}>
            {READY_THEMES.map((t) => (
              <Amostra key={t.id} escolhida={f.imagem.uri === `asset:${t.id}`} largura={56} nome={t.name} raio={12} onPress={() => muda({ tipo: 'imagem', imagem: { ...f.imagem, uri: `asset:${t.id}` } })}>
                <Image source={t.wallpaper} style={{ width: 56, height: 116, borderRadius: 12 }} resizeMode="cover" />
              </Amostra>
            ))}
          </FilaAmostras>
          <Escolhas rotulo="Escurecer" valor={f.imagem.escurecer} opcoes={[[0, tLauncher('personalizar_separadores.sem')], [0.2, '20%'], [0.4, '40%'], [0.6, '60%']]} onMudar={(v) => muda({ imagem: { ...f.imagem, escurecer: v } })} />
          <Interruptor titulo="Desfocar" valor={f.imagem.desfocar} onMudar={(v) => muda({ imagem: { ...f.imagem, desfocar: v } })} />
        </Seccao>
      )}
      {f.tipo === 'sistema' && <T size={13} muted>{tLauncher('personalizar_separadores.fdaie_mostra_fundo_android')}</T>}
      {f.tipo !== 'tema' && (
        <>
          <Escolhas rotulo="Onde" valor={f.alvo} opcoes={[['both', tLauncher('personalizar_separadores.inicio_bloqueio')], ['home', tLauncher('personalizar_separadores.so_inicio')], ['lock', tLauncher('personalizar_separadores.so_bloqueio')]]} onMudar={(v) => muda({ alvo: v })} />
          <Escolhas rotulo="Tema e fundo" valor={f.ligacao} opcoes={[['fundo-segue-tema', tLauncher('personalizar_separadores.fundo_segue_tema')], ['tema-segue-fundo', tLauncher('personalizar_separadores.tema_segue_fundo')], ['independentes', tLauncher('personalizar_separadores.cada_si')]]} onMudar={(v) => muda({ ligacao: v })} />
          {android && Ponto && f.tipo !== 'sistema' && <Interruptor titulo="Só no FDAIE" nota="Desenhado pelo ecrã inicial, sem mudar o fundo do Android." valor={f.local} onMudar={(v) => muda({ local: v })} />}
        </>
      )}
    </>
  );
}

/* ================================================================ Ícones */

export function SepIcones({ r, mudar }: PropsSep) {
  const [packs, setPacks] = useState<IconPack[] | null>(null);
  useEffect(() => { if (Ponto) listIconPacks().then(setPacks).catch(() => setPacks([])); }, []);
  const ic = r.icones, ini = r.inicio;
  const ini2 = (p: Partial<Rascunho['inicio']>) => mudar((x) => ({ ...x, inicio: { ...x.inicio, ...p } }));
  return (
    <>
      <Seccao titulo="Forma">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {ICON_SHAPES.map((s) => (
            <Amostra key={s.id} escolhida={ic.forma === s.id} largura={76} nome={s.label} nota={s.desc} raio={16} onPress={() => mudar((x) => ({ ...x, icones: { ...x.icones, forma: s.id } }))}>
              <View style={{ padding: 8 }}><IconePrevia id="assistant" tamanho={52} forma={s.id} /></View>
            </Amostra>
          ))}
        </View>
      </Seccao>
      <Escolhas rotulo="Tamanho" valor={ini.iconSize} opcoes={[['mini', tLauncher('personalizar_separadores.mini')], ['pequeno', tLauncher('personalizar_separadores.pequeno')], ['medio', tLauncher('personalizar_separadores.medio')], ['grande', tLauncher('personalizar_separadores.grande')], ['enorme', tLauncher('personalizar_separadores.enorme')]]} onMudar={(v) => ini2({ iconSize: v })} />
      <Interruptor titulo="Nomes das apps" valor={ini.labels} onMudar={(v) => ini2({ labels: v })} />
      {ini.labels && <Escolhas rotulo="Tamanho dos nomes" valor={ini.labelSize} opcoes={[['pequeno', tLauncher('personalizar_separadores.pequeno')], ['medio', tLauncher('personalizar_separadores.medio')], ['grande', tLauncher('personalizar_separadores.grande')]]} onMudar={(v) => ini2({ labelSize: v })} />}
      {launcherAvailable() && (
        <Seccao titulo="Apps instaladas">
          <Escolhas valor={ic.estilo} opcoes={ICON_STYLES.map((s) => [s.id, s.label] as [typeof s.id, string])} onMudar={(v) => mudar((x) => ({ ...x, icones: { ...x.icones, estilo: v } }))} />
          <T size={12} muted>{ICON_STYLES.find((s) => s.id === ic.estilo)?.desc}</T>
        </Seccao>
      )}
      {!!Ponto && (
        <Seccao titulo="Pacote de ícones" nota="As apps que o pacote não tem seguem o estilo escolhido.">
          <Escolhas valor={ic.pacote} opcoes={[[null, tLauncher('personalizar_separadores.nenhum')], ...(packs ?? []).map((p) => [p.package, p.label] as [string, string])]}
            onMudar={(v) => mudar((x) => ({ ...x, icones: { ...x.icones, pacote: v, pacoteNome: (packs ?? []).find((p) => p.package === v)?.label ?? null } }))} />
          {packs !== null && !packs.length && <T size={12} muted>{tLauncher('personalizar_separadores.nenhum_pacote_instalado_pacotes')}</T>}
          <Row title={tLauncher('personalizar_separadores.gerar_icones_novo')} subtitle={tLauncher('personalizar_separadores.apaga_icones_tematicos_guardados')} onPress={() => { tap('light'); resetThemedIcons(); }} />
        </Seccao>
      )}
    </>
  );
}

/* ================================================================ Widgets */

export function SepWidgets({ r, mudar, pagina, setPagina, escolhido, setEscolhido }: PropsSep & { pagina: number; setPagina: (n: number) => void; escolhido: string | null; setEscolhido: (id: string | null) => void }) {
  const { theme } = useTheme();
  const [q, setQ] = useState('');
  const [fam, setFam] = useState<Family | null>(null);
  const cols = r.inicio.homeCols || 4;
  const page = r.paginas[pagina] ?? [];
  const sel = page.find((w) => w.id === escolhido) ?? null;
  const defs = useMemo(() => searchWidgets(q, fam).filter((d) => !d.hidden), [q, fam]);
  const visiveis = useProgressive(defs.length, 10, 10);
  const usaGrelha = !['lista', 'minimal', 'grelha', 'inteligente', 'paginas'].includes(r.inicio.style);
  const setPage = (f: (p: WidgetRascunho[]) => WidgetRascunho[]) => mudar((x) => ({ ...x, paginas: x.paginas.map((p, i) => (i === pagina ? f(p) : p)) }));
  const juntar = (type: string) => {
    const [w, h] = defaultSpan(type, cols);
    const id = `w-${carimbo()}`;
    tap('success');
    setPage((p) => [...p, { id, type, size: w >= 2 && h >= 2 ? 'l' : w >= 2 ? 'm' : 's', w, h }]);
    setEscolhido(id);
  };
  return (
    <>
      {!usaGrelha && <T size={13} muted>{tLauncher('personalizar_separadores.esta_disposicao_nao_mostra')}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {r.paginas.map((_, i) => <Chip key={i} label={tLauncher('personalizar_separadores.pagina', { v: i + 1 })} active={pagina === i} onPress={() => { tap('select'); setPagina(i); setEscolhido(null); }} />)}
        {r.paginas.length < 8 && <Chip label={tLauncher('personalizar_separadores.nova_pagina')} onPress={() => { tap('select'); mudar((x) => ({ ...x, paginas: [...x.paginas, []] })); setPagina(r.paginas.length); }} />}
        {r.paginas.length > 1 && <Chip label={tLauncher('personalizar_separadores.apagar_esta_pagina')} onPress={() => { tap('warn'); mudar((x) => ({ ...x, paginas: x.paginas.filter((_, i) => i !== pagina) })); setPagina(Math.max(0, pagina - 1)); }} />}
      </View>
      <T size={12} muted>{tLauncher('personalizar_separadores.arraste_widgets_pre_visualizacao')}</T>
      {sel ? (
        <View style={{ padding: 16, borderRadius: theme.rad(18), backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.accent, gap: 12 }}>
          <T size={15} weight="700">{getWidgetDef(sel.type)?.label ?? sel.type}</T>
          <Escolhas rotulo="Tamanho" valor={`${sel.w ?? 2}x${sel.h ?? 2}`} opcoes={presetsFor(sel.type, cols).map(([w, h]) => [`${w}x${h}`, `${w} x ${h}`] as [string, string])}
            onMudar={(v) => { const [w, h] = v.split('x').map(Number); setPage((p) => p.map((x) => (x.id === sel.id ? { ...x, w, h, size: w >= 2 && h >= 2 ? 'l' : w >= 2 ? 'm' : 's' } : x))); }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="ghost" style={{ flex: 1 }} label={tLauncher('personalizar_separadores.tirar')} onPress={() => { tap('warn'); setPage((p) => p.filter((x) => x.id !== sel.id)); setEscolhido(null); }} />
            <Button kind="ghost" style={{ flex: 1 }} label={tLauncher('personalizar_separadores.feito')} onPress={() => setEscolhido(null)} />
          </View>
        </View>
      ) : null}
      <Seccao titulo="Juntar um widget">
        <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder={tLauncher('personalizar_separadores.procurar_widgets')} />
        <Chips>
          <Chip label={tLauncher('personalizar_separadores.todos')} active={!fam} onPress={() => setFam(null)} />
          {FAMILIES.map((f) => <Chip key={f.id} label={f.label} active={fam === f.id} onPress={() => setFam(f.id)} />)}
        </Chips>
        {defs.slice(0, visiveis).map((d) => <Row key={d.type} title={d.label} subtitle={d.description} onPress={() => juntar(d.type)} right={<T size={20} weight="600" style={{ color: theme.accent }}>+</T>} />)}
      </Seccao>
    </>
  );
}

/* ================================================================ Disposição e bloqueio */

export function SepDisposicao({ r, mudar, lado }: PropsSep) {
  const { width } = useWindowDimensions();
  const ini = r.inicio;
  const thumb = Math.min(92, (Math.min(width, 680) - 72) / 3.4);
  const p = (x: Partial<Rascunho['inicio']>, chave?: string) => mudar((y) => ({ ...y, inicio: { ...y.inicio, ...x } }), chave);
  if (lado === 'bloqueio') {
    return (
      <Seccao titulo="Bloqueio" nota="O FDAIE desenha o fundo do bloqueio com a agenda, o tempo e a frase do dia. O relógio e o desbloqueio são os do Android.">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {LOCK_STYLES.map((s) => <Chip key={s.id} label={s.name} active={r.bloqueio.estilo === s.id} onPress={() => { tap('select'); mudar((x) => ({ ...x, bloqueio: { estilo: s.id } })); }} />)}
        </View>
        <T size={12} muted>{LOCK_STYLES.find((s) => s.id === r.bloqueio.estilo)?.note}</T>
        {!Ponto && <T size={12} muted>{tLauncher('personalizar_separadores.web_ve_pre_visualizacao')}</T>}
      </Seccao>
    );
  }
  return (
    <>
      {GRUPOS.map((g) => {
        const ls = LAYOUTS.filter((l) => GRUPO_DA_DISPOSICAO[l.id] === g.id);
        if (!ls.length) return null;
        return (
          <Seccao key={g.id} titulo={g.nome}>
            <FilaAmostras>
              {ls.map((l) => (
                <Amostra key={l.id} escolhida={ini.style === l.id} largura={thumb} nome={l.label} nota={`${l.desc} ${l.umaMao}`} raio={14} onPress={() => p({ style: l.id })}>
                  <Schematic style={l.id} width={thumb} />
                </Amostra>
              ))}
            </FilaAmostras>
          </Seccao>
        );
      })}
      <T size={12} muted>{LAYOUTS.find((l) => l.id === ini.style)?.desc}</T>
      <Escolhas rotulo="Grelha dos widgets" valor={gridOf(ini.homeCols, ini.homeRows)} opcoes={GRIDS.map((g) => [g.id, g.label] as [string, string])}
        onMudar={(v) => { const g = GRIDS.find((x) => x.id === v)!; p({ homeCols: g.cols, homeRows: g.rows }); }} />
      <Escolhas rotulo="Densidade das apps" valor={ini.columns} opcoes={DENSITIES.map((d) => [d.id, d.label] as [0 | 4 | 5 | 6, string])} onMudar={(v) => p({ columns: v })} />
      <Escolhas rotulo="Relógio" valor={ini.clockPos} opcoes={CLOCK_POSITIONS.map((c) => [c.id, c.label] as [typeof c.id, string])} onMudar={(v) => p({ clockPos: v })} />
      <Escolhas rotulo="Barra FDAIE" valor={ini.barPos} opcoes={BAR_POSITIONS.map((c) => [c.id, c.label] as [typeof c.id, string])} onMudar={(v) => p({ barPos: v })} />
      <Escolhas rotulo="Barra de apps" valor={ini.dockPos} opcoes={DOCK_POSITIONS.map((c) => [c.id, c.label] as [typeof c.id, string])} onMudar={(v) => p({ dockPos: v })} />
      {ini.dockPos !== 'escondida' && <Escolhas rotulo="Apps na barra" valor={ini.dockCount} opcoes={[[3, '3'], [4, '4'], [5, '5'], [6, '6']]} onMudar={(v) => p({ dockCount: v })} />}
      {ini.dockPos !== 'escondida' && <Escolhas rotulo="Fundo da barra" valor={ini.dockBg} opcoes={[['nenhum', tLauncher('personalizar_separadores.sem_fundo')], ['vidro', tLauncher('personalizar_separadores.vidro')], ['cartao', tLauncher('personalizar_separadores.cartao')]]} onMudar={(v) => p({ dockBg: v })} />}
      <Escolhas rotulo="Margem das páginas" valor={ini.margin} opcoes={[[12, tLauncher('personalizar_separadores.estreita')], [20, tLauncher('personalizar_separadores.normal')], [28, tLauncher('personalizar_separadores.larga')]]} onMudar={(v) => p({ margin: v })} />
      <Escolhas rotulo="Cantos dos widgets" valor={ini.widgetRadius} opcoes={[[0, tLauncher('personalizar_separadores.tema_2')], [8, tLauncher('personalizar_separadores.rectos')], [20, tLauncher('personalizar_separadores.suaves')], [32, tLauncher('personalizar_separadores.redondos')]]} onMudar={(v) => p({ widgetRadius: v })} />
      <Escolhas rotulo="Transparência dos widgets" valor={ini.widgetTransparency} opcoes={[[null, tLauncher('personalizar_separadores.automatica')], [0, tLauncher('personalizar_separadores.opacos')], [30, '30%'], [60, '60%']]} onMudar={(v) => p({ widgetTransparency: v })} />
      <Interruptor titulo="Desfocar atrás dos widgets" nota="A partir do Android 12." valor={ini.widgetBlur} onMudar={(v) => p({ widgetBlur: v })} />
      <OrganizarGaveta />
    </>
  );
}

/* ================================================================ Teclado */

function TecladoMini({ c }: { c: { bg: string; key: string; keyText: string; special: string; accent: string; accentText: string; border?: string; shape: string } }) {
  const raio = c.shape === 'pilula' ? 14 : c.shape === 'quadrado' ? 3 : 8;
  const tecla = (l: string, flex = 1, especial = false, destaque = false) => (
    <View key={l + flex} style={{ flex, height: 34, borderRadius: raio, alignItems: 'center', justifyContent: 'center', backgroundColor: destaque ? c.accent : especial ? c.special : c.key, borderWidth: c.border ? 1 : 0, borderColor: c.border || 'transparent' }}>
      <Text style={{ color: destaque ? c.accentText : c.keyText, fontSize: 13 }}>{l}</Text>
    </View>
  );
  return (
    <View style={{ padding: 8, gap: 8, borderRadius: 18, backgroundColor: c.bg }} accessibilityLabel={tLauncher('personalizar_separadores.pre_visualizacao_teclado')}>
      <View style={{ flexDirection: 'row', gap: 4 }}>{'qwertyuiop'.split('').map((l) => tecla(l))}</View>
      <View style={{ flexDirection: 'row', gap: 4, paddingHorizontal: 12 }}>{'asdfghjkl'.split('').map((l) => tecla(l))}</View>
      <View style={{ flexDirection: 'row', gap: 4 }}>{tecla('123', 1.6, true)}{tecla(tLauncher('personalizar_separadores.espaco'), 5)}{tecla('Ir', 1.6, false, true)}</View>
    </View>
  );
}

export function SepTeclado({ r, mudar, tema, modo }: PropsSep) {
  const { go } = useNav();
  const sel = r.teclado.tema;
  const doTema = coresTeclado(tema, modo);
  const kt = KEYBOARD_THEMES.find((t) => t.id === sel);
  const cores = kt ? { ...kt, accent: kt.accent ?? paletaDe(tema, modo).accent, accentText: kt.accentText ?? paletaDe(tema, modo).accentInk } : doTema;
  return (
    <>
      <TecladoMini c={cores} />
      <Escolhas rotulo="Cores do teclado" valor={sel} opcoes={[[THEME_NOTHING, tLauncher('personalizar_separadores.seguem_fdaie')], [THEME_SYSTEM, tLauncher('personalizar_separadores.android')], ...KEYBOARD_THEMES.map((t) => [t.id, t.name] as [string, string])]}
        onMudar={(v) => mudar((x) => ({ ...x, teclado: { tema: v } }))} />
      <T size={12} muted>{sel === THEME_NOTHING ? tLauncher('personalizar_separadores.teclado_muda_estilo_cor') : sel === THEME_SYSTEM ? tLauncher('personalizar_separadores.usa_cores_android_12') : kt?.note}</T>
      <Row title={tLauncher('personalizar_separadores.mais_definicoes_teclado')} subtitle={tLauncher('personalizar_separadores.altura_vibracao_sugestoes_correccao')} onPress={() => go('ponto', 'teclado')} />
    </>
  );
}

/* ================================================================ Centro */

export function SepCentro({ tema, modo }: PropsSep) {
  const { go } = useNav();
  return (
    <>
      <CentroPreview p={temaParaCentro(tema, modo)} />
      <T size={13} muted>{tLauncher('personalizar_separadores.centro_notificacoes_controlo_segue')}</T>
      <Row title={tLauncher('personalizar_separadores.definicoes_centro')} subtitle={tLauncher('personalizar_separadores.ligar_zona_topo_conteudo')} onPress={() => go('ponto', 'centro')} />
    </>
  );
}
