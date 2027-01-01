// Progresso: nível e experiência, dias seguidos, a árvore de competências com a mestria de cada uma, a classificação
// de cada jogo e as conquistas.
import React from 'react';
import { View } from 'react-native';
import { Card, ESPACO, Progress, Row, Screen, SectionTitle, T, alerta, aviso } from '@nothing/ui/componentes';
import { useNav } from '@nothing/core/nav';
import { COMPETENCIAS, JOGOS, nomeNivel } from './logica/tipos';
import { CONQUISTAS, diasSeguidos, nivelDoXp, nivelRecomendado, nomeMestria } from './logica/progresso';
import { textoClassificacao } from './logica/glicko2';
import { apagarProgresso, useEstado } from './estado';

export function ProgressoScreen() {
  const { estado } = useEstado();
  const { go } = useNav();
  const n = nivelDoXp(estado.xp);
  const s = diasSeguidos(estado.dias, Date.now());
  return (
    <Screen title="Progresso">
      <Card style={{ gap: ESPACO.s }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: ESPACO.s }}>
          <T size="grande" weight="700">{`Nível ${n.nivel}`}</T>
          <T size="apoio" muted>{`${estado.xp} de experiência`}</T>
        </View>
        <Progress value={n.fraccao} label={`Nível ${n.nivel}: ${Math.round(n.fraccao * 100)}% até ao seguinte`} />
        <T size="nota" muted>{`Faltam ${n.proximo - estado.xp} para o nível ${n.nivel + 1}. ${s.dias ? `${s.dias} ${s.dias === 1 ? 'dia seguido' : 'dias seguidos'}` : 'Sem série activa'}; ${s.descansos} ${s.descansos === 1 ? 'dia de descanso guardado' : 'dias de descanso guardados'}.`}</T>
      </Card>

      <SectionTitle>Competências</SectionTitle>
      <Card>
        {COMPETENCIAS.map((c) => {
          const m = estado.mestria[c.id];
          return (
            <Row key={c.id} title={c.nome} subtitle={m && m.n >= 5 ? `${nomeMestria(m)}, ${Math.round(m.ema * 100)}% nas últimas ${Math.min(m.n, 20)} respostas` : c.resumo}
              value={nomeMestria(m)} />
          );
        })}
      </Card>

      <SectionTitle>Classificação por jogo</SectionTitle>
      <Card>
        {JOGOS.filter((j) => j.ranking).map((j) => {
          const c = estado.classificacoes[j.id];
          return <Row key={j.id} title={j.nome} subtitle={c ? `Classificação ${textoClassificacao(c)}. Próximo nível: ${nomeNivel(nivelRecomendado(estado, j.id))}.` : 'Ainda sem rondas.'} onPress={() => go('academy', j.id === 'arq' || j.id === 'agentes' || j.id === 'nback' ? j.id : 'jogar', { jogo: j.id })} />;
        })}
      </Card>
      <T size="nota" muted>A classificação usa o Glicko-2: sobe quando acerta perguntas difíceis, e o número depois de ± mostra a incerteza, que encolhe com mais rondas.</T>

      <SectionTitle>Conquistas</SectionTitle>
      <Card>
        {CONQUISTAS.map((q) => <Row key={q.id} title={q.nome} subtitle={q.como} value={estado.conquistas[q.id] ? 'Feita' : undefined} />)}
      </Card>

      <Card>
        <Row title="Apagar o progresso neste telefone" destructive onPress={() => alerta('Apagar o progresso?', 'Apaga a experiência, as séries, as classificações, os cartões de revisão e as conquistas deste telefone. Os rankings no servidor não mudam.', [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Apagar', style: 'destructive', onPress: async () => { await apagarProgresso(); aviso('Progresso apagado'); } },
        ])} />
      </Card>
    </Screen>
  );
}
