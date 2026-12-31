// Família: "O que partilho". Cada pessoa vê exactamente o que partilha, aceita ou recusa cada pedido, pausa, pára
// ou sai. Também mostra as autorizações do Android que cada função precisa, com o caminho para as dar.
import React, { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import * as Location from 'expo-location';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Row, Screen, SectionTitle, T, alerta } from '@nothing/ui/componentes';
import { efectivo, funcaoPermitida } from '@nothing/services/familia/consentimento';
import { familiaActual, meusConsentimentos, mudarConsentimento, sairDaFamilia, useFamilia } from '@nothing/services/familia/familia';
import { estadoFiltro, ligarFiltro } from '@nothing/services/familia/filtro';
import { abrirDefinicoes, estadoNativo, nativoDisponivel } from '@nothing/services/familia/nativo';
import { pedirAvisos } from '@nothing/services/familia/avisos';
import { EXPLICA_FUNCAO, FUNCOES, NOME_FUNCAO, type Consentimento, type Funcao } from '@nothing/services/familia/tipos';
import { Mensagens, Pastilha, hora, useAccao } from './comum';

const ESTADO: Record<string, { texto: string; tom: 'neutro' | 'destaque' | 'aviso' | 'perigo' }> = {
  aceite: { texto: 'A partilhar', tom: 'destaque' },
  pausado: { texto: 'Em pausa', tom: 'aviso' },
  pedido: { texto: 'Pedido à espera', tom: 'aviso' },
  recusado: { texto: 'Não partilhado', tom: 'neutro' },
  nao_pedido: { texto: 'Não partilhado', tom: 'neutro' },
  terminado: { texto: 'Terminado', tom: 'neutro' },
};

function amanhaAs7() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(7, 0, 0, 0);
  return d.getTime();
}

/** O que falta no Android para a função funcionar, com o botão que leva lá. */
function useRequisitos() {
  const [n, setN] = useState(estadoNativo());
  const [filtro, setFiltro] = useState(estadoFiltro());
  useEffect(() => {
    const s = AppState.addEventListener('change', (x) => { if (x === 'active') { setN(estadoNativo()); setFiltro(estadoFiltro()); } });
    return () => s.remove();
  }, []);
  const actualizar = () => { setN(estadoNativo()); setFiltro(estadoFiltro()); };
  return { n, filtro, actualizar };
}

function Requisito({ funcao, req }: { funcao: Funcao; req: ReturnType<typeof useRequisitos> }) {
  const a = useAccao();
  const { n, filtro } = req;
  if (!nativoDisponivel()) return funcao === 'checkin' || funcao === 'aprovacoes' ? null : <T size={13} muted>Esta versão do NOTHING ainda não tem esta função no telefone. Actualize a app.</T>;
  const linha = (texto: string, botao: string, f: () => Promise<string | void> | void) => (
    <View style={{ gap: 8, marginTop: 8 }}>
      <T size={13} muted>{texto}</T>
      <Button kind="ghost" label={botao} disabled={a.ocupado} onPress={() => a.correr(async () => { const r = await f(); req.actualizar(); return r; })} />
      <Mensagens erro={a.erro} info={a.info} />
    </View>
  );
  if ((funcao === 'localizacao' || funcao === 'lugares') && n.localizacao === 'nao') {
    return linha('O Android ainda não deixa a Família saber a localização.', 'Autorizar a localização', async () => { await Location.requestForegroundPermissionsAsync(); });
  }
  if (funcao === 'lugares' && !n.segundoPlano) {
    return linha('Para os avisos de chegada funcionarem depois de reiniciar o telefone, escolha "Permitir sempre". Sem isso, pedimos-lhe para retomar com um toque.', 'Permitir sempre', async () => { await Location.requestBackgroundPermissionsAsync(); });
  }
  if (funcao === 'uso' && !n.uso) return linha('Falta o acesso ao uso das apps: em Definições, Acesso de utilização, ligue a Família. Só lê que app esteve à frente e quanto tempo.', 'Abrir Acesso de utilização', () => { abrirDefinicoes('uso'); });
  if ((funcao === 'limites' || funcao === 'deitar' || funcao === 'aprovacoes') && !n.uso) return linha('Para contar o tempo, a Família precisa do acesso ao uso das apps.', 'Abrir Acesso de utilização', () => { abrirDefinicoes('uso'); });
  if ((funcao === 'limites' || funcao === 'deitar' || funcao === 'aprovacoes') && !n.guarda && !n.sobrepor) {
    return linha('Para fechar as apps sem tempo, ligue "Família: limites de tempo" em Definições, Acessibilidade. Só sabe que app está à frente, não lê o ecrã.', 'Abrir Acessibilidade', () => { abrirDefinicoes('acessibilidade'); });
  }
  if (funcao === 'filtro' && filtro !== 'ligado') {
    if (filtro === 'indisponivel') return <T size={13} muted>Esta versão não tem o filtro por DNS. Funciona com o NOTHING como ecrã inicial ou a app Família completa.</T>;
    return linha('O filtro usa uma ligação VPN local, só neste telefone. Aparece o ícone da chave na barra.', 'Ligar o filtro', async () => (await ligarFiltro()).texto);
  }
  return null;
}

