import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ponto } from '@nothing/native';
import { useTheme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { getModule } from '@nothing/core/registry';
import { Sheet, T, tap, Switch } from '@nothing/ui/componentes';
import { Cursor, Etiqueta, Numeral } from '@nothing/ui/assinatura';
import { useMotionQuality } from '@nothing/ui/motion';
import { capitalise } from '@nothing/services/dados/format';
import { IconFace, type MenuTarget } from '../../launcherUi';
import { usePages, WidgetView } from '../widgets';
import { getWidgetDef } from '../widgetRegistry';
import { useTick } from './base';
import {
  LETRAS, favoritasIniciais, favoritasValidas, gestoLinha, juntarFavorita, letraNaPosicao, letrasComApps, onda, pacoteDe,
  reporFavorita, resumoNotificacoes, seccaoMaisProxima, seccoes, tirarFavorita, type Desfazer, type NotifResumo,
} from './lista';
import { tLauncher } from '../../i18n';
import { formatDate } from '@nothing/core/i18n';

/*
 * Modo Lista do ecrã inicial (identidade FDAIE, docs/os/IDENTIDADE-FDAIE.md). Favoritas numa lista vertical em
 * letra grande, índice alfabético na beira com efeito de onda e vibração, pontos e pré-visualização das
 * notificações, relógio limpo, um widget opcional e gestos nas linhas com Desfazer.
 */

export type ListaItem = { key: string; label: string; glyph?: string; image?: string | null; open: () => void; menu: MenuTarget };
type Props = { items: ListaItem[]; suggested: ListaItem[]; onMenu: (m: MenuTarget) => void; onEdit: () => void; openDrawer: () => void };

type Opcoes = { icones: boolean; widget: boolean; notificacoes: boolean };
const OPCOES_ORIGEM: Opcoes = { icones: false, widget: false, notificacoes: true };

const hh = (d: Date) => String(d.getHours()).padStart(2, '0');
const mm = (d: Date) => String(d.getMinutes()).padStart(2, '0');

/** Notificações por app, lidas do acesso às notificações do NOTHING (só no Android, com o acesso dado). */
function useResumoNotificacoes(on: boolean): Record<string, NotifResumo> {
  const [r, setR] = useState<Record<string, NotifResumo>>({});
  useEffect(() => {
    if (!on || Platform.OS !== 'android' || !Ponto) return;
    const ler = () => { try { setR(resumoNotificacoes(Ponto?.notifications?.() ?? [])); } catch { setR({}); } };
    ler();
    const id = setInterval(ler, 5000);
    return () => clearInterval(id);
  }, [on]);
  return r;
}

/** Uma linha da lista: nome grande, ponto de notificação, pré-visualização e gestos. */
function Linha({ it, icones, notif, onMenu, onTirar, largura, size }: { it: ListaItem; icones: boolean; notif?: NotifResumo; onMenu: () => void; onTirar?: () => void; largura: number; size: number }) {
  const { theme } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.8,
    onPanResponderMove: (_, g) => x.setValue(Math.max(-140, Math.min(140, g.dx))),
    onPanResponderRelease: (_, g) => {
      const gesto = gestoLinha(g.dx, g.dy, largura);
      Animated.spring(x, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
      if (gesto === 'atalhos') { tap('select'); onMenu(); }
      if (gesto === 'tirar' && onTirar) { tap('warn'); onTirar(); }
    },
    onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
  })).current;
  const moduleId = it.key.startsWith('m:') ? it.key.slice(2) : undefined;
  return (
    <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }] }}>
      <Pressable onPress={() => { tap('light'); it.open(); }} onLongPress={() => { tap('warn'); onMenu(); }} delayLongPress={380}
        accessibilityRole="button" accessibilityLabel={`${it.label}${notif ? `, ${notif.n} ${notif.n === 1 ? tLauncher('ecra_lista.notificacao') : tLauncher('ecra_lista.notificacoes')}` : ''}`}
        accessibilityHint={tLauncher('ecra_lista.deslize_direita_atalhos_esquerda')}
        style={({ pressed }) => ({ paddingVertical: size * 0.22, opacity: pressed ? 0.5 : 1, flexDirection: 'row', alignItems: 'center', gap: 16 })}>
        {icones && <IconFace size={Math.round(size * 0.82)} image={it.image} glyph={it.glyph} label={it.label} moduleId={moduleId} />}
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: theme.numeral ?? theme.font, fontSize: size, lineHeight: Math.round(size * 1.18), letterSpacing: -size * 0.02, color: theme.ink }}>{it.label}</Text>
            {notif && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent, marginTop: 4 }} />}
          </View>
          {notif?.texto ? <T size={13} muted numberOfLines={1} style={{ marginTop: 1 }}>{notif.texto}</T> : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

export function ListaHome({ items, suggested, onMenu, onEdit, openDrawer }: Props) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const motion = useMotionQuality();
  const now = useTick(60000);
  const pages = usePages();
  const [opc, setOpc] = useState<Opcoes>(OPCOES_ORIGEM);
  const [favs, setFavs] = useState<string[] | null>(null);
  const [desfazer, setDesfazer] = useState<{ d: Desfazer; label: string } | null>(null);
  const [opcoesAbertas, setOpcoesAbertas] = useState(false);
  const [todas, setTodas] = useState(false);
  const [activo, setActivo] = useState<number | null>(null);
  const scroll = useRef<any>(null);
  const offsets = useRef<Record<string, number>>({});
  const indexH = useRef(1);
  const indexTop = useRef(0);
  const ultimo = useRef<string | null>(null);
  const notifs = useResumoNotificacoes(opc.notificacoes);

  useEffect(() => {
    load<Partial<Opcoes>>('lista:opcoes', {}).then((o) => setOpc({ ...OPCOES_ORIGEM, ...(o ?? {}) })).catch(() => {});
    load<string[] | null>('lista:favoritas', null).then((f) => setFavs(Array.isArray(f) ? f : null)).catch(() => setFavs(null));
  }, []);
  const porChave = useMemo(() => new Map(items.map((i) => [i.key, i])), [items]);
  const lista = useMemo(() => {
    const keys = favs ?? favoritasIniciais(suggested.map((s) => s.key), items.map((i) => i.key));
    return favoritasValidas(keys, new Set(porChave.keys())).map((k) => porChave.get(k)!).filter(Boolean);
  }, [favs, suggested, items, porChave]);
  const secs = useMemo(() => seccoes(items, (i) => i.label), [items]);
  const comApps = useMemo(() => letrasComApps(items, (i) => i.label), [items]);
  const guardarFavs = (f: string[]) => { setFavs(f); save('lista:favoritas', f).catch(() => {}); };
  const mudarOpc = (p: Partial<Opcoes>) => { const n = { ...opc, ...p }; setOpc(n); save('lista:opcoes', n).catch(() => {}); };

  const tirar = (it: ListaItem) => {
    const { favs: f, desfazer: d } = tirarFavorita(lista.map((x) => x.key), it.key);
    guardarFavs(f);
    if (d) setDesfazer({ d, label: it.label });
  };
  useEffect(() => { if (!desfazer) return; const id = setTimeout(() => setDesfazer(null), 6000); return () => clearTimeout(id); }, [desfazer]);

  // Índice alfabético: tocar ou arrastar abre a lista de todas as apps na letra, com vibração a cada letra nova.
  const irPara = (y: number) => {
    const { indice, letra } = letraNaPosicao(y, indexH.current);
    setActivo(indice);
    if (letra !== ultimo.current) {
      ultimo.current = letra;
      tap('select');
      const i = seccaoMaisProxima(secs, letra);
      const sec = secs[i];
      if (sec) scroll.current?.scrollTo({ y: Math.max(0, (offsets.current[sec.letra] ?? 0) - 8), animated: motion === 'completa' });
    }
  };
  const indice = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    // As letras não recebem toques (pointerEvents none): locationY é medido desde o topo do índice.
    onPanResponderGrant: (e) => { setTodas(true); ultimo.current = null; indexTop.current = e.nativeEvent.pageY - e.nativeEvent.locationY; irPara(e.nativeEvent.locationY); },
    onPanResponderMove: (e) => irPara(e.nativeEvent.pageY - indexTop.current),
    onPanResponderRelease: () => { setActivo(null); ultimo.current = null; },
    onPanResponderTerminate: () => { setActivo(null); ultimo.current = null; },
  })).current;

  const size = width > 600 ? 40 : 32;
  const widget = opc.widget ? (pages[0] ?? []).find((w) => getWidgetDef(w.type)) : undefined;
  const ww = Math.min(width, 720) - 48 - 28;
  const favKeys = new Set(lista.map((x) => x.key));

  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 24, paddingLeft: 24, paddingRight: 52, paddingBottom: insets.bottom + 140, maxWidth: 760, width: '100%', alignSelf: 'center', minHeight: height }}>
        <Pressable onLongPress={() => { tap('warn'); setOpcoesAbertas(true); }} onPress={() => { if (todas) { setTodas(false); scroll.current?.scrollTo({ y: 0, animated: true }); } }} delayLongPress={420}
          accessibilityRole="button" accessibilityLabel={tLauncher('ecra_lista.sao_toque_sem_largar', { now: now.getHours(), now2: now.getMinutes() })} style={{ gap: 4, marginBottom: 28 }}>
          <Numeral hh={hh(now)} mm={mm(now)} size={64} blink />
          <Etiqueta size={12} upper={false}>{capitalise(formatDate(now, { weekday: 'long', day: 'numeric', month: 'long' }))}</Etiqueta>
        </Pressable>
        {widget && !todas && (
          <View style={{ marginBottom: 24 }}>
            <WidgetView type={widget.type} w={4} h={(widget.h ?? 1) >= 2 ? 2 : 1} width={ww} height={(widget.h ?? 1) >= 2 ? ww * 0.48 : ww * 0.24} opts={widget.opts} radius={theme.r.l} />
          </View>
        )}
        {!todas ? (
          <>
            {lista.map((it) => (
              <Linha key={it.key} it={it} icones={opc.icones} size={size} largura={width} notif={pacoteDe(it.key) ? notifs[pacoteDe(it.key)!] : undefined}
                onMenu={() => onMenu(it.menu)} onTirar={() => tirar(it)} />
            ))}
            {lista.length === 0 && <T muted>{tLauncher('ecra_lista.sem_favoritas_use_indice')}</T>}
            <Pressable onPress={() => { tap('light'); setTodas(true); }} onLongPress={openDrawer} accessibilityRole="button" accessibilityLabel={tLauncher('ecra_lista.todas_apps')}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 20, opacity: pressed ? 0.5 : 1 })}>
              <Cursor size={18} />
              <T muted size={15}>{tLauncher('ecra_lista.todas_apps')}</T>
            </Pressable>
          </>
        ) : (
          secs.map((s) => (
            <View key={s.letra} onLayout={(e) => { offsets.current[s.letra] = e.nativeEvent.layout.y; }} style={{ marginBottom: 12 }}>
              <Etiqueta size={12} style={{ marginBottom: 2 }}>{s.letra}</Etiqueta>
              {s.itens.map((it) => (
                <View key={it.key} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Linha it={it} icones={opc.icones} size={Math.round(size * 0.78)} largura={width} notif={pacoteDe(it.key) ? notifs[pacoteDe(it.key)!] : undefined}
                      onMenu={() => onMenu(it.menu)} onTirar={favKeys.has(it.key) ? () => tirar(it) : undefined} />
                  </View>
                  <Pressable onPress={() => { tap('select'); guardarFavs(favKeys.has(it.key) ? lista.map((x) => x.key).filter((k) => k !== it.key) : juntarFavorita(lista.map((x) => x.key), it.key)); }}
                    accessibilityRole="button" accessibilityLabel={favKeys.has(it.key) ? tLauncher('ecra_lista.tirar_favoritas', { itLabel: it.label }) : tLauncher('ecra_lista.juntar_favoritas', { itLabel: it.label })} hitSlop={8}
                    style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                    {favKeys.has(it.key) ? <Cursor size={16} /> : <View style={{ width: 6, height: 6, borderRadius: 3, borderWidth: 1, borderColor: theme.muted }} />}
                  </Pressable>
                </View>
              ))}
            </View>
          ))
        )}
      </ScrollView>

      {/* Índice alfabético na beira direita, com efeito de onda. */}
      <View {...indice.panHandlers} onLayout={(e) => { indexH.current = e.nativeEvent.layout.height; }}
        accessibilityRole="adjustable" accessibilityLabel={tLauncher('ecra_lista.indice_alfabetico_arraste_ir')}
        style={{ position: 'absolute', right: 0, top: insets.top + 96, bottom: insets.bottom + 120, width: 40, paddingRight: 12 }}>
        <View pointerEvents="none" style={{ flex: 1, justifyContent: 'space-between', alignItems: 'flex-end' }}>
        {LETRAS.map((l, i) => {
          const o = onda(i, activo);
          const on = activo === i;
          return (
            <Text key={l} selectable={false} style={{ fontFamily: theme.label ?? theme.font, fontSize: 10.5, lineHeight: 13, color: on ? theme.accent : comApps.has(l) ? theme.ink : theme.line, opacity: comApps.has(l) ? 1 : 0.6,
              transform: [{ translateX: -o.desvio }, { scale: o.escala }] }}>{l}</Text>
          );
        })}
        </View>
      </View>
      {activo !== null && (
        <View pointerEvents="none" style={{ position: 'absolute', right: 72, top: insets.top + 96 + (activo / LETRAS.length) * Math.max(1, indexH.current) - 36, width: 72, height: 72, borderRadius: 36, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: theme.numeral ?? theme.font, fontSize: 34, color: theme.ink }}>{LETRAS[activo]}</Text>
        </View>
      )}

      {desfazer && (
        <View style={{ position: 'absolute', left: 20, right: 20, bottom: insets.bottom + 96, borderRadius: theme.r.pill, backgroundColor: theme.invert, paddingHorizontal: 20, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T size={14} style={{ color: theme.onInvert, flexShrink: 1 }} numberOfLines={1}>{tLauncher('ecra_lista.saiu_favoritas', { desfazerLabel: desfazer.label })}</T>
          <Pressable onPress={() => { tap('success'); guardarFavs(reporFavorita(lista.map((x) => x.key), desfazer.d)); setDesfazer(null); }} accessibilityRole="button" hitSlop={10}>
            <T size={14} weight="700" style={{ color: theme.onInvert }}>{tLauncher('ecra_lista.desfazer')}</T>
          </Pressable>
        </View>
      )}

      <Sheet visible={opcoesAbertas} onClose={() => setOpcoesAbertas(false)}>
        <Etiqueta size={12}>{tLauncher('ecra_lista.lista')}</Etiqueta>
        {([['icones', tLauncher('ecra_lista.icones_pequenos_ao_lado')], ['widget', tLauncher('ecra_lista.widget_topo_primeiro_pagina')], ['notificacoes', tLauncher('ecra_lista.pontos_pre_visualizacao_notificacoes')]] as [keyof Opcoes, string][]).map(([k, l]) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, gap: 12 }}>
            <T size={15} style={{ flex: 1 }}>{l}</T>
            <Switch value={opc[k]} onValueChange={(v) => { mudarOpc({ [k]: v } as Partial<Opcoes>); }} label={l} />
          </View>
        ))}
        <Pressable onPress={() => { setOpcoesAbertas(false); onEdit(); }} accessibilityRole="button" style={{ minHeight: 48, justifyContent: 'center' }}><T size={15}>{tLauncher('ecra_lista.editar_ecra_inicial')}</T></Pressable>
        <T size={12} muted>{tLauncher('ecra_lista.deslize_app_direita_atalhos')}</T>
      </Sheet>
    </View>
  );
}

