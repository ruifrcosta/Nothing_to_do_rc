import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { ThemePreview, useTheme } from '@nothing/core/theme';
import { ACCENTS } from '@nothing/core/theme';
import { contrast, hexToHsl, hsl, normHex } from '@nothing/core/temas/cor';
import { FAMILIAS, OPCOES, type Estilo, type Familia, type Modo, type ModoPreferido, type Paleta, type Tema } from '@nothing/core/temas/modelo';
import { pesquisarTemas, TEMAS } from '@nothing/core/temas/catalogo';
import { coresTeclado } from '@nothing/core/temas/teclado';
import { exportarCodigo, gerarEspec, importarCodigo, resolverEspec, todosTemas, type EspecPersonalizado } from '@nothing/core/temas/personalizado';
import { FONTES } from '@nothing/core/temas/tokens';
import { setMotionQuality } from '@nothing/ui/motion';
import { AppMark, Button, Card, Chip, Chips, Dot, EmptyState, Field, Row, SearchField, SectionTitle, Sheet, T, surfaceStyle, tap } from '@nothing/ui/kit';
import { Etiqueta, Marca, Numeral } from '@nothing/ui/assinatura';
import { useProgressive } from '@nothing/ui/progressive';

/*
 * Galeria e editor de temas, partilhados pelo launcher (app Temas e Definições, Aparência) e pelas apps autónomas
 * (Definições, Aspecto). As pré-visualizações usam os próprios componentes do NOTHING com o tema em causa.
 */

type Categoria = 'todos' | 'favoritos' | 'meus' | Familia;

/** O que "Aplicar tudo" muda além das cores e das letras (ecrã inicial e bloqueio; só no launcher). */
export type AplicarTudo = (t: Tema) => Promise<string[] | void>;

const modoDe = (t: Tema, actual: Modo): Modo => (t.modo === 'claro' ? 'light' : t.modo === 'escuro' ? 'dark' : actual);

/* ------------------------------------------------------------------ miniatura */

