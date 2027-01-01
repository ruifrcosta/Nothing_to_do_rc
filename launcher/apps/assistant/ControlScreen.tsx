import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Ponto } from '@nothing/native';
import { fold, useInstalledApps } from '@nothing/core/launcher';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Dot, EmptyState, Row, Screen, SearchField, SectionTitle, T } from '@nothing/ui/componentes';
import { openSetup } from '@nothing/services/setup';
import { tLauncher } from '../../i18n';

/*
 * Controlo do telefone pelo FDAIE: explica o que o serviço de acessibilidade permite,
 * como o ligar e desligar, e a lista de apps onde o FDAIE nunca age.
 * O NOTHING nunca liga o serviço sozinho: só a pessoa o pode ligar nas definições do Android.
 */

const ALLOWS = [
  'Ler o texto visível no ecrã, para saber onde tocar.',
  'Tocar em botões, deslizar e escrever no campo com o cursor.',
  'Usar voltar, início, recentes, notificações, captura de ecrã e bloquear o ecrã.',
];
const NEVER = [
  'Ler ou escrever em campos de palavra-passe.',
  'Agir em apps de bancos, carteiras, pagamentos e gestores de palavras-passe, no instalador de apps e na janela de autorizações do Android.',
  'Enviar, apagar, ligar, pagar ou aceitar sem a sua confirmação no chat.',
  'Agir sem um pedido seu, ou enviar o que vê para fora do telefone.',
];

export function ControlScreen() {
  const { theme } = useTheme();
  const [on, setOn] = useState(false);
  const [lists, setLists] = useState<{ builtIn: string[]; user: string[] }>({ builtIn: [], user: [] });
  const [q, setQ] = useState('');
  const [showBuiltIn, setShowBuiltIn] = useState(false);
  const { apps } = useInstalledApps();

  const read = useCallback(() => {
    if (!Ponto) return;
    try { setOn(Ponto.isControlEnabled()); } catch { setOn(false); }
    try { setLists(Ponto.controlDenyList()); } catch {}
  }, []);
  useEffect(() => {
    read();
    // Ao voltar das definições do Android, o estado é lido de novo.
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') read(); });
    return () => sub.remove();
  }, [read]);

  const setUser = (list: string[]) => { try { Ponto?.setControlDenyList(list); } catch {} read(); };
  const label = (pkg: string) => apps.find((a) => a.package === pkg)?.label ?? pkg;
  const matches = useMemo(() => {
    const f = fold(q.trim());
    if (f.length < 2) return [];
    return apps.filter((a) => (fold(a.label).includes(f) || a.package.includes(f)) && !lists.user.includes(a.package)).slice(0, 6);
  }, [q, apps, lists.user]);

  if (!Ponto) return <Screen title={tLauncher('assistente_controlo.controlo_telefone')}><EmptyState title={tLauncher('assistente_controlo.so_app_instalada_android')} hint={tLauncher('assistente_controlo.controlo_telefone_usa_servico')} /></Screen>;

  return (
    <Screen title={tLauncher('assistente_controlo.controlo_telefone')}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? theme.accent : theme.line }} />
          <Dot size={28} style={{ flex: 1 }}>{on ? tLauncher('assistente_controlo.ligado') : tLauncher('assistente_controlo.desligado')}</Dot>
        </View>
        <T size={14} muted style={{ marginTop: 8 }}>
          {on
            ? tLauncher('assistente_controlo.fdaie_pode_abrir_apps')
            : tLauncher('assistente_controlo.ligue_servico_nas_definicoes')}
        </T>
        {/* Desligado: o assistente de configuração trata das definições restritas antes da Acessibilidade. */}
        <Button label={on ? tLauncher('assistente_controlo.desligar_nas_definicoes') : tLauncher('assistente_controlo.configurar')} kind={on ? 'ghost' : 'accent'} style={{ marginTop: 16 }}
          onPress={() => { if (on || !openSetup('acessibilidade')) Ponto?.openControlSettings(); }} />
      </Card>

      <SectionTitle>{tLauncher('assistente_controlo.como_ligar')}</SectionTitle>
      <View style={{ gap: 12 }}>
        {[
          tLauncher('assistente_controlo.toque_configurar_nothing_abre'),
          tLauncher('assistente_controlo.procure_apps_instaladas_ou'),
          tLauncher('assistente_controlo.toque_nothing_controlo_telefone'),
          tLauncher('assistente_controlo.ligue_interruptor_confirme_volte'),
        ].map((t, i) => (
          <View key={t} style={{ flexDirection: 'row', gap: 12 }}>
            <T weight="700" style={{ width: 18, color: theme.accent }}>{i + 1}</T>
            <T style={{ flex: 1 }}>{t}</T>
          </View>
        ))}
        <T size={14} muted>{tLauncher('assistente_controlo.android_disser_definicao_restrita')}</T>
        <Button kind="ghost" label={tLauncher('assistente_controlo.ver_onde_permitir_definicoes')} onPress={() => { if (!openSetup('definicoes_restritas')) Ponto?.openOwnAppInfo(); }} />
      </View>

      <SectionTitle>{tLauncher('assistente_controlo.como_desligar')}</SectionTitle>
      <T>{tLauncher('assistente_controlo.definicoes_android_acessibilidade_nothing')}</T>

      <SectionTitle>{tLauncher('assistente_controlo.permite')}</SectionTitle>
      <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
        {ALLOWS.map((t) => <Line key={t} text={t} />)}
      </View>

      <SectionTitle>{tLauncher('assistente_controlo.nunca_faz')}</SectionTitle>
      <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
        {NEVER.map((t) => <Line key={t} text={t} />)}
      </View>

      <SectionTitle>{tLauncher('assistente_controlo.apps_onde_fdaie_nao')}</SectionTitle>
      <T size={14} muted>{tLauncher('assistente_controlo.junte_apps_quer_manter')}</T>
      <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder={tLauncher('assistente_controlo.procurar_app_bloquear')} />
      {matches.length > 0 && (
        <Card style={{ paddingVertical: 4 }}>
          {matches.map((a) => <Row key={a.package} title={a.label} subtitle={tLauncher('assistente_controlo.tocar_bloquear')} onPress={() => { setUser([...lists.user, a.package]); setQ(''); }} />)}
        </Card>
      )}
      {lists.user.length === 0 ? (
        <T size={14} muted>{tLauncher('assistente_controlo.ainda_nao_juntou_nenhuma')}</T>
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {lists.user.map((pkg) => (
            <Row key={pkg} title={label(pkg)} subtitle={tLauncher('assistente_controlo.bloqueada_si')}
              right={<Button kind="ghost" label={tLauncher('assistente_controlo.tirar')} onPress={() => setUser(lists.user.filter((x) => x !== pkg))} />} />
          ))}
        </Card>
      )}
      <Row title={tLauncher('assistente_controlo.bloqueadas_pelo_nothing')} subtitle={tLauncher('assistente_controlo.apps_conhecidas_mais_qualquer', { builtInLength: lists.builtIn.length })} onPress={() => setShowBuiltIn((v) => !v)} />
      {showBuiltIn && <T size={13} muted selectable>{lists.builtIn.join(', ')}</T>}
    </Screen>
  );
}

function Line({ text }: { text: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.ink, marginTop: 8 }} />
      <T style={{ flex: 1 }}>{text}</T>
    </View>
  );
}
