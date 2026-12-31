// Família: ecrã principal. Sem conta: entrar. Sem família: criar ou entrar com convite. Com família: quem está
// onde (só o que cada um partilha), pedidos à espera, SOS e "cheguei bem".
import React, { useState } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Field, Loading, Row, Screen, SectionTitle, T, alerta } from '@nothing/ui/componentes';
import { activa, efectivo } from '@nothing/services/familia/consentimento';
import { lugaresActivos } from '@nothing/services/familia/carga';
import {
  activaPara, checkin, criarFamilia, escolher, familiaActual, meusConsentimentos, responsavel, sincronizar, sos, useFamilia,
} from '@nothing/services/familia/familia';
import { distanciaM, lugarAtual, textoDistancia } from '@nothing/services/familia/geo';
import { pedirAvisos } from '@nothing/services/familia/avisos';
import { NOME_FUNCAO, type Membro } from '@nothing/services/familia/tipos';
import { EntrarScreen } from './convites';
import { Entrar, EscolherNome } from './conta';
import { Iniciais, Mensagens, Pastilha, Principios, Radar, haQuanto, useAccao } from './comum';

function BoasVindas() {
  const { go } = useNav();
  const [nome, setNome] = useState('');
  const a = useAccao();
  return (
    <>
      <Card>
        <T weight="700">Uma família, com acordo de todos</T>
        <T size={14} muted style={{ marginTop: 8, lineHeight: 20 }}>Crie a família e convide as pessoas. Cada uma decide no seu telefone o que partilha: localização, bateria, avisos de lugares e, nas crianças, tempo de ecrã e limites.</T>
      </Card>
      <Field label="Nome da família" placeholder="Por exemplo, Família Costa" value={nome} onChangeText={setNome} maxLength={40} />
      <Mensagens erro={a.erro} />
      <Button label={a.ocupado ? 'A criar' : 'Criar a família'} disabled={a.ocupado} onPress={() => a.correr(async () => { await pedirAvisos(); await criarFamilia(nome || 'Família'); go('family', 'convidar'); })} />
      <Button kind="ghost" label="Tenho um convite" onPress={() => go('family', 'join')} />
      <Principios />
    </>
  );
}

function LinhaMembro({ fid, m, eu }: { fid: string; m: Membro; eu: string }) {
  const est = useFamilia();
  const { go } = useNav();
  const d = est.dados[fid];
  const loc = d?.ultimas[m.userId];
  const bat = d?.bateria[m.userId];
  const minha = d?.ultimas[eu];
  const lugar = loc && d ? lugarAtual(loc, lugaresActivos(d)) : null;
  const sosRecente = d?.sos.some((x) => x.de === m.userId && Date.now() - x.t < 6 * 3600_000);
  const partes: string[] = [];
  if (m.userId === eu) partes.push('Eu');
  if (loc) partes.push(lugar ? `Em ${lugar.nome}` : minha && m.userId !== eu ? `a ${textoDistancia(distanciaM(minha, loc))}` : 'localização partilhada');
  if (loc) partes.push(haQuanto(loc.t));
  if (bat) partes.push(`${bat.nivel}%`);
  if (!loc && !bat && m.userId !== eu) partes.push(activaPara(fid, m.userId, 'localizacao') ? 'à espera da primeira posição' : 'não partilha a localização');
  const pausou = (est.familias.find((f) => f.id === fid)?.consentimentos[m.userId] ?? []).some((c) => efectivo(c) === 'pausado');
  return (
    <Row title={m.nome} subtitle={partes.join(', ')} left={<Iniciais nome={m.nome} alerta={sosRecente} />}
      right={m.chaveMudou ? <Pastilha texto="Confirmar chave" tom="aviso" /> : sosRecente ? <Pastilha texto="SOS" tom="perigo" /> : pausou ? <Pastilha texto="Pausa" tom="aviso" /> : undefined}
      onPress={() => go('family', 'membro', { id: m.userId })} />
  );
}

