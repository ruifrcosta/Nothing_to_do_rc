import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, PanResponder, Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { ThemePreview, useTheme } from '@nothing/core/theme';
import type { Modo, Tema } from '@nothing/core/temas/modelo';
import { paletaDe } from '@nothing/core/temas/tokens';
import type { Rascunho, WidgetRascunho } from '@nothing/core/personalizar';
import { receitaDoTema, type Receita } from '@nothing/core/fundos/modelo';
import { cenaDoTema, cenaParaNativo, uriSvgCena } from '@nothing/core/fundos/animado';
import { miniatura, miniaturaSvg } from '@nothing/core/fundos/aplicar';
import { getModules } from '@nothing/core/registry';
import { FundoAnimadoNativo, PontoFundos } from '@nothing/native/fundos';
import { HairIcon, hasHairline } from '@nothing/ui/hairline';
import { iconPlate } from '@nothing/ui/themedIcons';
import { Etiqueta, Marca, Numeral } from '@nothing/ui/assinatura';
import { TresBarras, usaMarca } from '@nothing/ui/marca';
import { Dot, T, tap } from '@nothing/ui/kit';
import { SPRING, isReduced } from '@nothing/ui/motion';
import { WidgetView } from '../home/widgets';
import { getWidgetDef, type Placed } from '../home/widgetRegistry';
import { resolve, type Box } from '../home/ecra/grelha';
import { bentoSpan } from '../home/ecra/disposicoes';
import { ListaPreview, nomesParaPreview } from '../home/ecra/listaUi';
import { imagemDeTema } from './estado';
import { tLauncher } from '../i18n';
import { formatDate } from '@nothing/core/i18n';

/*
 * Pré-visualização do Personalizar: o ecrã inicial e o bloqueio desenhados ao tamanho real do telefone, com as
 * peças verdadeiras (relógio, widgets com dados, ícones, barra FDAIE) no tema do rascunho, e reduzidos para caber.
 * Tocar numa zona abre o separador dela; no separador Widgets, os widgets arrastam-se para mudar de lugar.
 */

export type Zona = 'letra' | 'fundo' | 'icones' | 'widgets' | 'disposicao' | 'cores';

const ICONES_DOCA = ['assistant', 'chat', 'audio', 'calendar', 'notes', 'browser', 'camera', 'mail'];

const agoraTexto = () => {
  const d = new Date();
  return { hh: String(d.getHours()).padStart(2, '0'), mm: String(d.getMinutes()).padStart(2, '0'), data: formatDate(d, { weekday: 'long', day: 'numeric', month: 'long' }) };
};
const maiuscula = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/* ---------------------------------------------------------------- fundo */

function useImagemReceita(r: Receita | null, largura: number): string | null {
  const web = Platform.OS === 'web';
  const svg = useMemo(() => (web && r ? miniaturaSvg(r) : null), [r, web]);
  const [png, setPng] = useState<string | null>(null);
  useEffect(() => {
    if (web || !r) return;
    let vivo = true;
    miniatura(r, largura).then((u) => { if (vivo && !u.startsWith('data:')) setPng(u); }).catch(() => {});
    return () => { vivo = false; };
  }, [r, largura, web]);
  return svg ?? png;
}

