import React, { useEffect, useState } from 'react';
import { Pressable, Share, View, useWindowDimensions } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import type { ScreenProps } from '@nothing/core/registry';
import { Button, Chip, EmptyState, Field, Screen, SectionTitle, T, surfaceStyle, tap } from '@nothing/ui/componentes';
import { catalogoActual } from '@nothing/services/gerador/catalogo';
import { validarEspec } from '@nothing/services/gerador/validar';
import { codigoDe, lerCodigo } from '@nothing/services/gerador/partilha';
import { conceitosDaEspec, mantido, padroes, type Guardado, type Sugestao } from '@nothing/services/gerador/aprender';
import {
  dispensarSugestao, esquecerAprendizagem, guardarNaBiblioteca, lerDispensados, lerObservacoes, removerDaBiblioteca, useBiblioteca, aoMudar,
} from '@nothing/services/gerador/store';
import { GeneratedWidget } from './GeneratedWidget';
import { CriarSheet } from './CriarSheet';
import { COMO_JUNTAR, podeJuntarAoInicio, porNoInicio } from './inicio';
import { caps } from './pecas';
import { tLauncher } from '../i18n';

/*
 * Ecrã por pedido: criar widgets e painéis a partir do que a pessoa descreve, a biblioteca dos que guardou (os que
 * mantém no início primeiro), sugestões quando um padrão se repete, colar um código partilhado e o que fica guardado.
 */