/** Miniatura de um tema: ecrã inicial com relógio, um widget, a barra das apps e uma faixa do teclado. */
export const TemaMiniatura = React.memo(function TemaMiniatura({ tema, modo, largura }: { tema: Tema; modo: Modo; largura: number }) {
  const p: Paleta = modo === 'dark' ? tema.escuro : tema.claro;
  const kb = coresTeclado(tema, modo);
  const u = largura / 10;
  const k = { recto: 0.25, suave: 0.6, redondo: 1, amplo: 1.2 }[tema.raio];
  const linha = tema.traco === 'forte' ? 2 : tema.traco === 'fino' ? StyleSheet.hairlineWidth : 1;
  const widget = tema.superficie === 'contorno' ? { backgroundColor: 'transparent', borderWidth: Math.max(1, linha), borderColor: p.line }
    : tema.superficie === 'plano' ? { backgroundColor: p.card }
    : { backgroundColor: p.card, borderWidth: linha, borderColor: p.line };
  const pontos = tema.titulos === 'pontos';
  return (
    <View style={{ width: largura, aspectRatio: 9 / 16, borderRadius: Math.round(u * 1.6 * Math.min(k, 1)), overflow: 'hidden', backgroundColor: p.bg, borderWidth: StyleSheet.hairlineWidth, borderColor: p.line }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ padding: u * 0.6, gap: u * 0.4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: u * 0.2 }}>
          {pontos
            ? [0, 1, 2].map((i) => <View key={i} style={{ width: u * 0.9, height: u * 0.9, flexDirection: 'row', flexWrap: 'wrap', gap: u * 0.1 }}>{[0, 1, 2, 3].map((j) => <View key={j} style={{ width: u * 0.38, height: u * 0.38, borderRadius: u, backgroundColor: i === 2 && j === 3 ? p.accent : p.ink }} />)}</View>)
            : <View style={{ width: u * 4, height: u * 1.2, borderRadius: u * 0.2, backgroundColor: p.ink }} />}
        </View>
        <View style={[widget, { borderRadius: u * 1.1 * k, padding: u * 0.5, gap: u * 0.25 }]}>
          <View style={{ width: '60%', height: u * 0.28, borderRadius: u * 0.1, backgroundColor: p.ink }} />
          <View style={{ width: '40%', height: u * 0.22, borderRadius: u * 0.1, backgroundColor: p.muted }} />
          <View style={{ flexDirection: 'row', gap: u * 0.2, marginTop: u * 0.1 }}>
            <View style={{ flex: 1, height: u * 0.7, borderRadius: tema.raio === 'recto' ? u * 0.15 : u, backgroundColor: p.accent }} />
            <View style={{ flex: 1, height: u * 0.7, borderRadius: tema.raio === 'recto' ? u * 0.15 : u, borderWidth: 1, borderColor: p.line }} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: u * 0.2 }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: u * 1.3, height: u * 1.3, borderRadius: tema.icones === 'cheio' ? u : u * 0.4 * k, backgroundColor: tema.icones === 'cheio' ? p.invert : 'transparent', borderWidth: tema.icones === 'cheio' ? 0 : Math.max(1, linha), borderColor: i === 0 ? p.accent : p.ink, alignItems: 'center', justifyContent: 'center' }}>
              {tema.icones === 'pontos' && <View style={{ width: u * 0.35, height: u * 0.35, borderRadius: u, backgroundColor: i === 0 ? p.accent : p.ink }} />}
              {tema.icones === 'cheio' && <View style={{ width: u * 0.5, height: u * 0.5, borderRadius: u, borderWidth: 1, borderColor: p.onInvert }} />}
            </View>
          ))}
        </View>
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: kb.bg, padding: u * 0.3, gap: u * 0.2 }}>
        <View style={{ flexDirection: 'row', gap: u * 0.12, justifyContent: 'center' }}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <View key={i} style={{ width: u * 1.05, height: u * 1, borderRadius: kb.shape === 'pilula' ? u : kb.shape === 'quadrado' ? 1 : u * 0.2, backgroundColor: i === 6 ? kb.accent : i === 0 ? kb.special : kb.key, borderWidth: kb.border ? 1 : 0, borderColor: kb.border || 'transparent' }} />
          ))}
        </View>
      </View>
    </View>
  );
});

/* ------------------------------------------------------------------ pré-visualização grande */

/** Pré-visualização com os componentes reais do NOTHING: título, cartão, linha, etiquetas, botões e ícones. */
export function TemaAoVivo({ tema, modo }: { tema: Tema; modo: Modo }) {
  return (
    <ThemePreview tema={tema} mode={modo}>
      <AoVivo />
    </ThemePreview>
  );
}