function CartaoFuncao({ fid, c, crianca, req }: { fid: string; c: Consentimento; crianca: boolean; req: ReturnType<typeof useRequisitos> }) {
  const est = useFamilia();
  const f = est.familias.find((x) => x.id === fid);
  const quem = c.pedidoPor ? f?.membros.find((m) => m.userId === c.pedidoPor)?.nome ?? 'Alguém da família' : null;
  const e = efectivo(c);
  const a = useAccao();
  const fazer = (accao: Parameters<typeof mudarConsentimento>[2]) => a.correr(async () => {
    if (accao.tipo === 'aceitar' || accao.tipo === 'oferecer') await pedirAvisos();
    await mudarConsentimento(fid, c.funcao, accao);
  });
  const est2 = ESTADO[e] ?? ESTADO.nao_pedido;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <T weight="700" style={{ flex: 1 }}>{NOME_FUNCAO[c.funcao]}</T>
        <Pastilha texto={e === 'pausado' && c.ate ? `Em pausa até às ${hora(c.ate)}` : est2.texto} tom={est2.tom} />
      </View>
      <T size={14} muted style={{ marginTop: 8, lineHeight: 20 }}>{EXPLICA_FUNCAO[c.funcao]}</T>
      {e === 'pedido' && quem && <T size={14} style={{ marginTop: 8 }}>{`${quem} pediu-lhe para partilhar isto.`}</T>}
      {(e === 'aceite' || e === 'pausado') && crianca && <T size={13} muted style={{ marginTop: 8 }}>Se pausar ou parar, a família é avisada.</T>}
      {(e === 'aceite' || e === 'pedido') && <Requisito funcao={c.funcao} req={req} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {e === 'pedido' && <><Button label="Aceitar" disabled={a.ocupado} onPress={() => fazer({ tipo: 'aceitar' })} /><Button kind="ghost" label="Recusar" disabled={a.ocupado} onPress={() => fazer({ tipo: 'recusar' })} /></>}
        {(e === 'nao_pedido' || e === 'recusado') && <Button kind="ghost" label="Partilhar" disabled={a.ocupado} onPress={() => fazer({ tipo: 'oferecer' })} />}
        {e === 'aceite' && <>
          <Button kind="ghost" label="Pausar 1 hora" disabled={a.ocupado} onPress={() => fazer({ tipo: 'pausar', ate: Date.now() + 3600_000 })} />
          <Button kind="ghost" label="Até amanhã" disabled={a.ocupado} onPress={() => fazer({ tipo: 'pausar', ate: amanhaAs7() })} />
          <Button kind="ghost" label="Parar" disabled={a.ocupado} onPress={() => fazer({ tipo: 'parar' })} />
        </>}
        {e === 'pausado' && <><Button label="Retomar" disabled={a.ocupado} onPress={() => fazer({ tipo: 'retomar' })} /><Button kind="ghost" label="Parar" disabled={a.ocupado} onPress={() => fazer({ tipo: 'parar' })} /></>}
      </View>
      <Mensagens erro={a.erro} />
    </Card>
  );
}

