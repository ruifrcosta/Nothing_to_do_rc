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
import { tLauncher } from '../i18n';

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
    <Pressable onPress={() => { tap('light'); go('ponto'); }} accessibilityRole="button" accessibilityLabel={tLauncher('personalizar_definicoes.personalizar')} accessibilityHint={tLauncher('personalizar_definicoes.estilo_cores_letra_fundo')}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderRadius: theme.rad(22), backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <View style={{ width: 44, height: 72, borderRadius: 10, backgroundColor: theme.solid, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, padding: 8, gap: 4 }}>
        <Marca size={8} />
        <View style={{ height: 8, width: 24, borderRadius: 2, backgroundColor: theme.ink }} />
        <View style={{ flex: 1, borderRadius: 4, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} />
        <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={17} weight="700">{tLauncher('personalizar_definicoes.personalizar')}</T>
        <T size={13} muted>{tLauncher('personalizar_definicoes.estilo_cores_letra_fundo_2', { nome: tema.nome })}</T>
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
      <Row title={tLauncher('personalizar_definicoes.abrir_personalizar')} subtitle={tLauncher('personalizar_definicoes.estilo_cores_letra_fundo')} onPress={() => go('ponto')} />
      <AmbientesSection />
      {imagem && Platform.OS === 'android' && !!Ponto && (
        <>
          <SectionTitle>{tLauncher('personalizar_definicoes.widgets_sobre_imagem')}</SectionTitle>
          <Chips>
            <Chip label={tLauncher('personalizar_definicoes.cores_automaticas')} active={wall.mode === 'auto'} onPress={() => setWall({ mode: 'auto' })} />
            <Chip label={tLauncher('personalizar_definicoes.escolhidas')} active={wall.mode === 'manual'} onPress={() => setWall({ mode: 'manual' })} />
          </Chips>
          {wall.mode === 'manual' && (
            <>
              <Chips>{([['claro', tLauncher('personalizar_definicoes.claro')], ['escuro', tLauncher('personalizar_definicoes.escuro')], ['vidro-claro', tLauncher('personalizar_definicoes.vidro_claro')], ['vidro-escuro', tLauncher('personalizar_definicoes.vidro_escuro')]] as const).map(([k, l]) => <Chip key={k} label={l} active={wall.surface === k} onPress={() => setWall({ surface: k })} />)}</Chips>
              <Chips>{([['auto', tLauncher('personalizar_definicoes.posicao_automatica')], ['topo', tLauncher('personalizar_definicoes.cima_2')], ['baixo', tLauncher('personalizar_definicoes.baixo')]] as const).map(([k, l]) => <Chip key={k} label={l} active={wall.placement === k} onPress={() => setWall({ placement: k })} />)}</Chips>
            </>
          )}
          {a && <T size={13} muted>{tLauncher('personalizar_definicoes.luz_imagem_widgets', { Math: Math.round(a.luminance * 100), v: placementFor(wall) === 'baixo' ? tLauncher('personalizar_definicoes.baixo_nao_tapar_motivo') : tLauncher('personalizar_definicoes.cima') })}</T>}
          <View style={{ padding: 16, borderRadius: theme.rad(22), backgroundColor: a?.dominant ?? theme.line }}>
            <View style={{ padding: 16, borderRadius: theme.rad(18), backgroundColor: patch?.card }}>
              <T weight="600" style={{ color: patch?.ink }}>{tLauncher('personalizar_definicoes.assim_ficam_widgets')}</T>
              <T size={13} style={{ color: patch?.muted }}>{tLauncher('personalizar_definicoes.sobre_esta_imagem')}</T>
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
