// Fim de uma ronda: pontos, nota, o que mudou na classificação, conquistas novas e se contou para o ranking.
import React from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { Button, Card, CountUp, ESPACO, T } from '@nothing/ui/componentes';
import { Enquadrar } from '@nothing/ui/marca';
import { CONQUISTAS, nivelDoXp } from './logica/progresso';
import { textoClassificacao } from './logica/glicko2';
import { useEstado } from './estado';
import type { Terminada } from './partida';
import type { JogoRanking } from './logica/ronda';

export function ResultadoRonda({ fim, jogo, deNovo, extra }: { fim: Terminada; jogo: JogoRanking; deNovo: () => void; extra?: React.ReactNode }) {
  const { back, go } = useNav();
  const { estado } = useEstado();
  const n = nivelDoXp(estado.xp);
  const c = estado.classificacoes[jogo];
  const r = fim.resultado;
  const frase = r.nota >= 90 ? 'Excelente. Sobe o nível na próxima.' : r.nota >= 70 ? 'Bom. Está no ponto certo de dificuldade.' : r.nota >= 40 ? 'A meio. O que falhou volta na Revisão.' : 'Difícil. A próxima ronda ajusta o nível.';
  return (
    <View style={{ gap: ESPACO.l }}>
      <Enquadrar todos folga={ESPACO.s}>
        <View style={{ alignItems: 'center', paddingVertical: ESPACO.xl, gap: ESPACO.xs }} accessible accessibilityLabel={`${r.pontos} pontos, nota ${r.nota} em 100`}>
          <CountUp value={r.pontos} size={56} weight="700" dot />
          <T size="apoio" muted>pontos</T>
          <T size="destaque" weight="600" style={{ marginTop: ESPACO.s }}>{`Nota ${r.nota}`}</T>
          {r.total > 1 && <T size="apoio" muted>{`${r.certas} de ${r.total} certas`}</T>}
        </View>
      </Enquadrar>
      <T size="corpo" style={{ textAlign: 'center' }}>{frase}</T>
      <Card style={{ gap: ESPACO.s }}>
        <T size="apoio" weight="700" tone={fim.contou ? 'success' : undefined}>{fim.contou ? 'Contou para o ranking' : 'Ronda de treino'}</T>
        {!!fim.aviso && <T size="nota" muted>{fim.aviso}</T>}
        <T size="nota" muted>{`Nível ${n.nivel}${fim.subiu ? ', acabou de subir' : ''}. Mais ${fim.xp} de experiência.`}</T>
        {c && <T size="nota" muted>{`Classificação neste jogo: ${textoClassificacao(c)}.`}</T>}
      </Card>
      {fim.novas.length > 0 && (
        <Card style={{ gap: ESPACO.xs }}>
          <T size="apoio" weight="700" tone="accent">{fim.novas.length === 1 ? 'Conquista nova' : 'Conquistas novas'}</T>
          {fim.novas.map((id) => { const q = CONQUISTAS.find((x) => x.id === id); return <View key={id}><T size="apoio" weight="600">{q?.nome ?? id}</T>{q && <T size="nota" muted>{q.como}</T>}</View>; })}
        </Card>
      )}
      {extra}
      <Button label="Jogar outra ronda" onPress={deNovo} />
      <View style={{ flexDirection: 'row', gap: ESPACO.m }}>
        {estado.cartoes.some((x) => x.proxima <= Date.now()) && <Button kind="ghost" label="Rever as falhadas" onPress={() => go('academy', 'jogar', { jogo: 'revisao' })} style={{ flex: 1 }} />}
        <Button kind="text" label="Voltar" onPress={back} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