function AoVivo() {
  const { theme, tema } = useTheme();
  const kb = coresTeclado(tema, theme.mode);
  return (
    <View style={{ backgroundColor: theme.bg, borderRadius: theme.r.l, padding: theme.sp(16), gap: theme.sp(12), borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <AppMark id="notas" size={28} />
        <Dot size={26} style={{ flex: 1 }} numberOfLines={1}>{tema.nome}</Dot>
      </View>
      <T size={14} muted>{tema.nota}</T>
      <Card>
        <T weight="700">Hoje às 09:30</T>
        <T size={14} muted>Reunião de equipa, sala 2</T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: theme.sp(10) }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.success }} />
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.warning }} />
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.danger }} />
        </View>
      </Card>
      <Chips>
        <Chip label="Activo" active />
        <Chip label="Outro" />
      </Chips>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="accent" label="Destaque" style={{ flex: 1 }} />
        <Button kind="ghost" label="Simples" style={{ flex: 1 }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
        {['notas', 'musica', 'agenda', 'mapas'].map((id) => <AppMark key={id} id={id} size={30} />)}
      </View>
      <View style={{ backgroundColor: kb.bg, borderRadius: theme.rad(14), padding: 6, gap: 6 }}>
        {['qwertyuiop', 'asdfghjkl'].map((row) => (
          <View key={row} style={{ flexDirection: 'row', gap: 4, justifyContent: 'center' }}>
            {row.split('').map((c) => (
              <View key={c} style={{ flex: 1, maxWidth: 30, height: 34, borderRadius: kb.shape === 'pilula' ? 17 : kb.shape === 'quadrado' ? 3 : 8, backgroundColor: kb.key, alignItems: 'center', justifyContent: 'center', borderWidth: kb.border ? 1 : 0, borderColor: kb.border || 'transparent' }}>
                <T size={13} style={{ color: kb.keyText }}>{c}</T>
              </View>
            ))}
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <View style={{ flex: 1, height: 34, borderRadius: kb.shape === 'pilula' ? 17 : 8, backgroundColor: kb.special }} />
          <View style={{ flex: 4, height: 34, borderRadius: kb.shape === 'pilula' ? 17 : 8, backgroundColor: kb.key }} />
          <View style={{ flex: 1, height: 34, borderRadius: kb.shape === 'pilula' ? 17 : 8, backgroundColor: kb.accent, alignItems: 'center', justifyContent: 'center' }}>
            <T size={13} weight="700" style={{ color: kb.accentText }}>Ir</T>
          </View>
        </View>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ pré-visualização compacta (fixa no editor) */

/** Ecrã inicial em pequeno, com o relógio, a assinatura, as etiquetas, um cartão e os ícones: muda a cada toque. */
export function TemaRelance({ tema, modo }: { tema: Tema; modo: Modo }) {
  return (
    <ThemePreview tema={tema} mode={modo}>
      <Relance />
    </ThemePreview>
  );
}

function Relance() {
  const { theme } = useTheme();
  return (
    <View style={{ backgroundColor: theme.bg, borderRadius: theme.r.l, padding: theme.sp(14), gap: theme.sp(10), borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Marca size={12} /><Etiqueta size={11} color={theme.ink} style={{ letterSpacing: 3 }}>FDAIE</Etiqueta></View>
        <Etiqueta size={11} upper={false}>Terça-feira, 29</Etiqueta>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <Numeral hh="09" mm="41" size={52} />
        <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 6 }}>{['notas', 'musica', 'agenda'].map((id) => <AppMark key={id} id={id} size={26} />)}</View>
      </View>
      <View style={[surfaceStyle(theme), { borderRadius: theme.r.l * 0.6, padding: theme.sp(12), flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <T size={14} weight="700" numberOfLines={1}>Reunião às 10:30</T>
          <T size={12} muted numberOfLines={1}>Sala 2, daqui a 49 minutos</T>
        </View>
        <View style={{ paddingHorizontal: 12, height: 30, borderRadius: theme.r.pill, backgroundColor: theme.accent, justifyContent: 'center' }}><T size={12} weight="700" style={{ color: theme.accentInk }}>Abrir</T></View>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ galeria */

/**
 * Galeria de temas: categorias, pesquisa, favoritos, os temas da pessoa, miniaturas ao vivo e uma folha com a
 * pré-visualização grande, aplicar, aplicar tudo, editar e partilhar.
 */
export function TemaGaleria({ onApplyFull, onMsg }: { onApplyFull?: AplicarTudo; onMsg?: (m: string) => void }) {
  const { theme, styleId, setStyle, custom, favourites, toggleFavourite, removeCustom } = useTheme();
  const { width } = useWindowDimensions();
  const [cat, setCat] = useState<Categoria>('todos');
  const [q, setQ] = useState('');
  const [aberto, setAberto] = useState<Tema | null>(null);
  const [editar, setEditar] = useState<{ espec: EspecPersonalizado; nome: string; id?: string } | null>(null);
  const [aplicando, setAplicando] = useState(false);
  const lista = useMemo(() => todosTemas(custom), [custom]);
  const filtrados = useMemo(() => {
    const base = cat === 'favoritos' ? lista.filter((t) => favourites.includes(t.id))
      : cat === 'meus' ? lista.filter((t) => custom.some((c) => c.id === t.id))
      : cat === 'todos' ? lista : lista.filter((t) => t.familia === cat && TEMAS.includes(t));
    return pesquisarTemas(q, base);
  }, [lista, cat, q, favourites, custom]);
  const cols = width > 700 ? 4 : 3;
  const cardW = Math.floor((Math.min(width, 900) - 40 - (cols - 1) * 12) / cols);
  // 46 miniaturas de uma vez bloqueavam o JavaScript ao abrir os Temas: três filas no primeiro fotograma e o
  // resto aos blocos, depois da animação de abertura.
  const visiveis = useProgressive(filtrados.length, cols * 3, cols * 2);
  const msg = (m: string) => onMsg?.(m);

  const aplicar = async (t: Tema, tudo: boolean) => {
    setAplicando(true);
    try {
      setStyle(t.id);
      const falhou: string[] = [];
      if (tudo) {
        setMotionQuality(t.movimento === 'nenhum' ? 'desligada' : t.movimento === 'reduzido' ? 'reduzida' : 'auto');
        const r = await onApplyFull?.(t);
        if (Array.isArray(r)) falhou.push(...r);
      }
      tap('success');
      setAberto(null);
      msg(falhou.length ? `Tema ${t.nome} aplicado, excepto: ${falhou.join(', ')}.` : `Tema ${t.nome} aplicado em todo o NOTHING e no teclado.`);
    } finally {
      setAplicando(false);
    }
  };

  const categorias: [Categoria, string][] = [['todos', `Todos ${lista.length}`], ['favoritos', `Favoritos ${favourites.length}`], ['meus', `Os meus ${custom.length}`], ...FAMILIAS.map((f) => [f.id, f.nome] as [Categoria, string])];
  const meu = (id: string) => custom.find((c) => c.id === id);

  return (
    <>
      <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder="Procurar temas" />
      <Chips>{categorias.map(([k, label]) => <Chip key={k} label={label} active={cat === k} onPress={() => setCat(k)} />)}</Chips>
      {filtrados.length === 0 ? (
        <EmptyState title={cat === 'favoritos' ? 'Ainda sem favoritos' : cat === 'meus' ? 'Ainda não criou temas' : 'Nenhum tema encontrado'}
          hint={cat === 'favoritos' ? 'Abra um tema e toque em Juntar aos favoritos.' : cat === 'meus' ? 'Use o editor para criar o seu.' : 'Experimente outra palavra ou outra categoria.'} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {filtrados.slice(0, visiveis).map((t) => {
            const on = t.id === styleId;
            return (
              <Pressable key={t.id} onPress={() => { tap('select'); setAberto(t); }} accessibilityRole="button" accessibilityLabel={`Tema ${t.nome}${on ? ', activo' : ''}${favourites.includes(t.id) ? ', favorito' : ''}`}
                style={({ pressed }) => ({ width: cardW, gap: 6, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
                {/* O anel do tema activo fica por fora da miniatura: antes encolhia-a e o nome desalinhava da fila. */}
                <View>
                  <TemaMiniatura tema={t} modo={modoDe(t, theme.mode)} largura={cardW} />
                  {on && <View pointerEvents="none" style={{ position: 'absolute', top: -4, left: -4, right: -4, bottom: -4, borderRadius: theme.rad(22), borderWidth: 2, borderColor: theme.accent }} />}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  {favourites.includes(t.id) && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />}
                  <T size={13} weight="600" numberOfLines={1} style={{ flex: 1 }}>{t.nome}</T>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      <Button kind="ghost" label="Criar um tema" onPress={() => setEditar({ espec: { base: styleId.startsWith('meu-') ? meu(styleId)?.espec.base ?? 'nothing' : styleId }, nome: '' })} />

      <Sheet visible={!!aberto} onClose={() => setAberto(null)} style={{ flexShrink: 1 }}>
        {aberto && (
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 10, paddingBottom: 8 }}>
            <TemaAoVivo tema={aberto} modo={modoDe(aberto, theme.mode)} />
            <T size={13} muted>{descreverEstilo(aberto)}</T>
            <Button kind="accent" label={aplicando ? 'A aplicar' : aberto.id === styleId ? 'Tema activo, aplicar de novo' : 'Aplicar'} disabled={aplicando} onPress={() => { aplicar(aberto, false).catch(() => msg('Não consegui aplicar o tema.')); }} />
            {onApplyFull && <Button label="Aplicar tudo, com ecrã inicial e bloqueio" disabled={aplicando} onPress={() => { aplicar(aberto, true).catch(() => msg('Não consegui aplicar o tema.')); }} />}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="ghost" style={{ flex: 1 }} label={favourites.includes(aberto.id) ? 'Tirar dos favoritos' : 'Juntar aos favoritos'} onPress={() => toggleFavourite(aberto.id)} />
              <Button kind="ghost" style={{ flex: 1 }} label="Editar a partir deste" onPress={() => {
                const m = meu(aberto.id);
                setEditar(m ? { espec: m.espec, nome: m.nome, id: m.id } : { espec: { base: aberto.id }, nome: '' });
                setAberto(null);
              }} />
            </View>
            <Button kind="ghost" label="Partilhar o código do tema" onPress={() => {
              const m = meu(aberto.id);
              const code = exportarCodigo(m?.espec ?? { base: aberto.id, modo: aberto.modo }, aberto);
              Share.share({ message: code }).catch(() => {});
            }} />
            {meu(aberto.id) && <Button kind="ghost" label="Apagar este tema" onPress={() => { removeCustom(aberto.id); setAberto(null); msg('Tema apagado.'); }} />}
          </ScrollView>
        )}
      </Sheet>

      <Sheet visible={!!editar} onClose={() => setEditar(null)} style={{ flexShrink: 1 }}>
        {editar && <TemaEditor inicial={editar.espec} nomeInicial={editar.nome} idExistente={editar.id} onFechar={(m) => { setEditar(null); if (m) msg(m); }} />}
      </Sheet>
    </>
  );
}

export function descreverEstilo(t: Tema): string {
  const nome = (list: readonly (readonly [string, string])[], v: string) => list.find(([x]) => x === v)?.[1] ?? v;
  const familia = FAMILIAS.find((f) => f.id === t.familia)?.nome ?? t.familia;
  return [
    `Família ${familia}`,
    `letra ${FONTES[t.fonte]?.nome ?? t.fonte}`,
    `títulos ${nome(OPCOES.titulos, t.titulos).toLowerCase()}`,
    `cantos ${nome(OPCOES.raio, t.raio).toLowerCase()}`,
    `ícones ${nome(OPCOES.icones, t.icones).toLowerCase()}`,
    `superfícies ${nome(OPCOES.superficie, t.superficie).toLowerCase()}`,
    `assinatura ${nome(OPCOES.assinatura, t.assinatura).toLowerCase()}`,
    t.modo === 'livre' ? 'claro ou escuro, como o sistema' : t.modo === 'claro' ? 'sempre claro' : 'sempre escuro',
  ].join(', ') + '.';
}

/* ------------------------------------------------------------------ editor */

const MATIZES = Array.from({ length: 18 }, (_, i) => i * 20);

/**
 * Editor de temas: parte de um tema e muda a cor de destaque (qualquer cor), letras, forma, densidade, ícones,
 * superfícies, movimento e modo. Guarda como tema próprio, partilha e importa códigos, e gera temas ao acaso.
 */
export function TemaEditor({ inicial, nomeInicial = '', idExistente, onFechar }: { inicial: EspecPersonalizado; nomeInicial?: string; idExistente?: string; onFechar: (msg?: string) => void }) {
  const { theme, saveCustom, setStyle } = useTheme();
  const [espec, setEspec] = useState<EspecPersonalizado>(inicial);
  const [nome, setNome] = useState(nomeInicial);
  const [hex, setHex] = useState(inicial.destaque ?? '');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const tema = useMemo(() => resolverEspec(espec, idExistente ?? 'pre-visualizacao', nome.trim() || 'O meu tema'), [espec, nome, idExistente]);
  const modo = modoDe(tema, theme.mode);
  const pal = modo === 'dark' ? tema.escuro : tema.claro;
  const destaqueActual = espec.destaque ?? pal.accent;
  const [h0] = hexToHsl(destaqueActual);

  const muda = (patch: Partial<Estilo>) => setEspec((e) => ({ ...e, estilo: { ...(e.estilo ?? {}), ...patch } }));
  const cor = (c: string | null) => { setEspec((e) => ({ ...e, destaque: c })); setHex(c ?? ''); };
  const grupo = <K extends keyof Estilo>(titulo: string, k: K, opcoes: readonly (readonly [Estilo[K], string])[]) => (
    <View style={{ gap: 6 }}>
      <T size={13} weight="600" muted>{titulo}</T>
      <Chips>{opcoes.map(([v, label]) => <Chip key={String(v)} label={label} active={tema[k] === v} onPress={() => muda({ [k]: v } as Partial<Estilo>)} />)}</Chips>
    </View>
  );

  const guardar = (aplicarAgora: boolean) => {
    const item = saveCustom(nome, espec, idExistente);
    if (aplicarAgora) setStyle(item.id);
    onFechar(aplicarAgora ? `Tema ${item.nome} guardado e aplicado.` : `Tema ${item.nome} guardado em Os meus.`);
  };

  return (
    <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 12, paddingBottom: 8 }} keyboardShouldPersistTaps="handled" stickyHeaderIndices={[1]}>
      <Dot size={22}>Editor de temas</Dot>
      {/* Pré-visualização fixa no topo: cada escolha vê-se logo, sem voltar a subir. */}
      <View style={{ backgroundColor: theme.bg, paddingBottom: 6 }}>
        <TemaRelance tema={tema} modo={modo} />
      </View>
      <TemaAoVivo tema={tema} modo={modo} />

      <SectionTitle>Cor de destaque</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pressable onPress={() => cor(null)} accessibilityRole="button" accessibilityLabel="Cor do tema" accessibilityState={{ selected: !espec.destaque }}
          style={{ height: 32, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, borderColor: !espec.destaque ? theme.ink : theme.line, justifyContent: 'center' }}>
          <T size={12}>Do tema</T>
        </Pressable>
        {Object.entries(ACCENTS).map(([k, v]) => (
          <Pressable key={k} onPress={() => cor(v)} accessibilityRole="button" accessibilityLabel={`Cor ${k}`} accessibilityState={{ selected: espec.destaque === v }}
            style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: v, borderWidth: espec.destaque === v ? 3 : 0, borderColor: theme.ink }} />
        ))}
      </View>
      <T size={13} weight="600" muted>Qualquer cor</T>
      <View style={{ flexDirection: 'row', borderRadius: theme.rad(12), overflow: 'hidden' }}>
        {MATIZES.map((m) => (
          <Pressable key={m} onPress={() => cor(hsl(m, 0.75, 0.5))} accessibilityRole="button" accessibilityLabel={`Matiz ${m} graus`} style={{ flex: 1, height: 36, backgroundColor: hsl(m, 0.75, 0.5), borderBottomWidth: Math.abs(h0 - m) < 10 ? 4 : 0, borderColor: theme.ink }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[0.28, 0.38, 0.48, 0.58, 0.68, 0.78].map((l) => [0.85, 0.45].map((s) => hsl(h0, s, l))).flat().map((c) => (
          <Pressable key={c} onPress={() => cor(c)} accessibilityRole="button" accessibilityLabel={`Tom ${c}`} style={{ flex: 1, height: 28, borderRadius: theme.rad(8), backgroundColor: c, borderWidth: espec.destaque === c ? 3 : 0, borderColor: theme.ink }} />
        ))}
      </View>
      <Field label="Código da cor" value={hex} onChangeText={(v) => { setHex(v); const n = normHex(v); if (n) setEspec((e) => ({ ...e, destaque: n })); }} placeholder="#D71921" autoCapitalize="characters" autoCorrect={false} maxLength={7}
        helper={espec.destaque && normHex(espec.destaque) && normHex(espec.destaque) !== pal.accent ? 'Ajustada para se ler bem sobre o fundo deste tema.' : 'Escreva uma cor como #2F6BEA.'} />
      {contrast(pal.accent, pal.bg) < 3 && <T size={13} style={{ color: theme.danger }}>Esta cor não se lê bem neste fundo.</T>}

      <SectionTitle>Letra e forma</SectionTitle>
      {grupo('Letra do texto', 'fonte', OPCOES.fonte)}
      {grupo('Títulos', 'titulos', OPCOES.titulos)}
      {grupo('Cantos', 'raio', OPCOES.raio)}
      {grupo('Traço das linhas', 'traco', OPCOES.traco)}
      {grupo('Densidade', 'densidade', OPCOES.densidade)}
      <SectionTitle>Ícones e superfícies</SectionTitle>
      {grupo('Ícones', 'icones', OPCOES.icones)}
      {grupo('Cartões e widgets', 'superficie', OPCOES.superficie)}
      {grupo('Movimento', 'movimento', OPCOES.movimento)}
      <SectionTitle>Assinatura</SectionTitle>
      {grupo('Elemento de assinatura', 'assinatura', OPCOES.assinatura)}
      {grupo('Etiquetas e datas', 'etiquetas', OPCOES.etiquetas)}
      <T size={12} muted>Matriz de pontos: escolha Pontos em Títulos. O Cursor marca o agora, o foco e a selecção.</T>
      <View style={{ gap: 6 }}>
        <T size={13} weight="600" muted>Modo</T>
        <Chips>{OPCOES.modo.map(([v, label]) => <Chip key={v} label={label} active={tema.modo === v} onPress={() => setEspec((e) => ({ ...e, modo: v as ModoPreferido }))} />)}</Chips>
      </View>
      <View style={{ gap: 6 }}>
        <T size={13} weight="600" muted>Tema de base</T>
        <Chips>{TEMAS.map((t) => <Chip key={t.id} label={t.nome} active={espec.base === t.id} onPress={() => setEspec((e) => ({ ...e, base: t.id, neutros: undefined }))} />)}</Chips>
      </View>
      <Button kind="ghost" label="Gerar ao acaso" onPress={() => { const g = gerarEspec(Date.now()); setEspec(g); setHex(g.destaque ?? ''); tap('select'); }} />

      <SectionTitle>Guardar</SectionTitle>
      <Field label="Nome do tema" value={nome} onChangeText={setNome} placeholder="O meu tema" maxLength={32} />
      <Button kind="accent" label="Guardar e aplicar" onPress={() => guardar(true)} />
      <Button label="Só guardar" onPress={() => guardar(false)} />

      <SectionTitle>Partilhar e importar</SectionTitle>
      <Row title="Partilhar o código deste tema" subtitle={exportarCodigo(espec, tema)} onPress={() => { Share.share({ message: exportarCodigo(espec, tema) }).catch(() => {}); }} />
      <Field label="Colar um código" value={codigo} onChangeText={(v) => { setCodigo(v); setErro(null); }} placeholder="NT1-..." autoCapitalize="characters" autoCorrect={false} error={erro} />
      <Button kind="ghost" label="Importar o código" disabled={!codigo.trim()} onPress={() => {
        const r = importarCodigo(codigo);
        if (!r.ok) { setErro(r.motivo); return; }
        setEspec(r.espec); setHex(r.espec.destaque ?? ''); setCodigo(''); tap('success');
      }} />
      <Button kind="ghost" label="Fechar sem guardar" onPress={() => onFechar()} />
    </ScrollView>
  );
}
