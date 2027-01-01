import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { placementFor, setWall, useWall, wallTheme } from '@nothing/core/wallpaper';
import { Ponto } from '@nothing/native';
import { Chip, Chips, Row, SectionTitle, T, tap } from '@nothing/ui/kit';
import { Marca } from '@nothing/ui/assinatura';
import { AmbientesSection, ContrastSection } from '../home/personalise';
import { SystemThemeSettings } from '../systemTheme';

/*
 * O que fica nas Definições depois do Personalizar: a primeira linha das Definições, o redireccionamento das
 * secções antigas (Aparência, Fundo e widgets) e o que não é aspecto do ecrã mas vive perto dele: ambientes que
 * mudam pela hora, cores dos widgets sobre a imagem e as cores do Android.
 */

/** Abre o Personalizar no separador pedido, sem deixar a secção antiga na pilha. */
export function IrPersonalizar({ sep, lado }: { sep: string; lado?: 'inicio' | 'bloqueio' }) {
  const { replace } = useNav();
  useEffect(() => { replace('ponto', 'index', { sep, ...(lado ? { lado } : {}) }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Primeira linha das Definições: entrada única para o aspecto do FDAIE. */
export function LinhaPersonalizar() {
  const { theme, tema } = useTheme();
  const { go } = useNav();
  return (
    <Pressable onPress={() => { tap('light'); go('ponto'); }} accessibilityRole="button" accessibilityLabel="Personalizar" accessibilityHint="Estilo, cores, letra, fundo, ícones, widgets e disposição"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderRadius: theme.rad(22), backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <View style={{ width: 44, height: 72, borderRadius: 10, backgroundColor: theme.solid, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, padding: 8, gap: 4 }}>
        <Marca size={8} />
        <View style={{ height: 8, width: 24, borderRadius: 2, backgroundColor: theme.ink }} />
        <View style={{ flex: 1, borderRadius: 4, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} />
        <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={17} weight="700">Personalizar</T>
        <T size={13} muted>{`${tema.nome}. Estilo, cores, letra, fundo, ícones, widgets e disposição, com pré-visualização.`}</T>
      </View>
    </Pressable>
  );
}

/** Ambientes, widgets sobre a imagem e cores do Android. */
export function AmbientesSettings() {
  const { theme } = useTheme();
  const { go } = useNav();
  const wall = useWall();
  const imagem = wall.enabled && (wall.source === 'imagem' || wall.source === 'sistema');
  const patch = imagem ? wallTheme(theme, wall) : null;
  const a = wall.analysis;
  return (
    <>
      <Row title="Abrir o Personalizar" subtitle="Estilo, cores, letra, fundo, ícones, widgets e disposição" onPress={() => go('ponto')} />
      <AmbientesSection />
      {imagem && Platform.OS === 'android' && !!Ponto && (
        <>
          <SectionTitle>Widgets sobre a imagem</SectionTitle>
          <Chips>
            <Chip label="Cores automáticas" active={wall.mode === 'auto'} onPress={() => setWall({ mode: 'auto' })} />
            <Chip label="Escolhidas" active={wall.mode === 'manual'} onPress={() => setWall({ mode: 'manual' })} />
          </Chips>
          {wall.mode === 'manual' && (
            <>
              <Chips>{([['claro', 'Claro'], ['escuro', 'Escuro'], ['vidro-claro', 'Vidro claro'], ['vidro-escuro', 'Vidro escuro']] as const).map(([k, l]) => <Chip key={k} label={l} active={wall.surface === k} onPress={() => setWall({ surface: k })} />)}</Chips>
              <Chips>{([['auto', 'Posição automática'], ['topo', 'Em cima'], ['baixo', 'Em baixo']] as const).map(([k, l]) => <Chip key={k} label={l} active={wall.placement === k} onPress={() => setWall({ placement: k })} />)}</Chips>
            </>
          )}
          {a && <T size={13} muted>{`Luz da imagem ${Math.round(a.luminance * 100)}%. Widgets ${placementFor(wall) === 'baixo' ? 'em baixo, para não tapar o motivo' : 'em cima'}.`}</T>}
          <View style={{ padding: 16, borderRadius: theme.rad(22), backgroundColor: a?.dominant ?? theme.line }}>
            <View style={{ padding: 16, borderRadius: theme.rad(18), backgroundColor: patch?.card }}>
              <T weight="600" style={{ color: patch?.ink }}>Assim ficam os widgets</T>
              <T size={13} style={{ color: patch?.muted }}>sobre esta imagem.</T>
            </View>
          </View>
          <ContrastSection />
        </>
      )}
      <SystemThemeSettings />
    </>
  );
}

/**
 * Pedidos do ecrã inicial (toque sem largar no relógio, botões da edição) que antes abriam folhas próprias: abrem o
 * Personalizar no separador certo.
 */
export function AbrirPersonalizar({ pedido, onAberto }: { pedido: string | null; onAberto: () => void }) {
  const { go } = useNav();
  useEffect(() => {
    if (!pedido) return;
    go('ponto', 'index', { sep: pedido === 'predefinicoes' ? 'estilo' : pedido === 'posicoes' ? 'disposicao' : pedido });
    onAberto();
  }, [pedido]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
