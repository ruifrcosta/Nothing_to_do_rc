// Academia FDAIE: ecrã principal. Nível e série em cima, o plano de hoje do Treinador, os jogos e as ligações para o
// progresso, os rankings e a conta. Calmo: nada pisca, a série não castiga um dia sem treino.
import React from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { Attribution, Card, ESPACO, Loading, Progress, Row, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { TresBarras } from '@nothing/ui/marca';
import { useAi } from '@nothing/services/ai';
import { ModelLink } from '@nothing/services/solo/launcherOnly';
import { JOGOS, nomeCompetencia, nomeJogo, nomeNivel, type Jogo } from './logica/tipos';
import { diasSeguidos, nivelDoXp, nivelRecomendado } from './logica/progresso';
import { plano } from './logica/treinador';
import { paraRever } from './logica/fsrs';
import { useEstado } from './estado';

/** Ecrã de cada jogo. */
export function destino(j: Jogo): [string, Record<string, unknown>] {
  if (j === 'arq' || j === 'agentes' || j === 'nback' || j === 'feynman') return [j, {}];
  return ['jogar', { jogo: j }];
}

export function InicioScreen() {
  const { go } = useNav();
  const ai = useAi();
  const { estado, pronto } = useEstado();
  if (!pronto) return <Screen title="Academia FDAIE"><Loading label="A abrir a Academia" /></Screen>;
  const agora = Date.now();
  const n = nivelDoXp(estado.xp);
  const s = diasSeguidos(estado.dias, agora);
  const passos = plano(estado, agora);
  const rever = paraRever(estado.cartoes, agora).length;
  const abrir = (j: Jogo, nivel?: number) => { const [ecra, p] = destino(j); go('academy', ecra, nivel ? { ...p, nivel } : p); };

  return (
    <Screen title="Academia FDAIE" subtitle="Domine as tecnologias que usa e explique-as como FDAIE">
      <Card style={{ gap: ESPACO.m }} onPress={() => go('academy', 'progresso')} accessibilityLabel={`Nível ${n.nivel}, ${estado.xp} de experiência, ${s.dias} dias seguidos. Abrir o progresso.`}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: ESPACO.l }}>
          <View style={{ flex: 1, gap: ESPACO.xs }}>
            <T size="legenda" muted>Nível</T>
            <T size="grande" weight="700">{String(n.nivel)}</T>
          </View>
          <View style={{ flex: 1, gap: ESPACO.xs }}>
            <T size="legenda" muted>Dias seguidos</T>
            <T size="grande" weight="700">{String(s.dias)}</T>
          </View>
          <View style={{ flex: 1, gap: ESPACO.xs }}>
            <T size="legenda" muted>Para rever</T>
            <T size="grande" weight="700" tone={rever ? 'accent' : undefined}>{String(rever)}</T>
          </View>
        </View>
        <Progress value={n.fraccao} label={`Experiência: ${Math.round(n.fraccao * 100)}% até ao nível ${n.nivel + 1}`} />
        <T size="nota" muted>{s.hoje ? 'Já treinou hoje.' : s.dias ? 'Ainda não treinou hoje; a série espera por si até amanhã.' : 'Três minutos por dia chegam para começar.'}</T>
      </Card>

      <SectionTitle>Plano de hoje</SectionTitle>
      <Card>
        {passos.map((p, i) => (
          <Row key={`${p.jogo}-${i}`} title={p.competencia ? `${nomeJogo(p.jogo)}: ${nomeCompetencia(p.competencia)}` : nomeJogo(p.jogo)}
            subtitle={p.porque} value={p.nivel ? nomeNivel(p.nivel) : undefined} onPress={() => abrir(p.jogo, p.nivel || undefined)} />
        ))}
      </Card>
      {!ai.ready && (
        <View style={{ gap: ESPACO.s }}>
          <T size="nota" muted>O plano vem das suas respostas. Com o modelo do telefone, o Treinador também explica cada resposta e avalia as suas explicações.</T>
          <ModelLink label="Treinador com o modelo" kind="ghost" style={{ alignSelf: 'flex-start' }} />
        </View>
      )}

      <SectionTitle>Jogos</SectionTitle>
      <Card>
        {JOGOS.map((j) => (
          <Row key={j.id} title={j.nome} subtitle={`${j.resumo} ${j.minutos}.`}
            value={j.ranking ? nomeNivel(nivelRecomendado(estado, j.id)) : j.id === 'revisao' && rever ? String(rever) : undefined}
            onPress={() => abrir(j.id)} />
        ))}
      </Card>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: ESPACO.s, marginTop: ESPACO.s }}>
        <TresBarras altura={10} />
        <T size="legenda" muted>A sua evolução</T>
      </View>
      <Card>
        <Row title="Progresso" subtitle="Competências, classificações e conquistas." onPress={() => go('academy', 'progresso')} />
        <Row title="Rankings" subtitle="Semana, sempre, por jogo, por área e entre amigos." onPress={() => go('academy', 'ranking')} />
        <Row title="Conta e alcunha" subtitle="Para contar nos rankings. Só a alcunha aparece." onPress={() => go('academy', 'conta')} />
      </Card>
      <Attribution>Treinar melhora as tarefas treinadas e o que sabe explicar. A investigação não mostra que jogos de treino cerebral subam o QI em geral; ver Fontes e licenças.</Attribution>
    </Screen>
  );
}
