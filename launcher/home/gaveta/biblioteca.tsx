import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Pressable, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { InstalledApp } from '@nothing/native';
import { useTheme } from '@nothing/core/theme';
import { useBackIntercept } from '@nothing/core/nav';
import { Dot, IconButton, BackGlyph, T, tap } from '@nothing/ui/componentes';
import { Etiqueta } from '@nothing/ui/assinatura';
import { Enquadrar } from '@nothing/ui/marca';
import { DUR, EASE_OUT, SPRING, animateValue, isReduced } from '@nothing/ui/motion';
import { OPACIDADE_CONTEUDO, SEM_ORIGEM, transformDaOrigem, type Retangulo, type TransformOrigem } from '@nothing/ui/origem';
import { AppIcon, IconFace, useGridColumns, usePressScale } from '../../launcherUi';
import type { Entry } from '../drawer';
import {
  CacheCategorias, categoriaDe, chaveDe, descreverMosaico, emLinhas, montarBiblioteca, pecasDoMosaico,
  type Arrumacao, type CatId, type ItemBiblioteca, type Mosaico,
} from './categorias';
import type { MetaApp } from './nativo';
import { tLauncher } from '../../i18n';

/*
 * Gaveta por categorias, como a Biblioteca de apps do iPhone, na marca FDE/AI: mosaicos dois a dois, cada um
 * com três ícones grandes que abrem a app e um grupo de ícones pequenos que abre a categoria inteira.
 * Lógica em categorias.ts; estado em estado.ts; regras em docs/GAVETA.md.
 */

export type ItemGaveta = ItemBiblioteca & { entry: Entry };
export type MosaicoGaveta = Mosaico<ItemGaveta>;

/** Uma só cache para a vida do launcher: a categoria automática de cada app calcula-se uma vez. */
const cache = new CacheCategorias();

/** Entradas da gaveta (sem pastas nem atalhos duplicados) com os dados nativos para categorizar. */
export function itensDaGaveta(visible: Entry[], meta: Record<string, MetaApp>): ItemGaveta[] {
  const out: ItemGaveta[] = [];
  for (const e of visible) {
    if (e.kind === 'app' && e.app) {
      const m = meta[e.app.package];
      out.push({ key: e.key, label: e.label, package: e.app.package, android: m ? m.c : null, sistema: m?.s, entry: e });
    } else if (e.kind === 'module' && e.module) {
      out.push({ key: e.key, label: e.label, moduleId: e.module.id, entry: e });
    }
  }
  return out;
}

/** Categoria de cada item, com a escolha da pessoa por cima da automática (em cache). */
export function categoriaItem(it: ItemBiblioteca, mover: Record<string, CatId>): CatId {
  const m = mover[chaveDe(it)];
  return m ? categoriaDe(it, mover) : cache.de(it);
}

/** Mosaicos prontos, memorizados: só mudam com as apps, o uso, as previsões ou a arrumação. */
export function useMosaicos(o: { itens: ItemGaveta[]; arrumacao: Arrumacao; uso: Record<string, number>; previstas: string[]; meta: Record<string, MetaApp>; seen: Record<string, number> }) {
  const { itens, arrumacao, uso, previstas, meta, seen } = o;
  return useMemo(() => {
    const instalada: Record<string, number> = {};
    for (const it of itens) {
      if (!it.package) continue;
      instalada[it.package] = meta[it.package]?.i || seen[it.package] || 0;
    }
    return montarBiblioteca({ itens, arrumacao, uso, previstas, instalada, agora: Date.now(), categoria: (it) => categoriaItem(it, arrumacao.mover) });
  }, [itens, arrumacao, uso, previstas, meta, seen]);
}