export const FundoPrevia = React.memo(function FundoPrevia({ r, tema, modo, w, h, lado }: { r: Rascunho; tema: Tema; modo: Modo; w: number; h: number; lado: 'inicio' | 'bloqueio' }) {
  const pal = paletaDe(tema, modo);
  const f = r.fundo;
  const mostra = f.alvo === 'both' || (lado === 'inicio' ? f.alvo === 'home' : f.alvo === 'lock');
  const receita = useMemo(() => (mostra && f.tipo === 'gerado' ? receitaDoTema(pal, modo, f.gerado.tipo, { densidade: f.gerado.densidade, grao: f.gerado.grao, semente: f.gerado.semente }) : null),
    [mostra, f.tipo, f.gerado, pal, modo]);
  const cena = useMemo(() => (mostra && f.tipo === 'animado' ? cenaDoTema(pal, modo, f.animado.tipo, { densidade: f.animado.densidade, velocidade: f.animado.velocidade, fps: f.animado.fps, toque: f.animado.toque }) : null),
    [mostra, f.tipo, f.animado, pal, modo]);
  const img = useImagemReceita(receita, Math.round(w / 2));
  let corpo: React.ReactNode = null;
  if (receita && img) corpo = <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} accessibilityIgnoresInvertColors />;
  else if (cena) corpo = FundoAnimadoNativo
    ? <FundoAnimadoNativo activo cena={cenaParaNativo(cena)} pointerEvents="none" style={StyleSheet.absoluteFill} />
    : <Image source={{ uri: uriSvgCena(cena, Math.round(w), Math.round(h)) }} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} />;
  else if (mostra && f.tipo === 'imagem' && f.imagem.uri) {
    const asset = imagemDeTema(f.imagem.uri);
    corpo = (
      <>
        <Image source={asset ? asset.wallpaper : { uri: f.imagem.uri }} blurRadius={f.imagem.desfocar ? 12 : 0} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} accessibilityIgnoresInvertColors />
        {f.imagem.escurecer > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${f.imagem.escurecer})` }]} />}
      </>
    );
  }
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: receita?.fundo ?? cena?.fundo ?? pal.bg }]}>{corpo}</View>;
});

/* ---------------------------------------------------------------- ícone */

export const IconePrevia = React.memo(function IconePrevia({ id, tamanho, forma, nome, tamanhoNome = 12 }: { id: string; tamanho: number; forma: string; nome?: string | null; tamanhoNome?: number }) {
  const { theme } = useTheme();
  const pl = iconPlate(forma as any, tamanho);
  return (
    <View style={{ alignItems: 'center', gap: 8, width: Math.max(tamanho, 64) }}>
      <View style={{ width: tamanho, height: tamanho, borderRadius: pl.radius, backgroundColor: pl.bare ? 'transparent' : theme.card, borderWidth: pl.bare ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
        <HairIcon id={id} size={tamanho * 0.56 * pl.glyphScale} color={theme.ink} accent={theme.accent} autoPlay={false} />
      </View>
      {!!nome && <T size={tamanhoNome} numberOfLines={1} style={{ maxWidth: Math.max(tamanho, 64) + 8, textAlign: 'center' }}>{nome}</T>}
    </View>
  );
});

const TAMANHO_ICONE: Record<string, number> = { mini: 40, pequeno: 48, medio: 56, grande: 64, enorme: 72 };
const TAMANHO_NOME: Record<string, number> = { pequeno: 11, medio: 12, grande: 14 };

/* ---------------------------------------------------------------- moldura */

/** Barra de estado falsa, para o ecrã parecer o do telefone. */
function BarraEstado() {
  const { theme } = useTheme();
  const a = agoraTexto();
  return (
    <View style={{ height: 36, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={{ color: theme.ink, fontSize: 13, fontWeight: '600' }}>{`${a.hh}:${a.mm}`}</Text>
      <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 4, height: 6 + i * 3, borderRadius: 1, backgroundColor: theme.ink }} />)}
        <View style={{ width: 22, height: 11, borderRadius: 3, borderWidth: 1, borderColor: theme.ink, padding: 1 }}><View style={{ flex: 0.7, backgroundColor: theme.ink, borderRadius: 1 }} /></View>
      </View>
    </View>
  );
}

function BarraFdaie({ flutuante }: { flutuante?: boolean }) {
  const { theme } = useTheme();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 52, borderRadius: 26, paddingHorizontal: 16, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line },
      flutuante ? { shadowColor: theme.ink, shadowOpacity: 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8 } : null]}>
      <Marca size={14} />
      <T muted size={15} style={{ flex: 1 }}>{tLauncher('personalizar_previa.pedir_ao_fdaie')}</T>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: theme.ink }} />
    </View>
  );
}

/* ---------------------------------------------------------------- widgets arrastáveis */

type CaixaProps = {
  box: Box; cell: number; gap: number; raio: number; editar: boolean; escolhido: boolean; escala: number;
  onEscolher: (id: string) => void; onLargar: (id: string, x: number, y: number) => void;
};

/** Um widget na pré-visualização; no separador Widgets toca-se para escolher e arrasta-se para mudar de lugar. */
function Caixa({ box, cell, gap, raio, editar, escolhido, escala, onEscolher, onLargar }: CaixaProps) {
  const { theme } = useTheme();
  const pos = useRef(new Animated.ValueXY()).current;
  const [aArrastar, setAArrastar] = useState(false);
  const left = box.x * (cell + gap), top = box.y * (cell + gap);
  const width = box.w * cell + (box.w - 1) * gap, height = box.h * cell + (box.h - 1) * gap;
  const geo = useRef({ left, top, width, height, escala, id: box.item.id });
  geo.current = { left, top, width, height, escala, id: box.item.id };
  // Ao mudar de lugar, a caixa parte de onde estava e chega ao lugar novo com uma mola.
  const antes = useRef({ left, top });
  useEffect(() => {
    const dx = antes.current.left - left, dy = antes.current.top - top;
    antes.current = { left, top };
    if ((dx || dy) && !isReduced()) {
      pos.setValue({ x: dx, y: dy });
      Animated.spring(pos, { toValue: { x: 0, y: 0 }, ...SPRING.ui, useNativeDriver: true }).start();
    }
  }, [left, top, pos]);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => editar,
    onMoveShouldSetPanResponder: (_e, g) => editar && (Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4),
    onPanResponderGrant: () => { onEscolher(geo.current.id); },
    onPanResponderMove: (_e, g) => {
      if (!aArrastar && (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6)) { setAArrastar(true); tap('light'); }
      pos.setValue({ x: g.dx / geo.current.escala, y: g.dy / geo.current.escala });
    },
    onPanResponderRelease: (_e, g) => {
      setAArrastar(false);
      const { left: l, top: t, width: w, height: h, escala: s, id } = geo.current;
      if (Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6) { pos.setValue({ x: 0, y: 0 }); return; }
      // O lugar novo parte da posição largada; o efeito acima leva a caixa até lá.
      antes.current = { left: l + g.dx / s, top: t + g.dy / s };
      pos.setValue({ x: 0, y: 0 });
      onLargar(id, l + g.dx / s + w / 2, t + g.dy / s + h / 2);
      // Se o lugar não mudar, volta com uma mola.
      requestAnimationFrame(() => {
        const dx = antes.current.left - geo.current.left, dy = antes.current.top - geo.current.top;
        antes.current = { left: geo.current.left, top: geo.current.top };
        if (dx || dy) { pos.setValue({ x: dx, y: dy }); Animated.spring(pos, { toValue: { x: 0, y: 0 }, ...SPRING.ui, useNativeDriver: true }).start(); }
      });
    },
    onPanResponderTerminate: () => { setAArrastar(false); Animated.spring(pos, { toValue: { x: 0, y: 0 }, ...SPRING.ui, useNativeDriver: true }).start(); },
  }), [editar, onEscolher, onLargar, pos, aArrastar]);
  return (
    <Animated.View {...(editar ? pan.panHandlers : {})} style={{ position: 'absolute', left, top, width, height, zIndex: aArrastar ? 10 : 1, transform: [...pos.getTranslateTransform(), { scale: aArrastar ? 1.04 : 1 }] }}>
      <View pointerEvents="none">
        <WidgetView type={box.item.type} w={box.w} h={box.h} width={width} height={height} opts={box.item.opts} preview radius={raio || undefined} />
      </View>
      {editar && escolhido && <View pointerEvents="none" style={{ position: 'absolute', top: -5, left: -5, right: -5, bottom: -5, borderRadius: (raio || theme.r.l) + 5, borderWidth: 3, borderColor: theme.accent }} />}
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- ecrã inicial */

type InicioProps = {
  r: Rascunho; W: number; H: number; escala: number; pagina: number;
  editarWidgets: boolean; escolhido: string | null; onEscolher: (id: string | null) => void; onMover: (id: string, para: string) => void; onZona: (z: Zona) => void;
};

function caixasDe(r: Rascunho, cols: number, pagina: number): Box[] {
  const page = (r.paginas[pagina] ?? r.paginas[0] ?? []).filter((w) => getWidgetDef(w.type)) as Placed[];
  if (r.inicio.style === 'mosaico') return resolve(page.map((p, i) => { const [w, h] = bentoSpan(i); return { ...p, w: Math.min(w, cols), h }; }), cols);
  if (r.inicio.style === 'foco') return resolve(page.slice(0, 1).map((p) => ({ ...p, w: cols, h: Math.max(3, p.h ?? 3) })), cols);
  return resolve(page, cols);
}

const InicioPrevia = React.memo(function InicioPrevia({ r, W, H, escala, pagina, editarWidgets, escolhido, onEscolher, onMover, onZona }: InicioProps) {
  const { theme } = useTheme();
  const a = agoraTexto();
  const ini = r.inicio;
  const margem = ini.margin;
  const cols = ini.homeCols || 4;
  const gap = 12;
  const cell = (W - margem * 2 - gap * (cols - 1)) / cols;
  const caixas = useMemo(() => caixasDe(r, cols, pagina), [r, cols, pagina]);
  const linhas = caixas.reduce((m, b) => Math.max(m, b.y + b.h), 0);
  const icone = TAMANHO_ICONE[ini.iconSize] ?? 56;
  const nomeTam = TAMANHO_NOME[ini.labelSize] ?? 12;
  const modulos = useMemo(() => getModules().filter((m) => hasHairline(m.id)), []);
  const doca = useMemo(() => ICONES_DOCA.filter((id) => hasHairline(id)).slice(0, ini.dockCount), [ini.dockCount]);
  const grande = ini.style === 'minimal' || ini.clockPos === 'centro';
  const relogio = ini.clockPos === 'escondido' ? null : (
    <Pressable onPress={() => onZona('letra')} accessibilityRole="button" accessibilityLabel={tLauncher('personalizar_previa.relogio_data_tocar_mudar')}
      style={{ alignItems: ini.clockPos === 'centro' ? 'center' : 'flex-start', paddingVertical: ini.clockPos === 'centro' ? 18 : 4, flexDirection: ini.clockPos === 'lado' ? 'row' : 'column', gap: ini.clockPos === 'lado' ? 14 : 2 }}>
      <Numeral hh={a.hh} mm={a.mm} size={grande ? 112 : ini.clockPos === 'lado' ? 56 : 76} />
      <Etiqueta size={12} upper={false} style={{ marginTop: 4 }}>{maiuscula(a.data)}</Etiqueta>
    </Pressable>
  );
  const cabeca = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Marca size={12} /><Etiqueta size={12} color={theme.ink} style={{ letterSpacing: 3 }}>FDAIE</Etiqueta>{usaMarca(theme) && <TresBarras altura={9} />}</View>
      <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: i === 2 ? theme.accent : theme.ink }} />)}</View>
    </View>
  );
  const barra = (pos: 'topo' | 'fundo') => (ini.barPos === pos ? <Pressable onPress={() => onZona('disposicao')} accessibilityRole="button" accessibilityLabel={tLauncher('personalizar_previa.barra_fdaie_tocar_mudar')}><BarraFdaie /></Pressable> : null);

  let corpo: React.ReactNode;
  if (ini.style === 'lista') corpo = <ListaPreview items={nomesParaPreview(['assistant', 'chat', 'calendar', 'audio', 'notes', 'tasks', 'browser', 'mail'])} width={W - margem * 2} />;
  else if (ini.style === 'minimal') corpo = (
    <View style={{ gap: 8 }}>{modulos.slice(0, 7).map((m) => <Dot key={m.id} size={30} numberOfLines={1}>{m.title}</Dot>)}<T muted>{tLauncher('personalizar_previa.todas_apps')}</T></View>
  );
  else if (ini.style === 'grelha' || ini.style === 'inteligente' || ini.style === 'paginas') corpo = (
    <Pressable onPress={() => onZona('icones')} accessibilityRole="button" accessibilityLabel={tLauncher('personalizar_previa.icones_apps_tocar_mudar')} style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 }}>
      {modulos.slice(0, cols * 4).map((m) => <View key={m.id} style={{ width: (W - margem * 2) / cols, alignItems: 'center' }}><IconePrevia id={m.id} tamanho={icone} forma={r.icones.forma} nome={ini.labels ? m.title : null} tamanhoNome={nomeTam} /></View>)}
    </Pressable>
  );
  else corpo = (
    <Pressable disabled={editarWidgets} onPress={() => onZona('widgets')} accessible={!editarWidgets} accessibilityRole="button" accessibilityLabel={tLauncher('personalizar_previa.widgets_tocar_mudar_widgets')}
      style={{ height: Math.max(cell, linhas * cell + Math.max(0, linhas - 1) * gap) }}>
      {caixas.map((b) => (
        <Caixa key={b.item.id} box={b} cell={cell} gap={gap} raio={ini.widgetRadius} editar={editarWidgets} escolhido={escolhido === b.item.id} escala={escala}
          onEscolher={onEscolher} onLargar={(id, x, y) => {
            // Lugar mais perto do centro largado, na ordem actual dos widgets.
            let melhor = 0, d = Infinity;
            caixas.forEach((c, i) => {
              const cx = c.x * (cell + gap) + (c.w * cell + (c.w - 1) * gap) / 2, cy = c.y * (cell + gap) + (c.h * cell + (c.h - 1) * gap) / 2;
              const e = (cx - x) ** 2 + (cy - y) ** 2;
              if (e < d) { d = e; melhor = i; }
            });
            if (caixas[melhor]) onMover(id, caixas[melhor].item.id);
          }} />
      ))}
      {!caixas.length && <View style={{ height: cell, borderRadius: theme.r.l, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}><T muted size={14}>{tLauncher('personalizar_previa.sem_widgets_nesta_pagina')}</T></View>}
    </Pressable>
  );

  const fundoDoca = ini.dockBg === 'nenhum' ? 'transparent' : ini.dockBg === 'vidro' ? (theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.55)') : theme.card;
  const iconesDoca = (vertical: boolean) => (
    <Pressable onPress={() => onZona('icones')} accessibilityRole="button" accessibilityLabel={tLauncher('personalizar_previa.barra_apps_tocar_mudar')}
      style={{ flexDirection: vertical ? 'column' : 'row', gap: vertical ? 14 : 10, padding: ini.dockBg === 'nenhum' ? 0 : 10, borderRadius: 40, backgroundColor: fundoDoca, alignItems: 'center' }}>
      {doca.map((id) => <IconePrevia key={id} id={id} tamanho={Math.min(icone, 54)} forma={r.icones.forma} />)}
      <View style={{ width: Math.min(icone, 54), height: Math.min(icone, 54), borderRadius: Math.min(icone, 54) / 2, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: i === 2 ? 10 : 16, height: 2, borderRadius: 1, backgroundColor: theme.onInvert }} />)}
      </View>
    </Pressable>
  );

  const emBaixo = ini.clockPos === 'fundo' || ini.style === 'periferico';
  return (
    <View style={{ width: W, height: H }}>
      <BarraEstado />
      <View style={{ flex: 1, paddingHorizontal: margem, paddingBottom: 128, gap: 16, justifyContent: emBaixo ? 'flex-end' : 'flex-start' }}>
        {!emBaixo && cabeca}
        {!emBaixo && relogio}
        {barra('topo')}
        {corpo}
        {barra('fundo')}
        {emBaixo && relogio}
        {emBaixo && cabeca}
      </View>
      {ini.barPos === 'flutuante' && <View style={{ position: 'absolute', left: margem, right: margem, bottom: ini.dockPos === 'fundo' ? 118 : 36 }}><BarraFdaie flutuante /></View>}
      {ini.dockPos === 'fundo' && <View style={{ position: 'absolute', left: 0, right: 0, bottom: 28, alignItems: 'center' }}>{iconesDoca(false)}</View>}
      {ini.dockPos === 'lado' && <View style={{ position: 'absolute', right: 10, top: H * 0.28 }}>{iconesDoca(true)}</View>}
      {ini.dockPos === 'escondida' && <View style={{ position: 'absolute', left: W / 2 - 24, bottom: 18, width: 48, height: 5, borderRadius: 3, backgroundColor: theme.line }} />}
    </View>
  );
});

/* ---------------------------------------------------------------- bloqueio */

const BloqueioPrevia = React.memo(function BloqueioPrevia({ r, W, H, onZona }: { r: Rascunho; W: number; H: number; onZona: (z: Zona) => void }) {
  const { theme } = useTheme();
  const a = agoraTexto();
  const est = r.bloqueio.estilo;
  const hoje = new Date();
  const dia = hoje.getDate();
  const cartao = { padding: 16, borderRadius: theme.r.l, backgroundColor: est === 'foto' ? 'rgba(0,0,0,0.28)' : theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, gap: 4 } as const;
  let extra: React.ReactNode = null;
  if (est === 'semana') {
    const d = (hoje.getDay() + 6) % 7;
    extra = (
      <View style={{ gap: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((l, i) => (
          <View key={i} style={{ alignItems: 'center', gap: 8 }}><Etiqueta size={11}>{l}</Etiqueta><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i === d ? theme.accent : theme.line }} /></View>
        ))}</View>
        {[[tLauncher('personalizar_previa.agenda'), tLauncher('personalizar_previa.sem_eventos_ate_noite')], [tLauncher('personalizar_previa.tempo'), tLauncher('personalizar_previa.luanda_27_graus')], [tLauncher('personalizar_previa.frase_dia'), tLauncher('personalizar_previa.pouco_bem_feito')]].map(([t, s]) => (
          <View key={t} style={cartao}><Etiqueta size={10}>{t}</Etiqueta><T size={15} weight="600">{s}</T></View>
        ))}
      </View>
    );
  } else if (est === 'data') extra = <Dot size={150} style={{ color: theme.accent, textAlign: 'center' }}>{String(dia)}</Dot>;
  else if (est === 'grelha') extra = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', paddingHorizontal: 20 }}>
      {Array.from({ length: 35 }).map((_, i) => <View key={i} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: i + 1 === dia ? theme.accent : i < 31 ? theme.ink : 'transparent', opacity: i + 1 < dia ? 0.35 : 1 }} />)}
    </View>
  );
  else if (est === 'anel') extra = (
    <View style={{ alignItems: 'center', justifyContent: 'center', height: 220 }}>
      {[200, 150, 100].map((s, i) => <View key={s} style={{ position: 'absolute', width: s, height: s, borderRadius: s / 2, borderWidth: 3, borderColor: i === 1 ? theme.accent : theme.line }} />)}
      <Etiqueta size={12}>{String(hoje.getFullYear())}</Etiqueta>
    </View>
  );
  else if (est === 'linha') extra = (
    <View style={{ height: 60, justifyContent: 'center' }}>
      <View style={{ height: 1, backgroundColor: theme.line }} />
      {Array.from({ length: 13 }).map((_, i) => <View key={i} style={{ position: 'absolute', left: `${(i / 12) * 100}%`, width: 1, height: i % 3 ? 8 : 16, backgroundColor: theme.muted }} />)}
      <View style={{ position: 'absolute', left: `${(hoje.getHours() / 24) * 100}%`, width: 3, height: 28, borderRadius: 2, backgroundColor: theme.accent }} />
    </View>
  );
  else if (est === 'minimo') extra = <View style={{ alignItems: 'center', gap: 16, marginTop: 40 }}><View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: theme.accent }} /><T size={18}>{tLauncher('personalizar_previa.pouco_bem_feito')}</T></View>;
  else if (est === 'papel') extra = <View style={{ gap: 16, marginTop: 12 }}>{Array.from({ length: 6 }).map((_, i) => <View key={i} style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.line }} />)}</View>;
  else if (est === 'foto') extra = <View style={{ gap: 12, marginTop: 'auto' as any }}>{[[tLauncher('personalizar_previa.agenda'), tLauncher('personalizar_previa.sem_eventos')], [tLauncher('personalizar_previa.musica'), tLauncher('personalizar_previa.nada_tocar')]].map(([t, s]) => <View key={t} style={cartao}><Etiqueta size={10}>{t}</Etiqueta><T size={15} weight="600">{s}</T></View>)}</View>;
  return (
    <Pressable onPress={() => onZona('fundo')} accessible={false} style={{ width: W, height: H }}>
      <BarraEstado />
      <View style={{ flex: 1, paddingHorizontal: 28, paddingTop: 40, gap: 24 }}>
        <Pressable onPress={() => onZona('letra')} accessibilityRole="button" accessibilityLabel={tLauncher('personalizar_previa.relogio_bloqueio_tocar_mudar')} style={{ alignItems: 'center', gap: 8 }}>
          <Etiqueta size={13} upper={false}>{maiuscula(a.data)}</Etiqueta>
          <Numeral hh={a.hh} mm={a.mm} size={104} />
        </Pressable>
        {extra}
      </View>
      <View style={{ position: 'absolute', left: 32, right: 32, bottom: 40, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        {[0, 1].map((i) => <View key={i} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)' }} />)}
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 14, alignItems: 'center' }}><T size={12} muted>{tLauncher('personalizar_previa.deslize_desbloquear')}</T></View>
    </Pressable>
  );
});

/* ---------------------------------------------------------------- moldura reduzida */

export type PreviaProps = {
  r: Rascunho; tema: Tema; modo: Modo; lado: 'inicio' | 'bloqueio';
  /** Tamanho real do ecrã do telefone e tamanho desenhado. */
  W: number; H: number; largura: number;
  editarWidgets?: boolean; escolhido?: string | null; pagina?: number;
  onEscolher?: (id: string | null) => void; onMover?: (id: string, para: string) => void; onZona?: (z: Zona) => void;
};

const nada = () => {};

/** Ecrã reduzido: desenhado ao tamanho real e encolhido com uma transformação, para as peças serem as verdadeiras. */
export const EcraPrevia = React.memo(function EcraPrevia({ r, tema, modo, lado, W, H, largura, editarWidgets = false, escolhido = null, pagina = 0, onEscolher = nada, onMover = nada, onZona = nada }: PreviaProps) {
  const s = largura / W;
  const altura = H * s;
  const animado = r.fundo.tipo === 'animado' && !!FundoAnimadoNativo;
  const toque = (fase: number) => (e: GestureResponderEvent) => {
    if (!animado) return;
    const t = e.nativeEvent.touches?.[0] ?? e.nativeEvent;
    try { PontoFundos?.cenaToque?.(t.pageX, t.pageY, fase); } catch {}
  };
  return (
    <ThemePreview tema={tema} mode={modo} letra={r.letra}>
      <View onTouchStart={toque(0)} onTouchMove={toque(1)} onTouchEnd={toque(2)} onTouchCancel={toque(2)}
        accessibilityLabel={lado === 'inicio' ? tLauncher('personalizar_previa.pre_visualizacao_ecra_inicial') : tLauncher('personalizar_previa.pre_visualizacao_ecra_bloqueio')}
        style={{ width: largura, height: altura, borderRadius: 34 * s + 6, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: paletaDe(tema, modo).line }}>
        <FundoPrevia r={r} tema={tema} modo={modo} w={largura} h={altura} lado={lado} />
        <View style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transform: [{ translateX: -(W - largura) / 2 }, { translateY: -(H - altura) / 2 }, { scale: s }] }}>
          {lado === 'inicio'
            ? <InicioPrevia r={r} W={W} H={H} escala={s} pagina={pagina} editarWidgets={editarWidgets} escolhido={escolhido} onEscolher={onEscolher} onMover={onMover} onZona={onZona} />
            : <BloqueioPrevia r={r} W={W} H={H} onZona={onZona} />}
        </View>
      </View>
    </ThemePreview>
  );
});

/** Mover um widget para outro lugar na ordem da página (a grelha arruma pela ordem). */
export function moverWidget(paginas: WidgetRascunho[][], pagina: number, id: string, paraId: string): WidgetRascunho[][] {
  const p = [...(paginas[pagina] ?? [])];
  const de = p.findIndex((w) => w.id === id);
  const para = p.findIndex((w) => w.id === paraId);
  if (de < 0 || para < 0 || de === para) return paginas;
  const [w] = p.splice(de, 1);
  p.splice(para, 0, w);
  return paginas.map((x, i) => (i === pagina ? p : x));
}
