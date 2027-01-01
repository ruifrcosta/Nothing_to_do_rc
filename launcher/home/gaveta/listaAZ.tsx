import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, PanResponder, Pressable, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@nothing/core/theme';
import { useBackIntercept } from '@nothing/core/nav';
import { T, tap } from '@nothing/ui/componentes';
import { Etiqueta } from '@nothing/ui/assinatura';
import { IconFace, usePressScale } from '../../launcherUi';
import { LETRAS, letraNaPosicao, letrasComApps, onda, seccaoMaisProxima, seccoes } from '../ecra/lista';
import type { Entry } from '../drawer';
import { tLauncher } from '../../i18n';

/*
 * Lista de todas as apps de A a Z, com o índice de letras da beira (o mesmo efeito de onda e vibração do modo
 * Lista do ecrã inicial, launcher/home/ecra/lista.ts). Virtualizada com alturas fixas: 200 apps ou mais rolam sem
 * medir cada linha. Com texto na pesquisa mostra os resultados, sem letras nem índice.
 */

type Linha = { t: 'letra'; letra: string; key: string } | { t: 'app'; e: Entry; key: string };
const ALT_LETRA = 32;
const ALT_APP = 56;

/** Linhas planas (letra, apps da letra, letra seguinte...) e o deslocamento de cada uma. */
function linhasAZ(entradas: Entry[], comLetras: boolean): { linhas: Linha[]; offsets: number[]; secs: { letra: string; indice: number }[] } {
  const linhas: Linha[] = [];
  const secs: { letra: string; indice: number }[] = [];
  if (comLetras) {
    for (const s of seccoes(entradas, (e) => e.label)) {
      secs.push({ letra: s.letra, indice: linhas.length });
      linhas.push({ t: 'letra', letra: s.letra, key: `l:${s.letra}` });
      for (const e of s.itens) linhas.push({ t: 'app', e, key: e.key });
    }
  } else {
    for (const e of entradas) linhas.push({ t: 'app', e, key: e.key });
  }
  const offsets: number[] = [];
  let y = 0;
  for (const l of linhas) { offsets.push(y); y += l.t === 'letra' ? ALT_LETRA : ALT_APP; }
  return { linhas, offsets, secs };
}

const LinhaApp = memo(function LinhaApp({ e, sub, onAbrir, onMenu }: { e: Entry; sub?: string; onAbrir: (e: Entry) => void; onMenu: (e: Entry) => void }) {
  const { theme } = useTheme();
  const press = usePressScale(0.985);
  return (
    <Pressable onPress={() => onAbrir(e)} onLongPress={() => { tap('warn'); onMenu(e); }} onPressIn={press.pressIn} onPressOut={press.pressOut} delayLongPress={350}
      accessibilityRole="button" accessibilityLabel={sub ? `${e.label}, ${sub}` : e.label} accessibilityHint={tLauncher('gaveta_az.toque_sem_largar_mais')}
      style={{ height: ALT_APP, justifyContent: 'center' }}>
      <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, transform: [{ scale: press.scale }] }}>
        <IconFace size={40} image={e.app?.icon} app={e.app ?? null} glyph={e.module?.glyph} moduleId={e.module?.id} label={e.label} accent={e.module?.id === 'assistant'} badge={e.kind === 'dup'} />
        <View style={{ flex: 1, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, height: ALT_APP, justifyContent: 'center' }}>
          <T size="corpo" numberOfLines={1}>{e.label}</T>
          {!!sub && <T size="legenda" muted numberOfLines={1}>{sub}</T>}
        </View>
      </Animated.View>
    </Pressable>
  );
});