/** Medidas dos mosaicos: duas colunas no telefone, três ou quatro num tablet. */
function useMedidasMosaico(margem: number) {
  const { width } = useWindowDimensions();
  const usable = Math.min(width, 1100) - 2 * margem;
  const cols = width >= 900 ? 4 : width >= 600 ? 3 : 2;
  const gap = width >= 600 ? 32 : 24;
  const lado = Math.floor(Math.min(240, (usable - gap * (cols - 1)) / cols));
  const pad = Math.max(8, Math.round(lado * 0.09 / 4) * 4);
  const entre = Math.max(8, Math.round(lado * 0.07 / 4) * 4);
  // Um ponto de folga para a linha do contorno.
  const grande = Math.floor((lado - 2 * pad - entre - 2) / 2);
  const pequeno = Math.floor((grande - 6) / 2);
  const nome = 36;
  return { cols, gap, lado, pad, entre, grande, pequeno, nome, linha: lado + nome + gap };
}

type Medidas = ReturnType<typeof useMedidasMosaico>;
export type AccoesBiblioteca = { abrir: (e: Entry) => void; menu: (e: Entry) => void; categoria: (m: MosaicoGaveta, origem?: Retangulo) => void; gerir: (m: MosaicoGaveta) => void };

const IconeGrande = memo(function IconeGrande({ it, size, a }: { it: ItemGaveta; size: number; a: React.MutableRefObject<AccoesBiblioteca> }) {
  const press = usePressScale(0.92);
  const e = it.entry;
  return (
    <Pressable onPress={() => a.current.abrir(e)} onLongPress={() => { tap('warn'); a.current.menu(e); }} onPressIn={press.pressIn} onPressOut={press.pressOut} delayLongPress={350}
      accessibilityRole="button" accessibilityLabel={e.label} accessibilityHint={tLauncher('gaveta_biblioteca.toque_sem_largar_mais')} hitSlop={4}>
      <Animated.View style={{ transform: [{ scale: press.scale }] }}>
        <IconFace size={size} image={e.app?.icon} app={(e.app as InstalledApp | undefined) ?? null} glyph={e.module?.glyph} moduleId={e.module?.id} label={e.label} accent={e.module?.id === 'assistant'} />
      </Animated.View>
    </Pressable>
  );
});