export function PartilhaScreen() {
  const est = useFamilia();
  const f = familiaActual();
  const { reset } = useNav();
  const { theme } = useTheme();
  const req = useRequisitos();
  const sair = useAccao();
  if (!f || !est.conta) return <Screen title="O que partilho"><T muted>Ainda não pertence a nenhuma família.</T></Screen>;
  const lista = meusConsentimentos(f.id).filter((c) => funcaoPermitida(f.papel, c.funcao));
  const activas = lista.filter((c) => efectivo(c) === 'aceite');
  const crianca = f.papel === 'crianca';
  const ordem = (c: Consentimento) => ['pedido', 'aceite', 'pausado', 'recusado', 'nao_pedido'].indexOf(efectivo(c));
  return (
    <Screen title="O que partilho">
      <Card tone={activas.length ? 'invert' : 'card'}>
        <T weight="700" style={activas.length ? { color: theme.onInvert } : undefined}>{activas.length ? `A partilhar ${activas.length === 1 ? '1 coisa' : `${activas.length} coisas`} com ${est.dados[f.id]?.nome ?? 'a família'}` : 'Não está a partilhar nada'}</T>
        <T size={14} style={{ marginTop: 8, lineHeight: 20, color: activas.length ? theme.onInvert : theme.muted }}>
          {activas.length ? `${activas.map((c) => NOME_FUNCAO[c.funcao]).join(', ')}. A notificação "Família" fica visível enquanto partilha.` : 'Escolha abaixo o que quer partilhar. Pode mudar de ideias a qualquer momento.'}
        </T>
      </Card>
      {[...lista].sort((a, b) => ordem(a) - ordem(b) || FUNCOES.indexOf(a.funcao) - FUNCOES.indexOf(b.funcao)).map((c) => (
        <CartaoFuncao key={c.funcao} fid={f.id} c={c} crianca={crianca} req={req} />
      ))}
      <SectionTitle>Telefone</SectionTitle>
      <Card>
        <Row title="Avisos da Família" subtitle="SOS, chegadas, pedidos" onPress={() => { void pedirAvisos(); abrirDefinicoes('notificacoes'); }} />
        <Row title="Poupança de bateria" subtitle={req.n.semOptimizacao ? 'A Família não é travada pelo Android' : 'Em alguns telefones, a partilha pára sem isto'} onPress={() => abrirDefinicoes('bateria')} />
        <Row title="Autorizações da app" subtitle="Ver ou retirar no Android" onPress={() => abrirDefinicoes('app')} />
      </Card>
      <SectionTitle>Sair</SectionTitle>
      <Card>
        <T size={14} muted style={{ lineHeight: 20 }}>{crianca
          ? 'Pode sair da família. Os responsáveis são avisados e o que partilhou é apagado do servidor.'
          : 'Ao sair, o que partilhou é apagado do servidor e deixa de ver a família.'}</T>
        <Mensagens erro={sair.erro} />
        <Button kind="ghost" label={sair.ocupado ? 'A sair' : 'Sair da família'} style={{ marginTop: 12 }} disabled={sair.ocupado}
          onPress={() => alerta('Sair da família?', 'Deixa de partilhar tudo e de ver a família. Pode voltar com um convite novo.', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Sair', style: 'destructive', onPress: () => sair.correr(async () => { await sairDaFamilia(f.id); reset(); }) },
          ])} />
      </Card>
    </Screen>
  );
}