export function ListaAZ({ entradas, pesquisa, margem, onAbrir, onMenu, onVoltar, onScrollY, categoriaDe, rodape }: {
  entradas: Entry[];
  /** Com pesquisa, as entradas já vêm ordenadas pela relevância. */
  pesquisa: boolean;
  margem: number;
  onAbrir: (e: Entry) => void;
  onMenu: (e: Entry) => void;
  /** Voltar aos mosaicos (só quando a lista abriu a partir deles). */
  onVoltar?: () => void;
  onScrollY: (y: number) => void;
  /** Nome da categoria por baixo do nome da app, nos resultados da pesquisa. */
  categoriaDe?: (e: Entry) => string | undefined;
  rodape?: React.ReactElement;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  useBackIntercept(() => { if (!onVoltar) return false; onVoltar(); return true; });
  const { linhas, offsets, secs } = useMemo(() => linhasAZ(entradas, !pesquisa), [entradas, pesquisa]);
  const comApps = useMemo(() => letrasComApps(entradas, (e) => e.label), [entradas]);
  const lista = useRef<FlatList<Linha>>(null);
  const [activo, setActivo] = useState<number | null>(null);
  const alturaIndice = useRef(1);
  const topoIndice = useRef(0);
  const ultima = useRef<string | null>(null);
  const vivo = useRef({ secs, onScrollY });
  vivo.current = { secs, onScrollY };
  const abrir = useRef(onAbrir); abrir.current = onAbrir;
  const menu = useRef(onMenu); menu.current = onMenu;
  const cat = useRef(categoriaDe); cat.current = categoriaDe;
  const abrirE = useCallback((e: Entry) => abrir.current(e), []);
  const menuE = useCallback((e: Entry) => menu.current(e), []);

  const irPara = (y: number) => {
    const { indice, letra } = letraNaPosicao(y, alturaIndice.current);
    setActivo(indice);
    if (letra === ultima.current) return;
    ultima.current = letra;
    tap('select');
    const s = vivo.current.secs;
    const i = seccaoMaisProxima(s.map((x) => ({ letra: x.letra, itens: [] })), letra);
    if (i >= 0) lista.current?.scrollToIndex({ index: s[i].indice, animated: false });
  };
  const indice = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { ultima.current = null; topoIndice.current = e.nativeEvent.pageY - e.nativeEvent.locationY; irPara(e.nativeEvent.locationY); },
    onPanResponderMove: (e) => irPara(e.nativeEvent.pageY - topoIndice.current),
    onPanResponderRelease: () => { setActivo(null); ultima.current = null; },
    onPanResponderTerminate: () => { setActivo(null); ultima.current = null; },
  })).current;

  const renderItem = useCallback(({ item }: { item: Linha }) => (
    item.t === 'letra'
      ? <View style={{ height: ALT_LETRA, justifyContent: 'flex-end', paddingBottom: 4 }} accessibilityRole="header"><Etiqueta size={12}>{item.letra}</Etiqueta></View>
      : <LinhaApp e={item.e} sub={pesquisa ? cat.current?.(item.e) : undefined} onAbrir={abrirE} onMenu={menuE} />
  ), [pesquisa, abrirE, menuE]);
  const layout = useCallback((_: unknown, i: number) => ({ length: linhas[i]?.t === 'letra' ? ALT_LETRA : ALT_APP, offset: offsets[i] ?? 0, index: i }), [linhas, offsets]);
  const mostrarIndice = !pesquisa && secs.length > 3;

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        ref={lista}
        data={linhas}
        renderItem={renderItem}
        keyExtractor={(l) => l.key}
        getItemLayout={layout}
        initialNumToRender={14}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        onScroll={(ev: NativeSyntheticEvent<NativeScrollEvent>) => vivo.current.onScrollY(ev.nativeEvent.contentOffset.y)}
        scrollEventThrottle={32}
        onScrollToIndexFailed={() => {}}
        contentContainerStyle={{ paddingStart: margem, paddingEnd: mostrarIndice ? 44 : margem, paddingBottom: insets.bottom + 32 }}
        ListFooterComponent={rodape}
      />
      {mostrarIndice && (
        <View {...indice.panHandlers} onLayout={(e) => { alturaIndice.current = Math.max(1, e.nativeEvent.layout.height); }}
          accessibilityRole="adjustable" accessibilityLabel={tLauncher('gaveta_az.indice_alfabetico_arraste_ir')}
          style={{ position: 'absolute', right: 0, top: 8, bottom: insets.bottom + 24, width: 36, paddingRight: 8 }}>
          <View pointerEvents="none" style={{ flex: 1, justifyContent: 'space-between', alignItems: 'flex-end' }}>
            {LETRAS.map((l, i) => {
              const o = onda(i, activo);
              const tem = comApps.has(l);
              return (
                <Text key={l} selectable={false} style={{ fontFamily: theme.label ?? theme.font, fontSize: 10.5, lineHeight: 13, color: activo === i ? theme.accent : tem ? theme.ink : theme.line, opacity: tem ? 1 : 0.6, transform: [{ translateX: -o.desvio }, { scale: o.escala }] }}>{l}</Text>
              );
            })}
          </View>
        </View>
      )}
      {activo !== null && mostrarIndice && (
        <View pointerEvents="none" style={{ position: 'absolute', right: 72, top: 8 + (activo / LETRAS.length) * alturaIndice.current - 28, width: 64, height: 64, borderRadius: 32, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: theme.numeral ?? theme.font, fontSize: 30, color: theme.ink }}>{LETRAS[activo]}</Text>
        </View>
      )}
    </View>
  );
}