/** Um mosaico: quatro lugares em quadrado; o quarto é o grupo de ícones pequenos quando há mais de quatro apps. */
const MosaicoView = memo(function MosaicoView({ m, med, a }: { m: MosaicoGaveta; med: Medidas; a: React.MutableRefObject<AccoesBiblioteca> }) {
  const { theme } = useTheme();
  const { grandes, pequenos, resto } = pecasDoMosaico(m.itens, m.especial);
  const press = usePressScale(0.92);
  // A categoria abre a crescer a partir do mosaico (e fecha de volta para ele): mede a caixa no toque.
  const caixaRef = useRef<React.ComponentRef<typeof View>>(null);
  const abrirCategoria = () => {
    tap('light');
    const el = caixaRef.current;
    if (!el?.measureInWindow) { a.current.categoria(m); return; }
    el.measureInWindow((x, y, width, height) => a.current.categoria(m, { x, y, width, height }));
  };
  // Quatro lugares em duas linhas explícitas (e não flexWrap): a linha fina do contorno não empurra o quarto lugar
  // para baixo em nenhum tamanho de ecrã.
  const lugares: React.ReactNode[] = grandes.map((it) => <IconeGrande key={it.key} it={it} size={med.grande} a={a} />);
  if (pequenos.length > 0) {
    lugares.push(
      <Pressable key="grupo" onPress={abrirCategoria} onPressIn={press.pressIn} onPressOut={press.pressOut}
        accessibilityRole="button" accessibilityLabel={tLauncher('gaveta_biblioteca.abrir_mais', { nome: m.nome, v: resto === 1 ? tLauncher('gaveta_biblioteca.1_app') : `${resto} apps` })}>
        <Animated.View style={{ width: med.grande, height: med.grande, justifyContent: 'space-between', transform: [{ scale: press.scale }] }} importantForAccessibility="no-hide-descendants">
          {[pequenos.slice(0, 2), pequenos.slice(2, 4)].map((fila, i) => (
            <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {fila.map((it) => <IconFace key={it.key} size={med.pequeno} image={it.entry.app?.icon} app={it.entry.app ?? null} glyph={it.entry.module?.glyph} moduleId={it.entry.module?.id} label={it.label} />)}
            </View>
          ))}
        </Animated.View>
      </Pressable>,
    );
  }
  const vazio = (k: string) => <View key={k} style={{ width: med.grande, height: med.grande }} />;
  while (lugares.length < 4) lugares.push(vazio(`v${lugares.length}`));
  const caixa = (
    <View ref={caixaRef} collapsable={false} style={{ width: med.lado, height: med.lado, borderRadius: theme.r.l, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, padding: med.pad, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{lugares.slice(0, 2)}</View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{lugares.slice(2, 4)}</View>
    </View>
  );
  return (
    <View style={{ width: med.lado }} accessibilityLabel={descreverMosaico(m.nome, m.itens.length)}>
      {/* Os cantos da marca marcam o agora: só no mosaico das Sugestões. */}
      {m.id === 'sugestoes' ? <Enquadrar tamanho={12} folga={4}>{caixa}</Enquadrar> : caixa}
      <Pressable onPress={abrirCategoria} onLongPress={m.especial ? undefined : () => { tap('warn'); a.current.gerir(m); }} delayLongPress={350}
        accessibilityRole="button" accessibilityLabel={tLauncher('gaveta_biblioteca.abrir_categoria', { nome: m.nome })} accessibilityHint={m.especial ? undefined : tLauncher('gaveta_biblioteca.toque_sem_largar_mudar')}
        style={{ height: med.nome, justifyContent: 'center', alignItems: 'center' }}>
        <Etiqueta size={12} upper={false} style={{ textAlign: 'center' }}>{m.nome}</Etiqueta>
      </Pressable>
    </View>
  );
});

/**
 * Grelha dos mosaicos, virtualizada por linhas de altura fixa. O puxar para baixo no topo (seguido pelo dedo,
 * sem prender o gesto da lista) passa à lista de A a Z.
 */
export function Biblioteca({ mosaicos, margem, accoes, onScrollY, onPuxar, listRef, rodape }: {
  mosaicos: MosaicoGaveta[]; margem: number; accoes: AccoesBiblioteca; onScrollY: (y: number) => void; onPuxar: () => void;
  listRef?: React.RefObject<FlatList<MosaicoGaveta[]> | null>; rodape?: React.ReactElement;
}) {
  const insets = useSafeAreaInsets();
  const med = useMedidasMosaico(margem);
  const a = useRef(accoes);
  a.current = accoes;
  const linhas = useMemo(() => emLinhas(mosaicos, med.cols), [mosaicos, med.cols]);
  const y = useRef(0);
  const toque = useRef<{ x: number; y: number; topo: boolean } | null>(null);
  const puxar = useRef(new Animated.Value(0)).current;
  const passou = useRef(false);
  const LIMITE = 72;

  const renderItem = useCallback(({ item }: { item: MosaicoGaveta[] }) => (
    <View style={{ flexDirection: 'row', gap: med.gap, height: med.linha, paddingHorizontal: margem }}>
      {item.map((m) => <MosaicoView key={m.id} m={m} med={med} a={a} />)}
    </View>
  ), [med, margem]);
  const layout = useCallback((_: unknown, index: number) => ({ length: med.linha, offset: med.linha * index + 8, index }), [med.linha]);

  const fim = () => {
    if (passou.current) { tap('light'); onPuxar(); }
    passou.current = false;
    toque.current = null;
    if (isReduced()) puxar.setValue(0); else animateValue(puxar, 0, { spring: SPRING.ui });
  };

  return (
    <View style={{ flex: 1 }}
      onTouchStart={(e) => { const q = pontoDoToque(e); toque.current = { x: q.x, y: q.y, topo: y.current <= 0 }; passou.current = false; }}
      onTouchMove={(e) => {
        const t = toque.current;
        if (!t || !t.topo || y.current > 0) return;
        const q = pontoDoToque(e);
        const dy = q.y - t.y, dx = q.x - t.x;
        if (dy <= 0 || Math.abs(dx) > dy) { puxar.setValue(0); passou.current = false; return; }
        puxar.setValue(Math.min(1.3, dy / LIMITE));
        const p = dy > LIMITE;
        if (p !== passou.current) { passou.current = p; tap('select'); }
      }}
      onTouchEnd={fim} onTouchCancel={fim}>
      <PuxarAZ v={puxar} />
      <FlatList
        ref={listRef}
        data={linhas}
        renderItem={renderItem}
        keyExtractor={(r) => r.map((m) => m.id).join('+')}
        getItemLayout={layout}
        initialNumToRender={4}
        maxToRenderPerBatch={3}
        windowSize={5}
        removeClippedSubviews
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onScroll={(ev: NativeSyntheticEvent<NativeScrollEvent>) => { y.current = ev.nativeEvent.contentOffset.y; onScrollY(y.current); }}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 32 }}
        ListFooterComponent={rodape}
      />
    </View>
  );
}

