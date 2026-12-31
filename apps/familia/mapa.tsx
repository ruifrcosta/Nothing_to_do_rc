// Família: mapa em radar (sem mosaicos, funciona sem rede) e lista de posições, com abertura nos Mapas.
import React from 'react';
import { Button, Card, Row, Screen, T } from '@nothing/ui/componentes';
import { lugaresActivos } from '@nothing/services/familia/carga';
import { familiaActual, useFamilia } from '@nothing/services/familia/familia';
import { lugarAtual } from '@nothing/services/familia/geo';
import { Radar, haQuanto } from './comum';
import { useVerNoMapa } from './membro';

export function MapaScreen() {
  const est = useFamilia();
  const f = familiaActual();
  const ver = useVerNoMapa();
  if (!f || !est.conta) return <Screen title="Mapa"><T muted>Ainda não pertence a nenhuma família.</T></Screen>;
  const d = est.dados[f.id];
  const lugares = d ? lugaresActivos(d) : [];
  const com = f.membros.filter((m) => m.activo && d?.ultimas[m.userId]);
  const pontos = [
    ...com.map((m) => ({ id: m.userId, nome: m.userId === est.conta!.id ? 'Eu' : m.nome, p: d!.ultimas[m.userId] })),
    ...lugares.map((g) => ({ id: `lugar-${g.id}`, nome: g.nome, p: { lat: g.lat, lon: g.lon } })),
  ];
  return (
    <Screen title="Mapa">
      {pontos.length ? <Card><Radar centro={d?.ultimas[est.conta.id] ?? null} pontos={pontos} altura={320} /></Card> : <T muted>Ninguém partilha a localização, por agora.</T>}
      {com.length > 0 && (
        <Card>
          {com.map((m) => {
            const l = d!.ultimas[m.userId];
            const g = lugarAtual(l, lugares);
            return <Row key={m.userId} title={m.nome} subtitle={`${g ? `Em ${g.nome}, ` : ''}${haQuanto(l.t)}`} right={<Button kind="ghost" label="Mapa" onPress={() => ver(m.nome, l.lat, l.lon)} />} />;
          })}
        </Card>
      )}
      <T size={12} muted>O radar mostra distâncias e direcções a partir de si. O mapa completo abre nos Mapas do NOTHING ou no OpenStreetMap.</T>
    </Screen>
  );
}
