import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { paletaDe } from '@nothing/core/temas/tokens';
import { load, save } from '@nothing/core/storage';
import { setWall, useWall } from '@nothing/core/wallpaper';
import {
  TIPOS_FUNDO, destaqueDoFundo, ligacaoDe, normalizarReceita, outraVariacao, receitaDoTema, seguirTema,
  type AlvoFundo, type Ligacao, type Receita, type TipoFundo,
} from '@nothing/core/fundos/modelo';
import { aplicarReceita, miniatura, miniaturaSvg, reaplicarSeMudou } from '@nothing/core/fundos/aplicar';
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

/** Fundo desenhado pelo próprio ecrã inicial (modo local, web, ou quando o Android recusou). */
export function FundoNoInicio() {
  const wall = useWall();
  if (!wall.enabled || !wall.local || !wall.localUri) return null;
  return <Image source={{ uri: wall.localUri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessible={false} accessibilityIgnoresInvertColors />;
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
    </>
  );
}