export function BibliotecaScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { go, setParams } = useNav();
  const { width } = useWindowDimensions();
  const lista = useBiblioteca();
  const [criar, setCriar] = useState<{ pedido?: string; guardado?: Guardado | null } | null>(null);
  const [painel, setPainel] = useState('');
  const [codigo, setCodigo] = useState('');
  const [nota, setNota] = useState<string | null>(null);
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [apagado, setApagado] = useState<Guardado | null>(null);

  // Pedido vindo da barra FDAIE, do convite do widget no início ou de um atalho.
  useEffect(() => {
    if (params?.criar || typeof params?.pedido === 'string') {
      setCriar({ pedido: typeof params.pedido === 'string' ? params.pedido : undefined });
      setParams({ criar: undefined, pedido: undefined });
    }
  }, [params?.criar, params?.pedido]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const ler = () => {
      Promise.all([lerObservacoes(), lerDispensados()]).then(([obs, disp]) => {
        const agora = Date.now();
        setSugestoes(padroes(obs, agora, { cobertos: lista.filter((g) => mantido(g, agora)).map((g) => conceitosDaEspec(g.espec)), dispensados: disp }));
      }).catch(() => {});
    };
    ler();
    return aoMudar(ler);
  }, [lista]);

  const largura = Math.min(width, 720) - 40;
  const gap = theme.sp(8);
  const celula = (largura - gap * 3) / 4;
  const cat = catalogoActual();

  const colar = async () => {
    const r = lerCodigo(codigo, cat);
    if (!r.ok) { tap('warn'); setNota(r.erros[0]); return; }
    await guardarNaBiblioteca(r.espec, '', 'codigo');
    tap('success');
    setCodigo('');
    setNota(r.avisos.length ? tLauncher('gerador_biblioteca.juntei', { titulo: r.espec.titulo, v: r.avisos[0] }) : tLauncher('gerador_biblioteca.juntei_biblioteca', { titulo: r.espec.titulo }));
  };

  const apagar = async (g: Guardado) => { await removerDaBiblioteca(g.id); setApagado(g); tap('select'); };
  const repor = async () => { if (!apagado) return; await guardarNaBiblioteca(apagado.espec, apagado.pedido, apagado.origem); setApagado(null); };

  return (
    <Screen title={tLauncher('gerador_biblioteca.ecra_pedido')} subtitle={tLauncher('gerador_biblioteca.widgets_paineis_feitos_partir')}>
      <View style={{ gap: 20 }}>
        <Pressable onPress={() => { tap('light'); setCriar({}); }} accessibilityRole="button" accessibilityLabel={tLauncher('gerador_biblioteca.criar_widget_pedido')}
          style={({ pressed }) => [{ backgroundColor: theme.invert, borderRadius: theme.r.l, padding: theme.sp(20), gap: 8, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
          <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === 3 ? theme.accent : theme.onInvert, opacity: i === 3 ? 1 : 0.5 + i * 0.15 }} />)}</View>
          <T size={20} weight="600" style={{ color: theme.onInvert }}>{tLauncher('gerador_biblioteca.criar_widget_pedido')}</T>
          <T size={13} style={{ color: theme.onInvert, opacity: 0.75 }}>{tLauncher('gerador_biblioteca.escreva_ou_diga_quer')}</T>
        </Pressable>

        <View style={{ gap: 8 }}>
          <Field label={tLauncher('gerador_biblioteca.painel_pedido')} value={painel} onChangeText={setPainel} placeholder={tLauncher('gerador_biblioteca.mostra_me_meu_dia')} returnKeyType="go"
            onSubmitEditing={() => { go('gerador', 'painel', { pedido: painel.trim() || tLauncher.in('pt', 'gerador_biblioteca.meu_dia') }); }} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(['gerador_biblioteca.meu_dia_2', 'gerador_biblioteca.saude_hoje', 'gerador_biblioteca.foco'] as const).map((k) => <Chip key={k} label={tLauncher(k)} onPress={() => go('gerador', 'painel', { pedido: tLauncher.in('pt', k) })} />)}
          </View>
        </View>

        {sugestoes.map((s) => (
          <View key={s.chave} style={{ borderRadius: theme.r.l, borderWidth: 1, borderColor: theme.accent, padding: theme.sp(16), gap: 12 }}>
            <T size={11} style={[caps, { color: theme.accent }]}>{tLauncher('gerador_biblioteca.sugestao_si')}</T>
            <T size={15}>{s.motivo}</T>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Chip label={tLauncher('gerador_biblioteca.criar', { pedido: s.pedido })} active onPress={() => setCriar({ pedido: s.pedido })} />
              <Chip label={tLauncher('gerador_biblioteca.agora_nao')} onPress={() => { dispensarSugestao(s.chave).catch(() => {}); }} />
            </View>
          </View>
        ))}

        <View style={{ gap: 12 }}>
          <SectionTitle>{tLauncher('gerador_biblioteca.sua_biblioteca')}</SectionTitle>
          {apagado ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <T size={13} muted>{tLauncher('gerador_biblioteca.apagou', { titulo: apagado.espec.titulo })}</T>
              <Chip label={tLauncher('gerador_biblioteca.desfazer')} onPress={() => { repor().catch(() => {}); }} />
            </View>
          ) : null}
          {!lista.length ? <EmptyState title={tLauncher('gerador_biblioteca.ainda_nao_guardou_widgets')} hint={tLauncher('gerador_biblioteca.widgets_criar_guardar_ficam')} /> : null}
          {lista.map((g) => {
            const v = validarEspec(g.espec, cat);
            if (!v.ok) {
              return (
                <View key={g.id} style={[surfaceStyle(theme), { borderRadius: theme.r.l, padding: 16, gap: 8 }]}>
                  <T size={15} weight="600">{g.espec.titulo}</T>
                  <T size={13} muted>{tLauncher('gerador_biblioteca.usa_apps_ja_nao')}</T>
                  <Chip label={tLauncher('gerador_biblioteca.apagar')} onPress={() => { apagar(g).catch(() => {}); }} />
                </View>
              );
            }
            const e = v.espec;
            const dim = { width: celula * e.tamanho.w + gap * (e.tamanho.w - 1), height: celula * e.tamanho.h + gap * (e.tamanho.h - 1) };
            return (
              <View key={g.id} style={{ gap: 8 }}>
                <GeneratedWidget spec={e} size={dim} titulo />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {mantido(g, Date.now()) ? <T size={11} style={[caps, { color: theme.accent }]}>{tLauncher('gerador_biblioteca.inicio')}</T> : null}
                  {g.origem === 'codigo' ? <T size={11} muted style={caps}>{tLauncher('gerador_biblioteca.recebido')}</T> : null}
                  <Chip label={tLauncher('gerador_biblioteca.ajustar')} onPress={() => setCriar({ guardado: g })} />
                  <Chip label={tLauncher('gerador_biblioteca.inicio_2')} onPress={async () => { const ok = podeJuntarAoInicio() && (await porNoInicio(e, { guardado: g.id, pedido: g.pedido })); setNota(ok ? tLauncher('gerador_biblioteca.esta_ecra_inicial', { titulo: e.titulo }) : COMO_JUNTAR); }} />
                  <Chip label={tLauncher('gerador_biblioteca.partilhar')} onPress={() => { Share.share({ message: tLauncher('gerador_biblioteca.widget_fdaie_cole_este', { titulo: e.titulo, v: codigoDe(e) }) }).catch(() => {}); }} />
                  <Chip label={tLauncher('gerador_biblioteca.apagar')} onPress={() => { apagar(g).catch(() => {}); }} />
                </View>
              </View>
            );
          })}
        </View>

        {nota ? <T size={13} style={{ color: theme.accent }} accessibilityLiveRegion="polite">{nota}</T> : null}

        <View style={{ gap: 8 }}>
          <SectionTitle>{tLauncher('gerador_biblioteca.colar_codigo')}</SectionTitle>
          <Field value={codigo} onChangeText={setCodigo} placeholder={tLauncher('gerador_biblioteca.fdaie1')} autoCapitalize="none" autoCorrect={false} multiline maxLength={2400}
            helper={tLauncher('gerador_biblioteca.codigo_partilhado_leva_so')} />
          <Button kind="ghost" label={tLauncher('gerador_biblioteca.juntar_biblioteca')} disabled={!codigo.trim()} onPress={() => { colar().catch(() => {}); }} />
        </View>

        <View style={{ gap: 8 }}>
          <SectionTitle>{tLauncher('gerador_biblioteca.privacidade')}</SectionTitle>
          <T size={13} muted>{tLauncher('gerador_biblioteca.widgets_leem_suas_metricas')}</T>
          <T size={13} muted>{tLauncher('gerador_biblioteca.sugerir_widgets_fdaie_guarda')}</T>
          <Button kind="ghost" label={tLauncher('gerador_biblioteca.esquecer_aprendi')} onPress={() => { esquecerAprendizagem().then(() => { tap('success'); setNota(tLauncher('gerador_biblioteca.esqueci_consultas_sugestoes_dispensadas')); }).catch(() => {}); }} />
        </View>
      </View>

      <CriarSheet visivel={!!criar} aoFechar={() => setCriar(null)} pedidoInicial={criar?.pedido}
        guardado={criar?.guardado ? { id: criar.guardado.id, espec: criar.guardado.espec, pedido: criar.guardado.pedido } : null} />
    </Screen>
  );
}
