import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Image, Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { FundoAnimadoNativo, PontoFundos } from '@nothing/native/fundos';
import { useTheme } from '@nothing/core/theme';
import { paletaDe } from '@nothing/core/temas/tokens';

import { useWall, type WallPrefs } from '@nothing/core/wallpaper';
import { destaqueDoFundo, normalizarReceita, seguirTema, type Receita } from '@nothing/core/fundos/modelo';
import { cenaSeguirSeMudou, confirmarFundoAnimado, miniatura, miniaturaSvg, reaplicarSeMudou } from '@nothing/core/fundos/aplicar';
import { cenaSegueTema, normalizarCena, uriSvgCena } from '@nothing/core/fundos/animado';

/*
 * Fundos do FDAIE na interface: galeria com miniaturas reais (pintadas pelo Android ou em SVG), parâmetros,
 * aplicar com mensagem clara, fundo desenhado pelo ecrã inicial quando o Android não o mostra, e a ligação entre
 * tema e fundo nos dois sentidos.
 */

/** Miniatura de uma receita. No Android chega como PNG; até lá mostra a cor do fundo. */
export function FundoMini({ receita, largura, raio = 14 }: { receita: Receita; largura: number; raio?: number }) {
  const { theme } = useTheme();
  const web = Platform.OS === 'web';
  const svg = useMemo(() => (web ? miniaturaSvg(receita) : null), [receita, web]);
  const [png, setPng] = useState<string | null>(null);
  useEffect(() => {
    if (web) return;
    let vivo = true;
    miniatura(receita, largura).then((u) => { if (vivo && !u.startsWith('data:')) setPng(u); }).catch(() => {});
    return () => { vivo = false; };
  }, [receita, largura, web]);
  const uri = svg ?? png;
  const h = Math.round(largura * 2.1);
  return (
    <View style={{ width: largura, height: h, borderRadius: raio, overflow: 'hidden', backgroundColor: receita.fundo, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
    </View>
  );
}

/**
 * Imagem de fundo com passagem suave: a nova aparece por cima da anterior quando acaba de carregar (cerca de um
 * quarto de segundo) e só depois a anterior sai. Antes, ao mudar de tema, a imagem antiga desaparecia logo, via-se a
 * cor do tema e a nova entrava por cima com o desvanecer próprio do Android: parecia que os fundos se sobrepunham.
 */
function ImagemComPassagem({ uri }: { uri: string }) {
  const [camadas, setCamadas] = useState<{ uri: string; n: number }[]>([{ uri, n: 0 }]);
  const op = useRef(new Animated.Value(1)).current;
  const topo = camadas[camadas.length - 1];
  useEffect(() => {
    if (uri === topo.uri) return;
    op.setValue(0);
    setCamadas((c) => [c[c.length - 1], { uri, n: c[c.length - 1].n + 1 }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri]);
  const carregou = () => {
    if (camadas.length < 2) return;
    Animated.timing(op, { toValue: 1, duration: 240, useNativeDriver: true }).start(() => setCamadas((c) => [c[c.length - 1]]));
  };
  return (
    <>
      {camadas.map((c, i) => {
        const ultima = i === camadas.length - 1;
        return (
          <Animated.Image key={c.n} source={{ uri: c.uri }} onLoad={ultima ? carregou : undefined} onError={ultima ? () => { op.setValue(1); setCamadas((x) => [x[x.length - 1]]); } : undefined} fadeDuration={0}
            style={[StyleSheet.absoluteFill, ultima && camadas.length > 1 ? { opacity: op } : null]} resizeMode="cover" accessible={false} accessibilityIgnoresInvertColors />
        );
      })}
    </>
  );
}

/** O NOTHING desenha o fundo ele próprio (imagem local ou fundo animado em modo local). Usado pela moldura (App.tsx). */
export function fundoDesenhadoPeloNothing(wall: Pick<WallPrefs, 'enabled' | 'local' | 'localUri' | 'source' | 'cena'>): boolean {
  if (!wall.enabled || !wall.local) return false;
  return wall.source === 'animado' ? !!wall.cena : !!wall.localUri;
}

/**
 * Fundo desenhado pelo próprio ecrã inicial (modo local, web, ou quando o Android recusou). Com um fundo animado
 * em modo local, é a vista nativa da cena (os toques chegam por useToqueNoFundo).
 */
export function FundoNoInicio() {
  const wall = useWall();
  if (!wall.enabled || !wall.local) return null;
  if (wall.source === 'animado' && wall.cena) {
    if (FundoAnimadoNativo) return <FundoAnimadoNativo activo pointerEvents="none" style={StyleSheet.absoluteFill} />;
    return <Image source={{ uri: uriSvgCena(wall.cena) }} style={StyleSheet.absoluteFill} resizeMode="cover" accessible={false} />;
  }
  if (!wall.localUri) return null;
  return <ImagemComPassagem uri={wall.localUri} />;
}

const FASE: Record<string, number> = { start: 0, move: 1, end: 2 };

/**
 * Toques no ecrã inicial para o fundo animado em modo local: os eventos de toque sobem da app tocada até aqui sem
 * tomar o gesto (os ícones, os widgets e a gaveta continuam a funcionar). Com o fundo animado no próprio Android,
 * o Android entrega-lhe os toques sozinho e isto não faz nada.
 */
export function useToqueNoFundo() {
  const wall = useWall();
  const on = wall.enabled && wall.local && wall.source === 'animado' && !!FundoAnimadoNativo && wall.cena?.toque !== false;
  return useMemo(() => {
    if (!on) return {};
    const mk = (f: keyof typeof FASE) => (e: GestureResponderEvent) => {
      const t = e.nativeEvent.touches?.[0] ?? e.nativeEvent;
      try { PontoFundos?.cenaToque?.(t.pageX, t.pageY, FASE[f]); } catch {}
    };
    return { onTouchStart: mk('start'), onTouchMove: mk('move'), onTouchEnd: mk('end'), onTouchCancel: mk('end') };
  }, [on]);
}

/**
 * Ligação viva entre tema e fundo, no ecrã inicial:
 * - o fundo segue o tema: quando as cores do tema mudam, o fundo gerado é pintado de novo (com uma pausa curta);
 * - o tema segue o fundo: a cor de destaque passa a ser a cor viva do fundo.
 */
export function useFundoSegueTema() {
  const { tema, theme, setAccentHex, accentHex } = useTheme();
  const wall = useWall();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pal = paletaDe(tema, theme.mode);
  const chave = `${pal.bg}${pal.accent}${pal.ink}${theme.mode}`;
  useEffect(() => {
    if (wall.temaSegueFundo || wall.source !== 'gerado' || !wall.receita?.segueTema) return;
    if (timer.current) clearTimeout(timer.current);
    const nova = seguirTema(normalizarReceita(wall.receita), pal, theme.mode);
    timer.current = setTimeout(() => { reaplicarSeMudou(nova).catch(() => {}); }, 1200);
    return () => { if (timer.current) clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, wall.source, wall.receita?.segueTema, wall.temaSegueFundo]);
  // Fundo animado: só troca as cores da cena (instantâneo, sem pintar imagens).
  useEffect(() => {
    if (wall.source !== 'animado' || !wall.cena?.segueTema) return;
    cenaSeguirSeMudou(cenaSegueTema(normalizarCena(wall.cena), pal, theme.mode)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, wall.source, wall.cena?.segueTema]);
  // Ao voltar do ecrã de fundos do Android: se a pessoa aplicou lá o fundo animado, o NOTHING deixa de o desenhar.
  useEffect(() => {
    if (wall.source !== 'animado' || !wall.local) return;
    confirmarFundoAnimado().catch(() => {});
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') confirmarFundoAnimado().catch(() => {}); });
    return () => sub.remove();
  }, [wall.source, wall.local]);
  useEffect(() => {
    if (!wall.temaSegueFundo || !wall.analysis) return;
    const c = destaqueDoFundo(wall.analysis, pal.bg);
    if (c && c !== accentHex) setAccentHex(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wall.temaSegueFundo, wall.analysis?.vivid, wall.analysis?.dominant, pal.bg]);
}
