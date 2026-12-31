import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Image, Platform, Pressable, ScrollView, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { FundoAnimadoNativo, PontoFundos } from '@nothing/native/fundos';
import { useTheme } from '@nothing/core/theme';
import { paletaDe } from '@nothing/core/temas/tokens';
import { load, save } from '@nothing/core/storage';
import { setWall, useWall, type WallPrefs } from '@nothing/core/wallpaper';
import {
  TIPOS_FUNDO, destaqueDoFundo, ligacaoDe, normalizarReceita, outraVariacao, receitaDoTema, seguirTema,
  type AlvoFundo, type Ligacao, type Receita, type TipoFundo,
} from '@nothing/core/fundos/modelo';
import {
  aplicarCena, aplicarReceita, cenaSeguirSeMudou, confirmarFundoAnimado, fundoAnimadoActivo, miniatura, miniaturaSvg, reaplicarSeMudou, temFundoAnimado,
} from '@nothing/core/fundos/aplicar';
import { CENAS, cenaDoTema, cenaParaNativo, cenaSegueTema, normalizarCena, uriSvgCena, type Cena, type FpsCena, type TipoCena } from '@nothing/core/fundos/animado';
import { Button, Chip, Chips, SectionTitle, T, tap } from '@nothing/ui/kit';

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

const DENSIDADES: [number, string][] = [[0.2, 'Leve'], [0.5, 'Média'], [0.85, 'Densa']];
const GRAOS: [number, string][] = [[0, 'Sem grão'], [0.35, 'Fino'], [0.8, 'Marcado']];
const ALVOS: [AlvoFundo, string][] = [['both', 'Início e bloqueio'], ['home', 'Só o início'], ['lock', 'Só o bloqueio']];
const LIGACOES: [Ligacao, string][] = [['fundo-segue-tema', 'O fundo segue o tema'], ['tema-segue-fundo', 'O tema segue o fundo'], ['independentes', 'Independentes']];