function Casa() {
  const est = useFamilia();
  const { go } = useNav();
  const { theme } = useTheme();
  const a = useAccao();
  const [texto, setTexto] = useState('');
  const f = familiaActual()!;
  const eu = est.conta!.id;
  const d = est.dados[f.id];
  const meus = meusConsentimentos(f.id);
  const pendentes = meus.filter((c) => efectivo(c) === 'pedido');
  const activas = meus.filter((c) => efectivo(c) === 'aceite');
  const pedidosAbertos = (d?.pedidos ?? []).filter((p) => p.aprovado === null && p.de !== eu).length;
  const pedidosCheckin = d?.pedidosCheckin ?? [];
  const activos = f.membros.filter((m) => m.activo);
  const pontos = activos.flatMap((m) => (d?.ultimas[m.userId] ? [{ id: m.userId, nome: m.userId === eu ? 'Eu' : m.nome, p: d.ultimas[m.userId], alerta: d.sos.some((x) => x.de === m.userId && Date.now() - x.t < 6 * 3600_000) }] : []));
  const enviarSos = () => alerta('Enviar SOS?', 'A família recebe um aviso urgente com a sua posição actual, mesmo que não partilhe a localização.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Enviar SOS', style: 'destructive', onPress: () => a.correr(async () => { const n = await sos(); if (!n) throw new Error('O SOS não foi enviado. Se for urgente, ligue para os serviços de emergência.'); return 'SOS enviado à família.'; }) },
  ]);
  return (
    <>
      {est.familias.length > 1 && <Chips>{est.familias.map((x) => <Chip key={x.id} label={est.dados[x.id]?.nome ?? 'Família'} active={x.id === f.id} onPress={() => escolher(x.id)} />)}</Chips>}
      {est.servidor === 'sem-migracao' && <Card><T size={14}>O servidor ainda não tem a Família. Falta aplicar a migração 012 no Neon.</T></Card>}
      {est.servidor === 'offline' && <T size={13} muted>Sem internet. Mostra o que chegou da última vez.</T>}

      {pendentes.length > 0 && (
        <Card tone="invert" onPress={() => go('family', 'partilha')} accessibilityLabel="Pedidos de partilha à espera">
          <T weight="700" style={{ color: theme.onInvert }}>{pendentes.length === 1 ? 'Tem um pedido de partilha' : `Tem ${pendentes.length} pedidos de partilha`}</T>
          <T size={14} style={{ color: theme.onInvert, marginTop: 4 }}>{`${pendentes.map((c) => NOME_FUNCAO[c.funcao]).join(', ')}. Decida o que aceita.`}</T>
        </Card>
      )}
      {pedidosCheckin.length > 0 && (
        <Card>
          <T weight="700">{`${f.membros.find((m) => m.userId === pedidosCheckin[pedidosCheckin.length - 1].de)?.nome ?? 'Alguém'} pede um "cheguei bem"`}</T>
          <Field label="Mensagem (opcional)" value={texto} onChangeText={setTexto} maxLength={140} placeholder="Cheguei bem" />
          <Button label="Responder" style={{ marginTop: 8 }} disabled={a.ocupado} onPress={() => a.correr(async () => { await checkin(f.id, texto, activa(meus, 'localizacao')); setTexto(''); return 'Enviado.'; })} />
        </Card>
      )}

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Button kind="accent" label="SOS" style={{ flex: 1 }} onPress={enviarSos} />
        <Button label="Cheguei bem" style={{ flex: 2 }} disabled={a.ocupado} onPress={() => a.correr(async () => { await checkin(f.id, '', false); return 'A família sabe que chegou bem.'; })} />
      </View>
      <Mensagens erro={a.erro} info={a.info} />

      {pontos.length > 0 && (
        <Card onPress={() => go('family', 'mapa')} accessibilityLabel="Abrir o mapa da família">
          <Radar centro={d?.ultimas[eu] ?? null} pontos={pontos} altura={200} />
        </Card>
      )}

      <SectionTitle action={f.papel === 'organizador' ? <Button kind="ghost" label="Convidar" onPress={() => go('family', 'convidar')} /> : undefined}>{d?.nome ?? 'Família'}</SectionTitle>
      <Card>{activos.map((m) => <LinhaMembro key={m.userId} fid={f.id} m={m} eu={eu} />)}</Card>

      <Card>
        <Row title="O que partilho" subtitle={activas.length ? activas.map((c) => NOME_FUNCAO[c.funcao]).join(', ') : 'Nada, por agora'} onPress={() => go('family', 'partilha')} />
        {f.papel === 'crianca' && <Row title="As minhas regras" subtitle="Limites, hora de deitar e tempo que falta" onPress={() => go('family', 'regras', { id: eu })} />}
        <Row title="Pedidos" subtitle={responsavel(f.papel) ? (pedidosAbertos ? `${pedidosAbertos} à espera` : 'Nenhum à espera') : 'Pedir mais tempo ou uma app'} onPress={() => go('family', 'pedidos')} />
        <Row title="Lugares" subtitle="Avisos de chegada e saída" onPress={() => go('family', 'lugares')} />
        <Row title="Definições da família" subtitle="Nome, retenção, membros, privacidade" onPress={() => go('family', 'definicoes')} />
      </Card>
      <T size={12} muted style={{ textAlign: 'center' }}>{est.ultima ? `Sincronizado ${haQuanto(est.ultima)}` : est.aSincronizar ? 'A sincronizar' : ''}</T>
    </>
  );
}

export function InicioScreen(props: { params: Record<string, any> }) {
  const est = useFamilia();
  if (!est.pronto) return <Screen title="Família"><Loading /></Screen>;
  if (!est.conta) return <Screen title="Família"><Entrar /></Screen>;
  if (!est.conta.nome) return <Screen title="Família"><EscolherNome /></Screen>;
  if (!est.familias.length) {
    if (props.params?.c) return <EntrarScreen params={props.params} />;
    return <Screen title="Família" onRefresh={() => { void sincronizar(); }} refreshing={est.aSincronizar}><BoasVindas /></Screen>;
  }
  return <Screen title="Família" onRefresh={() => { void sincronizar(); }} refreshing={est.aSincronizar}><Casa /></Screen>;
}
