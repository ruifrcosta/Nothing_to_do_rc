// Jogo Arquitectura: o cenário em cima, os blocos por camada, o custo à vista e a avaliação pelas regras no fim.
// Tocar num bloco junta-o; tocar de novo passa a duas e três instâncias (tiram o ponto único de falha) e depois tira-o.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useTheme } from '@nothing/core/theme';
import { Badge, Button, Card, ESPACO, Loading, Progress, Row, Screen, SectionTitle, T, alerta } from '@nothing/ui/componentes';
import { BLOCOS, CAMADAS, bloco, custoDe, montagemDe, type CenarioArq, type Montagem } from './logica/arquitectura';
import { nivelRecomendado } from './logica/progresso';
import { nomeNivel } from './logica/tipos';
import { lerEstado } from './estado';
import { preparar, terminar, type Preparada, type Terminada } from './partida';
import { NotasRegras, Partes } from './comum';
import { ResultadoRonda } from './resultado';

const NOME_DISP = { alta: 'Alta disponibilidade', media: 'Disponibilidade média', baixa: 'Pode parar de vez em quando' } as const;
const NOME_LEIT = { muitas: 'Muitas leituras', medias: 'Leituras médias', poucas: 'Poucas leituras' } as const;

export function Cenario({ c }: { c: CenarioArq }) {
  return (
    <Card style={{ gap: ESPACO.s }}>
      <T size="legenda" muted>{`Cenário, nível ${nomeNivel(c.nivel)}`}</T>
      <T size="titulo" weight="700">{c.titulo}</T>
      <T size="apoio" style={{ lineHeight: 21 }}>{c.descricao}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: ESPACO.s, marginTop: ESPACO.xs }}>
        <Badge label={NOME_DISP[c.disponibilidade]} tone={c.disponibilidade === 'alta' ? 'accent' : 'neutral'} />
        <Badge label={NOME_LEIT[c.leituras]} />
        <Badge label={`Orçamento ${c.orcamento}`} />
        {c.sensivel && <Badge label="Dados sensíveis" tone="warning" />}
      </View>
    </Card>
  );
}

function Quadro({ m, setM }: { m: Montagem; setM: (f: (m: Montagem) => Montagem) => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: ESPACO.l }}>
      {CAMADAS.map((cam) => (
        <View key={cam.id} style={{ gap: ESPACO.s }}>
          <SectionTitle>{cam.nome}</SectionTitle>
          <Card>
            {BLOCOS.filter((b) => b.camada === cam.id).map((b) => {
              const n = m[b.id] ?? 0;
              const falta = b.precisa && !m[b.precisa] ? ` Precisa de ${bloco(b.precisa)?.nome}.` : '';
              const proximo = n >= 3 ? 0 : n + 1;
              const estado = n ? `${n} ${n === 1 ? 'instância' : 'instâncias'}. ` : '';
              return (
                <Row key={b.id} title={b.nome} subtitle={`${estado}${b.resumo} Custo ${b.custo}.${falta}`}
                  left={<View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: n ? theme.accent : theme.line }} />}
                  right={n ? <Badge label={`× ${n}`} tone="accent" /> : <T size="apoio" tone="accent">Juntar</T>}
                  onPress={() => setM((x) => { const y = { ...x }; if (proximo) y[b.id] = proximo; else delete y[b.id]; return y; })}
                  accessibilityHint={n === 0 ? 'Junta o bloco ao sistema.' : n < 3 ? `Passa a ${n + 1} instâncias.` : 'Tira o bloco do sistema.'} />
              );
            })}
          </Card>
        </View>
      ))}
    </View>
  );
}

export function ArqScreen({ params }: ScreenProps) {
  const [prep, setPrep] = useState<Preparada | null>(null);
  const [m, setM] = useState<Montagem>({});
  const [fim, setFim] = useState<Terminada | null>(null);
  const [aEnviar, setAEnviar] = useState(false);
  const comecar = useCallback(async () => {
    setPrep(null); setFim(null); setM({});
    const n = Number(params?.nivel) || nivelRecomendado(await lerEstado(), 'arq');
    setPrep(await preparar('arq', n));
  }, [params?.nivel]);
  useEffect(() => { void comecar(); }, [comecar]);
  const custo = useMemo(() => custoDe(m), [m]);
  if (!prep || prep.ronda.jogo !== 'arq') return <Screen title="Arquitectura"><Loading label="A preparar o cenário" /></Screen>;
  const c = prep.ronda.cenario;
  const avaliar = async () => {
    if (!Object.keys(m).length) return alerta('O sistema está vazio', 'Junte pelo menos os blocos que tratam dos requisitos do cenário.');
    setAEnviar(true);
    const f = await terminar(prep, m);
    setAEnviar(false);
    setFim(f);
  };
  if (fim?.resultado.arq) {
    const a = fim.resultado.arq;
    const ref = montagemDe(c.referencia);
    return (
      <Screen title="Arquitectura">
        <ResultadoRonda fim={fim} jogo="arq" deNovo={comecar} extra={(
          <>
            <Card style={{ gap: ESPACO.l }}>
              <Partes partes={[['Requisitos cobertos', a.partes.cobertura], ['Resiliência', a.partes.resiliencia], ['Custo', a.partes.custo], ['Latência', a.partes.latencia]]} />
            </Card>
            <Card style={{ gap: ESPACO.m }}><NotasRegras notas={a.notas} /></Card>
            <Card style={{ gap: ESPACO.s }}>
              <T size="apoio" weight="700">Uma solução de referência</T>
              <T size="apoio" muted style={{ lineHeight: 21 }}>{Object.entries(ref).map(([id, n]) => `${bloco(id)?.nome}${n > 1 ? ` (${n})` : ''}`).join(', ')}.</T>
              <T size="nota" muted>{`Custa ${custoDe(ref)} para um orçamento de ${c.orcamento}. Há outras soluções certas: as regras avaliam o que o sistema faz, não a lista exacta.`}</T>
            </Card>
          </>
        )} />
      </Screen>
    );
  }
  return (
    <Screen title="Arquitectura">
      {!!prep.motivo && <T size="nota" muted>{prep.motivo}</T>}
      <Cenario c={c} />
      <Card style={{ gap: ESPACO.s }}>
        <View style={{ flexDirection: 'row' }}>
          <T size="apoio" style={{ flex: 1 }}>Custo do sistema</T>
          <T size="apoio" weight="700" tone={custo > c.orcamento ? 'danger' : undefined}>{`${custo} de ${c.orcamento}`}</T>
        </View>
        <Progress value={Math.min(1, custo / c.orcamento)} tone={custo > c.orcamento ? 'danger' : 'accent'} label={`Custo ${custo} de ${c.orcamento}`} />
        <T size="nota" muted>{`Requisitos: ${c.requisitos.map((r) => r.porque).join('; ')}.`}</T>
      </Card>
      <T size="nota" muted>Toque num bloco para o juntar. Toque de novo para duas ou três instâncias, e outra vez para o tirar.</T>
      <Quadro m={m} setM={setM} />
      <Button label={aEnviar ? 'A avaliar' : 'Avaliar o sistema'} loading={aEnviar} onPress={avaliar} />
    </Screen>
  );
}