/** Galeria e editor dos fundos gerados. */
export function FundosGerados() {
  const { tema, theme } = useTheme();
  const wall = useWall();
  const pal = paletaDe(tema, theme.mode);
  const android = Platform.OS === 'android';
  const inicial = wall.source === 'gerado' && wall.receita ? normalizarReceita(wall.receita) : receitaDoTema(pal, theme.mode, 'cursor');
  const [tipo, setTipo] = useState<TipoFundo>(inicial.tipo);
  const [densidade, setDensidade] = useState(inicial.densidade);
  const [grao, setGrao] = useState(inicial.grao);
  const [semente, setSemente] = useState(inicial.semente);
  const [alvo, setAlvo] = useState<AlvoFundo>('both');
  const [soLocal, setSoLocal] = useState(!android);
  const [ligacao, setLigacao] = useState<Ligacao>(ligacaoDe(inicial.segueTema, !!wall.temaSegueFundo));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  useEffect(() => {
    load<AlvoFundo>('fundo:alvo', 'both').then((a) => a && setAlvo(a)).catch(() => {});
    if (android) load<boolean>('fundo:soLocal', false).then((v) => setSoLocal(!!v)).catch(() => {});
  }, [android]);

  const receita = (t: TipoFundo): Receita => receitaDoTema(pal, theme.mode, t, { densidade, grao, semente, segueTema: ligacao === 'fundo-segue-tema' });
  const actual = receita(tipo);
  const info = TIPOS_FUNDO.find((t) => t.id === tipo)!;
  const thumb = 76;

  const aplicar = async () => {
    setBusy(true); setMsg(null);
    try {
      await save('fundo:alvo', alvo);
      await save('fundo:soLocal', soLocal);
      const r = await aplicarReceita(actual, alvo, { local: soLocal });
      await setWall({ temaSegueFundo: ligacao === 'tema-segue-fundo' });
      tap(r.ok ? 'success' : 'warn');
      setMsg({ ok: r.ok, texto: r.texto });
    } catch {
      setMsg({ ok: false, texto: 'Não foi possível desenhar o fundo. Tente de novo.' });
    } finally { setBusy(false); }
  };

  const ligar = async (l: Ligacao) => {
    tap('select');
    setLigacao(l);
    await setWall({ temaSegueFundo: l === 'tema-segue-fundo', ...(wall.receita ? { receita: { ...normalizarReceita(wall.receita), segueTema: l === 'fundo-segue-tema' } } : {}) });
  };

  return (
    <>
      <SectionTitle>Fundos do FDAIE</SectionTitle>
      <T size={14} muted>Desenhados no telefone, ao tamanho real do ecrã, com as cores do tema. Nenhuma imagem sai do aparelho.</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
        {TIPOS_FUNDO.map((t) => {
          const on = t.id === tipo;
          return (
            <Pressable key={t.id} onPress={() => { tap('select'); setTipo(t.id); }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Fundo ${t.nome}. ${t.nota}`}
              style={({ pressed }) => ({ gap: 6, alignItems: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
              <View style={{ padding: 3, borderRadius: 18, borderWidth: 2, borderColor: on ? theme.accent : 'transparent' }}>
                <FundoMini receita={receita(t.id)} largura={thumb} />
              </View>
              <T size={12} weight={on ? '700' : '500'}>{t.nome}</T>
            </Pressable>
          );
        })}
      </ScrollView>
      <T size={13} muted>{info.nota}</T>
      {(tipo === 'cursor' || tipo === 'pontos' || tipo === 'linhas') && (
        <Chips>{DENSIDADES.map(([v, l]) => <Chip key={l} label={l} active={Math.abs(densidade - v) < 0.1} onPress={() => setDensidade(v)} />)}</Chips>
      )}
      {(tipo === 'gradiente' || tipo === 'cursor') && (
        <Chips>{GRAOS.map(([v, l]) => <Chip key={l} label={l} active={Math.abs(grao - v) < 0.1} onPress={() => setGrao(v)} />)}</Chips>
      )}
      {tipo !== 'amoled' && tipo !== 'disco' && <Button kind="ghost" label="Outra variação" onPress={() => { tap('light'); setSemente(outraVariacao(actual).semente); }} />}

      <T size={14} muted>Aplicar a</T>
      <Chips>{ALVOS.map(([v, l]) => <Chip key={v} label={l} active={alvo === v} onPress={() => setAlvo(v)} />)}</Chips>
      {android && (
        <Chips>
          <Chip label="Fundo do Android" active={!soLocal} onPress={() => setSoLocal(false)} />
          <Chip label="Só no NOTHING" active={soLocal} onPress={() => setSoLocal(true)} />
        </Chips>
      )}
      <T size={14} muted>Tema e fundo</T>
      <Chips>{LIGACOES.map(([v, l]) => <Chip key={v} label={l} active={ligacao === v} onPress={() => { ligar(v).catch(() => {}); }} />)}</Chips>
      <T size={12} muted>{ligacao === 'fundo-segue-tema' ? 'Quando muda de tema ou de cor de destaque, o fundo é pintado de novo com as cores novas.'
        : ligacao === 'tema-segue-fundo' ? 'A cor de destaque do NOTHING passa a ser a cor viva do fundo, ajustada para se ler bem.'
        : 'O fundo e o tema mudam cada um por si.'}</T>
      <Button kind="accent" label={busy ? 'A desenhar' : 'Aplicar fundo'} disabled={busy} onPress={() => { aplicar().catch(() => {}); }} />
      {msg && <T size={13} accessibilityLiveRegion="polite" style={{ color: msg.ok ? theme.ink : theme.danger }}>{msg.texto}</T>}
      <FundosAnimados />
    </>
  );
}

const VELOCIDADES: [number, string][] = [[0.6, 'Calma'], [1, 'Normal'], [1.6, 'Viva']];
const FPS_ROTULO: [FpsCena, string][] = [[15, '15 por segundo'], [30, '30 por segundo'], [60, '60 por segundo']];

/** Miniatura parada de uma cena: o fundo parado mais parecido, pintado como os outros. */
function CenaMini({ cena, largura }: { cena: Cena; largura: number }) {
  const { tema, theme } = useTheme();
  const pal = paletaDe(tema, theme.mode);
  const tipo: TipoFundo = cena.tipo === 'cursor' ? 'cursor' : cena.tipo === 'fluxo' ? 'gradiente' : 'pontos';
  const r = receitaDoTema(pal, theme.mode, tipo, { densidade: cena.tipo === 'particulas' ? 0.15 : cena.densidade, grao: cena.tipo === 'fluxo' ? 0.5 : 0.1 });
  return <FundoMini receita={r} largura={largura} />;
}

/** Galeria, pré-visualização viva e aplicação dos fundos animados. */
export function FundosAnimados() {
  const { tema, theme } = useTheme();
  const wall = useWall();
  const pal = paletaDe(tema, theme.mode);
  const android = Platform.OS === 'android';
  const nativo = temFundoAnimado();
  const inicial = wall.source === 'animado' && wall.cena ? normalizarCena(wall.cena) : cenaDoTema(pal, theme.mode, 'pontos');
  const [tipo, setTipo] = useState<TipoCena>(inicial.tipo);
  const [densidade, setDensidade] = useState(inicial.densidade);
  const [velocidade, setVelocidade] = useState(inicial.velocidade);
  const [fps, setFps] = useState<FpsCena>(inicial.fps);
  const [toque, setToque] = useState(inicial.toque);
  const [soLocal, setSoLocal] = useState(!nativo || (wall.source === 'animado' && !!wall.local && !fundoAnimadoActivo()));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const activo = nativo && fundoAnimadoActivo();
  const cena = cenaDoTema(pal, theme.mode, tipo, { densidade, velocidade, fps, toque });
  const info = CENAS.find((c) => c.id === tipo)!;
  const toquePrevia = (fase: number) => (e: GestureResponderEvent) => {
    const t = e.nativeEvent.touches?.[0] ?? e.nativeEvent;
    try { PontoFundos?.cenaToque?.(t.pageX, t.pageY, fase); } catch {}
  };

  const aplicar = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await aplicarCena(cena, { local: soLocal });
      tap(r.ok ? 'success' : 'warn');
      setMsg(r.texto);
    } catch {
      setMsg('Não foi possível aplicar o fundo animado. Tente de novo.');
    } finally { setBusy(false); }
  };

  return (
    <>
      <SectionTitle>Fundos animados</SectionTitle>
      <T size={14} muted>Reagem ao toque no ecrã inicial e no bloqueio, com qualquer ecrã inicial. Param quando não estão à vista e, com a poupança de bateria, só se mexem ao tocar.</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
        {CENAS.map((c) => {
          const on = c.id === tipo;
          return (
            <Pressable key={c.id} onPress={() => { tap('select'); setTipo(c.id); }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Fundo animado ${c.nome}. ${c.nota}`}
              style={({ pressed }) => ({ gap: 6, alignItems: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
              <View style={{ padding: 3, borderRadius: 18, borderWidth: 2, borderColor: on ? theme.accent : 'transparent' }}>
                <CenaMini cena={{ ...cena, tipo: c.id }} largura={76} />
              </View>
              <T size={12} weight={on ? '700' : '500'}>{c.nome}</T>
            </Pressable>
          );
        })}
      </ScrollView>
      <T size={13} muted>{info.nota}</T>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <View onTouchStart={toquePrevia(0)} onTouchMove={toquePrevia(1)} onTouchEnd={toquePrevia(2)} onTouchCancel={toquePrevia(2)}
          accessibilityLabel={`Pré-visualização do fundo ${info.nome}`}
          style={{ width: 156, height: 320, borderRadius: 22, overflow: 'hidden', backgroundColor: cena.fundo, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          {FundoAnimadoNativo
            ? <FundoAnimadoNativo activo cena={cenaParaNativo(cena)} pointerEvents="none" style={StyleSheet.absoluteFill} />
            : <Image source={{ uri: uriSvgCena(cena, 156, 320) }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
        </View>
        <T size={12} muted>{FundoAnimadoNativo ? 'Toque ou passe o dedo na pré-visualização.' : 'Na web a pré-visualização fica parada.'}</T>
      </View>
      {(tipo === 'pontos' || tipo === 'particulas') && (
        <Chips>{DENSIDADES.map(([v, l]) => <Chip key={l} label={l} active={Math.abs(densidade - v) < 0.1} onPress={() => setDensidade(v)} />)}</Chips>
      )}
      {tipo !== 'pontos' && (
        <Chips>{VELOCIDADES.map(([v, l]) => <Chip key={l} label={l} active={Math.abs(velocidade - v) < 0.1} onPress={() => setVelocidade(v)} />)}</Chips>
      )}
      <T size={14} muted>Fotogramas</T>
      <Chips>{FPS_ROTULO.map(([v, l]) => <Chip key={v} label={l} active={fps === v} onPress={() => setFps(v)} />)}</Chips>
      <T size={12} muted>{fps === 60 ? 'Mais suave e gasta mais bateria enquanto mexe.' : fps === 15 ? 'O mais poupado.' : 'Equilíbrio entre suavidade e bateria.'}</T>
      <Chips>
        <Chip label="Reage ao toque" active={toque} onPress={() => setToque(true)} />
        <Chip label="Só animado" active={!toque} onPress={() => setToque(false)} />
      </Chips>
      {android && nativo && (
        <Chips>
          <Chip label="Fundo do Android" active={!soLocal} onPress={() => setSoLocal(false)} />
          <Chip label="Só no NOTHING" active={soLocal} onPress={() => setSoLocal(true)} />
        </Chips>
      )}
      {activo && <T size={12} muted>O fundo animado do FDAIE está activo no Android. Aplicar só muda a cena.</T>}
      <Button kind="accent" label={busy ? 'A aplicar' : 'Aplicar fundo animado'} disabled={busy} onPress={() => { aplicar().catch(() => {}); }} />
      {msg && <T size={13} accessibilityLiveRegion="polite">{msg}</T>}
    </>
  );
}