/** Pré-visualização da Lista com dados reais, para a galeria do ecrã inicial. */
export function ListaPreview({ items, width }: { items: { key: string; label: string }[]; width: number }) {
  const { theme } = useTheme();
  const now = new Date();
  const k = width / 360;
  const nomes = items.slice(0, 6);
  return (
    <View style={{ width, padding: 20 * k, borderRadius: 26, backgroundColor: theme.solid === 'transparent' ? theme.card : theme.solid, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, gap: 8 * k }}>
      <Numeral hh={hh(now)} mm={mm(now)} size={44 * k} />
      <Etiqueta size={11} upper={false} style={{ marginBottom: 12 * k }}>{capitalise(formatDate(now, { weekday: 'long', day: 'numeric', month: 'long' }))}</Etiqueta>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ flex: 1, gap: 4 * k }}>
          {nomes.map((n, i) => (
            <View key={n.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text numberOfLines={1} style={{ fontFamily: theme.numeral ?? theme.font, fontSize: 24 * k, color: theme.ink, flexShrink: 1 }}>{n.label}</Text>
              {i === 1 && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />}
            </View>
          ))}
        </View>
        <View style={{ justifyContent: 'space-between', paddingLeft: 8 }}>
          {['A', 'E', 'J', 'N', 'R', 'V', '#'].map((l) => <Text key={l} style={{ fontSize: 9, color: theme.muted, fontFamily: theme.label ?? theme.font }}>{l}</Text>)}
        </View>
      </View>
    </View>
  );
}

/** Nomes das apps do NOTHING para pré-visualizações fora do ecrã inicial. */
export function nomesParaPreview(ids: string[]): { key: string; label: string }[] {
  return ids.filter((id) => !!getModule(id)).map((id) => ({ key: `m:${id}`, label: getModule(id)!.title }));
}
