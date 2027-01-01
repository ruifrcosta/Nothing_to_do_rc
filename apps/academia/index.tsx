// Academia FDAIE: jogos curtos para dominar tecnologias e compatibilidades, arquitectura de sistemas e de agentes,
// explicar como FDAIE, diagnosticar e raciocinar, com revisão espaçada (FSRS), classificação por jogo (Glicko-2),
// rankings validados no servidor e o Treinador FDAIE. Desenho e investigação em docs/ACADEMIA.md.
import React from 'react';
import { registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { Card, ESPACO, T } from '@nothing/ui/componentes';
import { InicioScreen } from './inicio';
import { JogarScreen } from './jogar';
import { ArqScreen } from './arq';
import { AgentesScreen } from './agentes';
import { FeynmanScreen } from './feynman';
import { NBackScreen } from './nback';
import { ProgressoScreen } from './progresso';
import { RankingScreen } from './ranking';
import { ContaScreen } from './conta';
import { useEstado } from './estado';
import { plano } from './logica/treinador';
import { paraRever } from './logica/fsrs';
import { nomeJogo, JOGOS } from './logica/tipos';
import { foldTrim } from '@nothing/core/texto';
import './tools';

/** Cartão do ecrã inicial: o primeiro passo do plano de hoje. */
function AcademiaCard() {
  const { go } = useNav();
  const { estado, pronto } = useEstado();
  if (!pronto || !estado.historico.length) return null;
  const p = plano(estado, Date.now())[0];
  const rever = paraRever(estado.cartoes, Date.now()).length;
  const linha = rever ? `${rever} para rever hoje` : p ? `Hoje: ${nomeJogo(p.jogo)}` : 'Três minutos de treino';
  return (
    <Card onPress={() => go('academy')} accessibilityLabel={`Academia FDAIE. ${linha}`} style={{ gap: ESPACO.xs }}>
      <T weight="700">Academia FDAIE</T>
      <T size="apoio" muted>{linha}</T>
    </Card>
  );
}

registerModule({
  id: 'academy',
  en: { title: "FDAIE Academy", tagline: "Short training to master technology and architecture" },
  title: 'Academia FDAIE',
  glyph: 'A',
  tagline: 'Treino curto para dominar tecnologias e arquitectura',
  order: 13,
  screens: {
    index: InicioScreen,
    jogar: JogarScreen,
    arq: ArqScreen,
    agentes: AgentesScreen,
    feynman: FeynmanScreen,
    nback: NBackScreen,
    progresso: ProgressoScreen,
    ranking: RankingScreen,
    conta: ContaScreen,
  },
  HomeCard: AcademiaCard,
  search: async (q) => {
    const f = foldTrim(q);
    if (f.length < 3) return [];
    return JOGOS.filter((j) => foldTrim(`${j.nome} ${j.resumo}`).includes(f)).slice(0, 3).map((j) => ({
      id: `academy:${j.id}`, moduleId: 'academy', title: j.nome, subtitle: j.resumo,
      screen: j.id === 'arq' || j.id === 'agentes' || j.id === 'nback' || j.id === 'feynman' ? j.id : 'jogar', params: { jogo: j.id },
    }));
  },
  sources: [
    { name: 'Compatibilidades: Expo, React Native, Next.js, Node.js, Django e Android', url: 'https://docs.expo.dev/versions/latest/', licence: 'Factos das páginas oficiais, verificados a 1 de Janeiro de 2027; fonte e data em cada pergunta' },
    { name: 'FSRS (open-spaced-repetition)', url: 'https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm', licence: 'Algoritmo publicado; pesos por omissão do ts-fsrs, MIT' },
    { name: 'Glicko-2 (Mark Glickman)', url: 'http://www.glicko.net/glicko/glicko2.pdf', licence: 'Descrição pública do algoritmo' },
    { name: 'Treino cerebral e QI', url: 'https://doi.org/10.1177/1529100616661983', licence: 'Simons e outros, 2016: o treino melhora as tarefas treinadas, sem prova de ganhos gerais' },
    { name: 'Neon (projecto FDAIE)', url: 'https://neon.com/', licence: 'Conta, alcunha e rankings; as respostas e as explicações não saem do telefone' },
  ],
});
