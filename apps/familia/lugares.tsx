// Família: lugares combinados (casa, escola, treino) para os avisos de chegada e saída. Os nomes e as posições
// vão cifrados; só quem partilha "Avisos de chegada e saída" faz disparar avisos.
import React, { useState } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import type { ScreenProps } from '@nothing/core/registry';
import { Button, Card, Chip, Chips, EmptyState, Field, Row, Screen, T } from '@nothing/ui/componentes';
import { lugaresActivos } from '@nothing/services/familia/carga';
import { apagarLugar, familiaActual, guardarLugar, responsavel, useFamilia } from '@nothing/services/familia/familia';
import { textoDistancia } from '@nothing/services/familia/geo';
import { posicaoAgora } from '@nothing/services/familia/nativo';
import type { Lugar } from '@nothing/services/familia/tipos';
import { Mensagens, useAccao } from './comum';
import { useVerNoMapa } from './membro';

const RAIOS = [100, 150, 300, 500, 1000];

export function LugaresScreen() {
  const est = useFamilia();
  const f = familiaActual();
  const { go } = useNav();
  if (!f) return <Screen title="Lugares"><T muted>Crie primeiro uma família.</T></Screen>;
  const lista = lugaresActivos(est.dados[f.id] ?? ({ lugares: {} } as any));
  const pode = responsavel(f.papel);
  return (
    <Screen title="Lugares" right={pode ? <Button kind="ghost" label="Novo" onPress={() => go('family', 'lugar', {})} /> : undefined}>
      <T size={14} muted>Avisos quando alguém que partilha os avisos de lugares chega ou sai. Combine os lugares com a família.</T>
      {!lista.length ? (
        <EmptyState title="Sem lugares" hint="Por exemplo casa, escola ou treino." action={pode ? { label: 'Juntar um lugar', onPress: () => go('family', 'lugar', {}) } : undefined} />
      ) : (
        <Card>
          {lista.map((g) => (
            <Row key={g.id} title={g.nome} subtitle={`Raio de ${textoDistancia(g.raio)}, avisa ${[g.chegada && 'chegadas', g.saida && 'saídas'].filter(Boolean).join(' e ') || 'nada'}`}
              onPress={pode ? () => go('family', 'lugar', { id: g.id }) : undefined} />
          ))}
        </Card>
      )}
    </Screen>
  );
}

export function LugarScreen({ params }: ScreenProps) {
  const est = useFamilia();
  const f = familiaActual();
  const { back } = useNav();
  const verNoMapa = useVerNoMapa();
  const antes = f ? est.dados[f.id]?.lugares[String(params?.id ?? '')]?.lugar ?? null : null;
  const [nome, setNome] = useState(antes?.nome ?? '');
  const [raio, setRaio] = useState(antes?.raio ?? 150);
  const [ponto, setPonto] = useState<{ lat: number; lon: number } | null>(antes ? { lat: antes.lat, lon: antes.lon } : null);
  const [chegada, setChegada] = useState(antes?.chegada ?? true);
  const [saida, setSaida] = useState(antes?.saida ?? true);
  const a = useAccao();
  if (!f || !responsavel(f.papel)) return <Screen title="Lugar"><T muted>Só os adultos da família mudam os lugares.</T></Screen>;
  const membrosComLoc = f.membros.filter((m) => est.dados[f.id]?.ultimas[m.userId]);
  const guardar = () => a.correr(async () => {
    if (!nome.trim()) throw new Error('Dê um nome ao lugar.');
    if (!ponto) throw new Error('Escolha onde fica o lugar.');
    const g: Lugar = { id: antes?.id ?? `l${Date.now().toString(36)}`, nome: nome.trim(), lat: ponto.lat, lon: ponto.lon, raio, chegada, saida, membros: antes?.membros ?? [] };
    await guardarLugar(f.id, g);
    back();
  });
  return (
    <Screen title={antes ? antes.nome : 'Novo lugar'}>
      <Field label="Nome" placeholder="Casa, Escola, Treino" value={nome} onChangeText={setNome} maxLength={40} />
      <Card>
        <T weight="700">Onde fica</T>
        <T size={14} muted style={{ marginTop: 4 }}>{ponto ? `${ponto.lat.toFixed(5).replace('.', ',')}; ${ponto.lon.toFixed(5).replace('.', ',')}` : 'Ainda por escolher.'}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          <Button kind="ghost" label="Onde estou agora" disabled={a.ocupado} onPress={() => a.correr(async () => {
            const p = await posicaoAgora(15000);
            if (!p) throw new Error('Sem posição. Autorize a localização e tente ao ar livre.');
            setPonto({ lat: p.lat, lon: p.lon });
          })} />
          {membrosComLoc.map((m) => {
            const l = est.dados[f.id]!.ultimas[m.userId];
            return <Button key={m.userId} kind="ghost" label={`Onde está ${m.nome.split(' ')[0]}`} onPress={() => setPonto({ lat: l.lat, lon: l.lon })} />;
          })}
          {ponto && <Button kind="ghost" label="Ver no mapa" onPress={() => verNoMapa(nome || 'Lugar', ponto.lat, ponto.lon)} />}
        </View>
      </Card>
      <T size={14} weight="600">Raio</T>
      <Chips>{RAIOS.map((r) => <Chip key={r} label={textoDistancia(r)} active={raio === r} onPress={() => setRaio(r)} />)}</Chips>
      <Chips>
        <Chip label="Avisar chegadas" active={chegada} onPress={() => setChegada(!chegada)} />
        <Chip label="Avisar saídas" active={saida} onPress={() => setSaida(!saida)} />
      </Chips>
      <Mensagens erro={a.erro} />
      <Button label={a.ocupado ? 'A guardar' : 'Guardar'} disabled={a.ocupado} onPress={guardar} />
      {antes && <Button kind="ghost" label="Apagar lugar" onPress={() => a.correr(async () => { await apagarLugar(f.id, antes.id); back(); })} />}
    </Screen>
  );
}
