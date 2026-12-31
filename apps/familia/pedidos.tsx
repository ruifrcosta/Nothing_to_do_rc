// Família: pedidos de autorização. A criança pede uma app ou mais tempo; um adulto aprova ou recusa.
import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Chip, Chips, EmptyState, Field, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { activa } from '@nothing/services/familia/consentimento';
import { decidirPedido, familiaActual, meusConsentimentos, pedirAutorizacao, responsavel, useFamilia } from '@nothing/services/familia/familia';
import type { Pedido } from '@nothing/services/familia/tipos';
import { Mensagens, haQuanto, useAccao } from './comum';

function CartaoPedido({ fid, p, nome, decidir }: { fid: string; p: Pedido; nome: string; decidir: boolean }) {
  const [min, setMin] = useState(p.minutos ?? 15);
  const a = useAccao();
  const titulo = p.tipo === 'app' ? `Usar ${p.nomeApp ?? 'uma app'}` : `Mais ${min} min${p.nomeApp ? ` em ${p.nomeApp}` : ''}`;
  const estado = p.aprovado === null ? 'À espera' : p.aprovado ? 'Aprovado' : 'Recusado';
  return (
    <Card>
      <T weight="700">{titulo}</T>
      <T size={13} muted style={{ marginTop: 4 }}>{`${nome}, ${haQuanto(p.em)}. ${estado}.`}</T>
      {!!p.nota && <T size={14} style={{ marginTop: 8 }}>{`"${p.nota}"`}</T>}
      {decidir && p.aprovado === null && (
        <>
          {p.tipo === 'tempo' && <Chips>{[15, 30, 60].map((m) => <Chip key={m} label={`${m} min`} active={min === m} onPress={() => setMin(m)} />)}</Chips>}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button label="Aprovar" disabled={a.ocupado} onPress={() => a.correr(async () => { await decidirPedido(fid, p, true, min); })} />
            <Button kind="ghost" label="Recusar" disabled={a.ocupado} onPress={() => a.correr(async () => { await decidirPedido(fid, p, false); })} />
          </View>
          <Mensagens erro={a.erro} />
        </>
      )}
    </Card>
  );
}

export function PedidosScreen() {
  const est = useFamilia();
  const f = familiaActual();
  const [nota, setNota] = useState('');
  const [min, setMin] = useState(15);
  const a = useAccao();
  if (!f || !est.conta) return <Screen title="Pedidos"><T muted>Ainda não pertence a nenhuma família.</T></Screen>;
  const d = est.dados[f.id];
  const eu = est.conta.id;
  const nome = (id: string) => f.membros.find((m) => m.userId === id)?.nome ?? 'Alguém';
  const pedidos = [...(d?.pedidos ?? [])].sort((x, y) => (x.aprovado === null ? 0 : 1) - (y.aprovado === null ? 0 : 1) || y.em - x.em);
  const souCrianca = f.papel === 'crianca';
  const meus = pedidos.filter((p) => p.de === eu);
  const podePedir = souCrianca && activa(meusConsentimentos(f.id), 'aprovacoes');
  return (
    <Screen title="Pedidos">
      {souCrianca && (
        <Card>
          <T weight="700">Pedir mais tempo</T>
          {podePedir ? (
            <>
              <Chips>{[15, 30, 60].map((m) => <Chip key={m} label={`${m} min`} active={min === m} onPress={() => setMin(m)} />)}</Chips>
              <Field label="Porquê (opcional)" value={nota} onChangeText={setNota} maxLength={200} placeholder="Por exemplo: trabalho da escola" />
              <Mensagens erro={a.erro} info={a.info} />
              <Button label="Enviar pedido" disabled={a.ocupado} style={{ marginTop: 8 }} onPress={() => a.correr(async () => {
                await pedirAutorizacao(f.id, { tipo: 'tempo', pacote: null, nome: null, minutos: min, nota: nota.trim() || null });
                setNota('');
                return 'Pedido enviado à família.';
              })} />
            </>
          ) : <T size={14} muted style={{ marginTop: 8 }}>Para pedir, aceite primeiro "Pedidos de autorização" em O que partilho.</T>}
        </Card>
      )}
      {responsavel(f.papel) && (
        <>
          <SectionTitle>Para decidir</SectionTitle>
          {pedidos.filter((p) => p.de !== eu).length === 0 && <EmptyState title="Sem pedidos" hint="Quando uma criança pedir mais tempo ou uma app, aparece aqui." />}
          {pedidos.filter((p) => p.de !== eu).map((p) => <CartaoPedido key={p.id} fid={f.id} p={p} nome={nome(p.de)} decidir />)}
        </>
      )}
      {souCrianca && meus.length > 0 && (
        <>
          <SectionTitle>Os meus pedidos</SectionTitle>
          {meus.map((p) => <CartaoPedido key={p.id} fid={f.id} p={p} nome="Eu" decidir={false} />)}
        </>
      )}
    </Screen>
  );
}
