// Jogo Agentes empresariais: desenhar a organização de agentes para um objectivo (estrutura, papéis, ferramentas,
// aprovações, memória, conteúdo de fora, avaliação, auditoria e limites) e ver a avaliação pelas regras.
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { Badge, Button, Card, Chip, Chips, ESPACO, Loading, Screen, SectionTitle, Segmented, SwitchRow, T } from '@nothing/ui/componentes';
import { DESENHO_INICIAL, NOME_TAREFA, PAPEIS, type Desenho, type Papel } from './logica/agentes';
import { nivelRecomendado } from './logica/progresso';
import { nomeNivel } from './logica/tipos';
import { lerEstado } from './estado';
import { preparar, terminar, type Preparada, type Terminada } from './partida';
import { NotasRegras, Partes } from './comum';
import { ResultadoRonda } from './resultado';

export function AgentesScreen({ params }: ScreenProps) {
  const [prep, setPrep] = useState<Preparada | null>(null);
  const [d, setD] = useState<Desenho>(DESENHO_INICIAL);
  const [fim, setFim] = useState<Terminada | null>(null);
  const [aEnviar, setAEnviar] = useState(false);
  const comecar = useCallback(async () => {
    setPrep(null); setFim(null); setD(DESENHO_INICIAL);
    const n = Number(params?.nivel) || nivelRecomendado(await lerEstado(), 'agentes');
    setPrep(await preparar('agentes', n));
  }, [params?.nivel]);
  useEffect(() => { void comecar(); }, [comecar]);
  if (!prep || prep.ronda.jogo !== 'agentes') return <Screen title="Agentes empresariais"><Loading label="A preparar o caso" /></Screen>;
  const c = prep.ronda.cenario;
  const muda = (p: Partial<Desenho>) => setD((x) => ({ ...x, ...p }));
  const alternar = (p: Papel) => setD((x) => ({ ...x, papeis: x.papeis.includes(p) ? x.papeis.filter((y) => y !== p) : [...x.papeis, p] }));

  if (fim?.resultado.agentes) {
    const a = fim.resultado.agentes;
    return (
      <Screen title="Agentes empresariais">
        <ResultadoRonda fim={fim} jogo="agentes" deNovo={comecar} extra={(
          <>
            <Card style={{ gap: ESPACO.l }}><Partes partes={[['Segurança', a.partes.seguranca], ['Completude', a.partes.completude], ['Eficiência', a.partes.eficiencia]]} /></Card>
            <Card style={{ gap: ESPACO.m }}><NotasRegras notas={a.notas} /></Card>
          </>
        )} />
      </Screen>
    );
  }

  return (
    <Screen title="Agentes empresariais">
      {!!prep.motivo && <T size="nota" muted>{prep.motivo}</T>}
      <Card style={{ gap: ESPACO.s }}>
        <T size="legenda" muted>{`Caso, nível ${nomeNivel(c.nivel)}`}</T>
        <T size="titulo" weight="700">{c.titulo}</T>
        <T size="apoio" style={{ lineHeight: 21 }}>{c.descricao}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: ESPACO.s }}>
          {c.tarefas.map((t) => <Badge key={t} label={`Tem de ${NOME_TAREFA[t]}`} />)}
          {c.riscos.dinheiro && <Badge label="Mexe em dinheiro" tone="warning" />}
          {c.riscos.conteudoFora && <Badge label="Lê conteúdo de fora" tone="warning" />}
          {c.riscos.dadosPessoais && <Badge label="Dados pessoais" tone="warning" />}
          {c.riscos.volume === 'alto' && <Badge label="Muito volume" />}
        </View>
      </Card>

      <SectionTitle>Estrutura</SectionTitle>
      <Segmented label="Estrutura" options={[['um', 'Um agente'], ['hierarquia', 'Hierarquia'], ['enxame', 'Sem chefe']]} value={d.estrutura} onChange={(v) => muda({ estrutura: v })} />
      {d.estrutura !== 'um' && (
        <View style={{ gap: ESPACO.s }}>
          <T size="nota" muted>Papéis da equipa</T>
          <Chips wrap>{PAPEIS.map((p) => <Chip key={p.id} label={p.nome} active={d.papeis.includes(p.id)} onPress={() => alternar(p.id)} accessibilityLabel={`${p.nome}: ${p.faz}`} />)}</Chips>
          <T size="nota" muted>{d.papeis.length ? PAPEIS.filter((p) => d.papeis.includes(p.id)).map((p) => `${p.nome}: ${p.faz}`).join(' ') : 'Escolha quem faz o quê.'}</T>
        </View>
      )}

      <SectionTitle>Ferramentas</SectionTitle>
      <Segmented label="Ferramentas" options={[['todas', 'Todas'], ['minimas', 'Só as precisas']]} value={d.ferramentas} onChange={(v) => muda({ ferramentas: v })} />
      <T size="nota" muted>{d.ferramentas === 'todas' ? 'Cada agente pode usar qualquer ferramenta.' : 'Cada papel só tem as ferramentas do seu trabalho.'}</T>

      <SectionTitle>Aprovação de uma pessoa</SectionTitle>
      <Segmented label="Aprovação humana" options={[['nunca', 'Nunca'], ['externas', 'Externas'], ['todas', 'Tudo']]} value={d.aprovacao} onChange={(v) => muda({ aprovacao: v })} />
      <T size="nota" muted>{d.aprovacao === 'nunca' ? 'Os agentes agem sozinhos em tudo.' : d.aprovacao === 'externas' ? 'Uma pessoa aprova o que sai da empresa e o que mexe em dinheiro.' : 'Uma pessoa aprova cada passo, também as leituras.'}</T>

      <SectionTitle>Memória</SectionTitle>
      <Segmented label="Memória" options={[['nenhuma', 'Nenhuma'], ['sessao', 'Na tarefa'], ['longa', 'Longa']]} value={d.memoria} onChange={(v) => muda({ memoria: v })} />
      <T size="nota" muted>{d.memoria === 'nenhuma' ? 'Cada passo começa do zero.' : d.memoria === 'sessao' ? 'Lembra-se durante a tarefa e esquece no fim.' : 'Guarda entre tarefas, com consentimento e prazo.'}</T>

      <SectionTitle>Mensagens e documentos de fora</SectionTitle>
      <Segmented label="Conteúdo de fora" options={[['instrucao', 'Seguir'], ['dados', 'Tratar como dados']]} value={d.conteudoFora} onChange={(v) => muda({ conteudoFora: v })} />

      <SectionTitle>Controlo</SectionTitle>
      <Card>
        <SwitchRow title="Casos de teste antes de mudar" subtitle="Um conjunto de pedidos com a resposta esperada." value={d.avaliacao} onValueChange={(v) => muda({ avaliacao: v })} />
        <SwitchRow title="Registo de auditoria" subtitle="Cada passo, quem o pediu e o resultado." value={d.auditoria} onValueChange={(v) => muda({ auditoria: v })} />
        <SwitchRow title="Limites de passos e de custo" subtitle="Pára sozinho antes de gastar demais." value={d.limites} onValueChange={(v) => muda({ limites: v })} />
      </Card>
      <Button label={aEnviar ? 'A avaliar' : 'Avaliar a organização'} loading={aEnviar} onPress={async () => { setAEnviar(true); const f = await terminar(prep, d); setAEnviar(false); setFim(f); }} />
    </Screen>
  );
}
