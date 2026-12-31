import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Ponto } from '@nothing/native';
import { fold, useInstalledApps } from '@nothing/core/launcher';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Dot, EmptyState, Row, Screen, SearchField, SectionTitle, T } from '@nothing/ui/componentes';
import { openSetup } from '@nothing/services/setup';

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

  if (!Ponto) return <Screen title="Controlo do telefone"><EmptyState title="Só na app instalada no Android" hint="O controlo do telefone usa o serviço de acessibilidade do Android." /></Screen>;

  return (
    <Screen title="Controlo do telefone">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? theme.accent : theme.line }} />
          <Dot size={28} style={{ flex: 1 }}>{on ? 'Ligado' : 'Desligado'}</Dot>
        </View>
        <T size={14} muted style={{ marginTop: 8 }}>
          {on
            ? 'O FDAIE pode abrir apps, tocar, deslizar e escrever quando lhe pedir no chat. Cada passo aparece no chat, com o botão Parar.'
            : 'Ligue o serviço nas definições do Android para o FDAIE fazer tarefas nas apps por si, por exemplo escrever uma mensagem ou mudar uma definição.'}
        </T>
        {/* Desligado: o assistente de configuração trata das definições restritas antes da Acessibilidade. */}
        <Button label={on ? 'Desligar nas definições' : 'Configurar'} kind={on ? 'ghost' : 'accent'} style={{ marginTop: 16 }}
          onPress={() => { if (on || !openSetup('acessibilidade')) Ponto?.openControlSettings(); }} />
      </Card>

      <SectionTitle>Como ligar</SectionTitle>
      <View style={{ gap: 12 }}>
        {[
          'Toque em Configurar. O NOTHING abre o ecrã certo do Android.',
          'Procure Apps instaladas ou Serviços transferidos (o nome muda com a marca do telefone).',
          'Toque em NOTHING, controlo do telefone pelo FDAIE.',
          'Ligue o interruptor e confirme. Volte ao NOTHING.',
        ].map((t, i) => (
          <View key={t} style={{ flexDirection: 'row', gap: 12 }}>
            <T weight="700" style={{ width: 18, color: theme.accent }}>{i + 1}</T>
            <T style={{ flex: 1 }}>{t}</T>
          </View>
        ))}
        <T size={14} muted>Se o Android disser que é uma definição restrita (acontece com apps instaladas fora da loja): abra as informações da app NOTHING, toque no menu de três pontos no canto e escolha Permitir definições restritas. Depois repita os passos.</T>
        <Button kind="ghost" label="Ver onde permitir as definições restritas" onPress={() => { if (!openSetup('definicoes_restritas')) Ponto?.openOwnAppInfo(); }} />
      </View>

      <SectionTitle>Como desligar</SectionTitle>
      <T>Em Definições do Android, Acessibilidade, NOTHING, desligue o interruptor. O FDAIE deixa logo de poder agir nas apps. Os outros comandos continuam a funcionar.</T>

      <SectionTitle>O que permite</SectionTitle>
      <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
        {ALLOWS.map((t) => <Line key={t} text={t} />)}
      </View>

      <SectionTitle>O que nunca faz</SectionTitle>
      <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
        {NEVER.map((t) => <Line key={t} text={t} />)}
      </View>

      <SectionTitle>Apps onde o FDAIE não age</SectionTitle>
      <T size={14} muted>Junte as apps que quer manter fora do alcance do FDAIE. Bancos, carteiras e gestores de palavras-passe já estão bloqueados pelo nome.</T>
      <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder="Procurar app para bloquear" />
      {matches.length > 0 && (
        <Card style={{ paddingVertical: 4 }}>
          {matches.map((a) => <Row key={a.package} title={a.label} subtitle="Tocar para bloquear" onPress={() => { setUser([...lists.user, a.package]); setQ(''); }} />)}
        </Card>
      )}
      {lists.user.length === 0 ? (
        <T size={14} muted>Ainda não juntou nenhuma app.</T>
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {lists.user.map((pkg) => (
            <Row key={pkg} title={label(pkg)} subtitle="Bloqueada por si"
              right={<Button kind="ghost" label="Tirar" onPress={() => setUser(lists.user.filter((x) => x !== pkg))} />} />
          ))}
        </Card>
      )}
      <Row title="Bloqueadas pelo NOTHING" subtitle={`${lists.builtIn.length} apps conhecidas, mais qualquer app com banco, carteira ou palavra-passe no nome`} onPress={() => setShowBuiltIn((v) => !v)} />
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