/**
 * Ponto do toque no ecrã. No Android o evento traz pageX e pageY; na web (react-native-web) o evento cru de toque
 * guarda o TouchEvent do navegador por dentro.
 */
function pontoDoToque(e: GestureResponderEvent): { x: number; y: number } {
  const n = e.nativeEvent as unknown as { pageX?: number; pageY?: number; touches?: ArrayLike<{ pageX: number; pageY: number }>; nativeEvent?: { touches?: ArrayLike<{ pageX: number; pageY: number }> } };
  if (typeof n.pageY === 'number') return { x: n.pageX ?? 0, y: n.pageY };
  const t = n.touches?.[0] ?? n.nativeEvent?.touches?.[0];
  return t ? { x: t.pageX, y: t.pageY } : { x: 0, y: 0 };
}

/** Indicação do puxar: aparece com o dedo e diz quando soltar. */
function PuxarAZ({ v }: { v: Animated.Value }) {
  const { theme } = useTheme();
  const opacity = v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.6, 1], extrapolate: 'clamp' });
  const translateY = v.interpolate({ inputRange: [0, 1.3], outputRange: [-8, 12], extrapolate: 'clamp' });
  return (
    <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', zIndex: 2, opacity, transform: [{ translateY }] }}>
      <View style={{ paddingHorizontal: 16, height: 32, borderRadius: 16, justifyContent: 'center', backgroundColor: theme.invert }}>
        <T size="nota" weight="600" style={{ color: theme.onInvert }}>{tLauncher('gaveta_biblioteca.puxe_ver_z')}</T>
      </View>
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- categoria aberta */

/** Categoria inteira por cima dos mosaicos: todas as apps em grelha, com Voltar e Gerir. */
export function CategoriaAberta({ m, onFechar, accoes, podeGerir, origem }: { m: MosaicoGaveta; onFechar: () => void; accoes: AccoesBiblioteca; podeGerir: boolean; origem?: Retangulo | null }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { cols, cell, icon, labels, labelSize } = useGridColumns();
  const { width } = useWindowDimensions();
  // Cresce a partir do mosaico tocado (mola sem ressalto) e fecha de volta para ele em 200 ms com saída suave.
  // Sem origem, cresce de 0,96 no sítio. Tocar em Voltar a meio da abertura fecha a partir de onde está.
  const v = useRef(new Animated.Value(isReduced() ? 1 : 0)).current;
  const [t, setT] = useState<TransformOrigem | null>(isReduced() ? { translateX: 0, translateY: 0, scale: 1 } : null);
  const caixa = useRef<React.ComponentRef<typeof View>>(null);
  const aFechar = useRef(false);
  const medir = () => {
    if (t) return;
    const el = caixa.current;
    const arrancar = (dest: Retangulo | null) => { setT(origem && dest ? transformDaOrigem(origem, dest) : SEM_ORIGEM); animateValue(v, 1, { spring: SPRING.ui }); };
    if (!el?.measureInWindow || !origem) { arrancar(null); return; }
    el.measureInWindow((x, y, w, h) => arrancar({ x, y, width: w, height: h }));
  };
  const fechar = () => {
    if (aFechar.current) return;
    aFechar.current = true;
    if (isReduced()) { onFechar(); return; }
    v.stopAnimation();
    Animated.timing(v, { toValue: 0, duration: DUR.exit, easing: EASE_OUT, useNativeDriver: true }).start(() => onFechar());
  };
  useBackIntercept(() => { fechar(); return true; });
  const rows = useMemo(() => emLinhas(m.itens, cols), [m.itens, cols]);
  const pad = Math.max(0, (Math.min(width, 1100) - cols * cell) / 2);
  const rowH = icon + 20 + (labels ? Math.round(labelSize * 1.45) + 12 : 0);
  const a = useRef(accoes);
  a.current = accoes;
  const k = t ?? SEM_ORIGEM;
  const tr = [
    { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [k.translateX, 0] }) },
    { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [k.translateY, 0] }) },
    { scale: v.interpolate({ inputRange: [0, 1], outputRange: [k.scale, 1] }) },
  ];
  const renderItem = useCallback(({ item }: { item: ItemGaveta[] }) => (
    <View style={{ flexDirection: 'row', height: rowH, paddingHorizontal: pad }}>
      {item.map((it) => {
        const e = it.entry;
        return (
          <AppIcon key={it.key} label={e.label} image={e.app?.icon} app={e.app ?? null} glyph={e.module?.glyph} moduleId={e.module?.id} accent={e.module?.id === 'assistant'}
            size={icon} width={cell} showLabel={labels} labelSize={labelSize} onPress={() => a.current.abrir(e)} onLongPress={() => a.current.menu(e)} />
        );
      })}
    </View>
  ), [rowH, pad, icon, cell, labels, labelSize]);
  return (
    <Animated.View ref={caixa} collapsable={false} onLayout={medir} pointerEvents={aFechar.current ? 'none' : 'auto'}
      style={[StyleSheet.absoluteFill, { backgroundColor: theme.solid, overflow: 'hidden', opacity: t ? v.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }) : 0, transform: tr }]}
      accessibilityViewIsModal>
      <Animated.View style={{ flex: 1, opacity: isReduced() ? 1 : v.interpolate({ inputRange: [...OPACIDADE_CONTEUDO.inputRange], outputRange: [...OPACIDADE_CONTEUDO.outputRange], extrapolate: 'clamp' }) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 8 }}>
        <IconButton label={tLauncher('gaveta_biblioteca.voltar_categorias')} haptic="select" onPress={fechar}><BackGlyph color={theme.ink} /></IconButton>
        <View style={{ flex: 1 }}>
          <Dot size="titulo" numberOfLines={1} accessibilityRole="header">{m.nome}</Dot>
          <T size="nota" muted>{m.itens.length === 1 ? tLauncher('gaveta_biblioteca.1_app') : `${m.itens.length} apps`}</T>
        </View>
        {podeGerir && (
          <IconButton label={tLauncher('gaveta_biblioteca.gerir', { nome: m.nome })} onPress={() => accoes.gerir(m)}>
            <View style={{ gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: i === 1 ? theme.accent : theme.ink }} />)}</View>
          </IconButton>
        )}
      </View>
      <FlatList data={rows} renderItem={renderItem} keyExtractor={(_, i) => `c${i}`} getItemLayout={(_, i) => ({ length: rowH, offset: rowH * i, index: i })}
        initialNumToRender={6} windowSize={5} removeClippedSubviews contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 32 }} />
      </Animated.View>
    </Animated.View>
  );
}
