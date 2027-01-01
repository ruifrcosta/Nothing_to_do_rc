// Memória dupla (dual n-back): posição num quadro 3 por 3 e letra, um passo a cada 2,5 segundos. Carregar em
// "Mesma posição" ou "Mesma letra" quando bate com o que apareceu n passos antes. Botões em baixo, para uma mão.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, ESPACO, Loading, MARGEM, Progress, Screen, Stepper, T, tap } from '@nothing/ui/componentes';
import { nivelRecomendado } from './logica/progresso';
import type { RespostaNBack } from './logica/raciocinio';
import { lerEstado } from './estado';
import { preparar, terminar, type Preparada, type Terminada } from './partida';
import { ResultadoRonda } from './resultado';

const PASSO_MS = 2500;

export function NBackScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const [n, setN] = useState<number>(Number(params?.nivel) || 0);
  const [prep, setPrep] = useState<Preparada | null>(null);
  const [passo, setPasso] = useState(-1);
  const [marca, setMarca] = useState<RespostaNBack>([false, false]);
  const resp = useRef<RespostaNBack[]>([]);
  const marcaRef = useRef<RespostaNBack>([false, false]);
  const [fim, setFim] = useState<Terminada | null>(null);
  const [aEnviar, setAEnviar] = useState(false);

  useEffect(() => { if (!n) lerEstado().then((e) => setN(Math.min(3, nivelRecomendado(e, 'nback')))); }, []);

  const comecar = useCallback(async () => {
    setFim(null); setPasso(-1); resp.current = []; marcaRef.current = [false, false]; setMarca([false, false]);
    const p = await preparar('nback', n || 2);
    setPrep(p);
    setPasso(0);
  }, [n]);

  useEffect(() => {
    if (!prep || prep.ronda.jogo !== 'nback' || passo < 0) return;
    const r = prep.ronda;
    if (passo >= r.passos.length) {
      setAEnviar(true);
      terminar(prep, resp.current).then((f) => { setFim(f); setAEnviar(false); setPrep(null); setPasso(-1); });
      return;
    }
    const t = setTimeout(() => {
      if (passo >= r.n) resp.current[passo - r.n] = marcaRef.current;
      marcaRef.current = [false, false];
      setMarca([false, false]);
      setPasso((x) => x + 1);
    }, PASSO_MS);
    return () => clearTimeout(t);
  }, [prep, passo]);

  if (fim) return <Screen title="Memória dupla"><ResultadoRonda fim={fim} jogo="nback" deNovo={comecar} extra={fim.resultado.nback ? (
    <Card style={{ gap: ESPACO.xs }}>
      <T size="apoio">{`Acertou ${fim.resultado.nback.acertos} de ${fim.resultado.nback.alvos} repetições e carregou ${fim.resultado.nback.falsos} ${fim.resultado.nback.falsos === 1 ? 'vez' : 'vezes'} sem haver.`}</T>
    </Card>) : undefined} /></Screen>;
  if (aEnviar) return <Screen title="Memória dupla"><Loading label="A contar os pontos" /></Screen>;

  if (!prep || prep.ronda.jogo !== 'nback' || passo < 0) {
    return (
      <Screen title="Memória dupla">
        <T size="corpo" style={{ lineHeight: 24 }}>{`Em cada passo acende um quadrado e aparece uma letra. Carregue em Mesma posição quando o quadrado é o de há ${n || 2} passos, e em Mesma letra quando a letra é a de há ${n || 2} passos. Podem ser as duas, ou nenhuma.`}</T>
        <Card style={{ gap: ESPACO.s, alignItems: 'center' }}>
          <T size="apoio" muted>Quantos passos atrás</T>
          <Stepper value={n || 2} min={1} max={5} label="Passos atrás" onChange={setN} />
        </Card>
        <T size="nota" muted>{`São ${20 + (n || 2)} passos, cerca de ${Math.round(((20 + (n || 2)) * PASSO_MS) / 60000)} minuto. A memória de trabalho melhora com o treino desta tarefa; a investigação não mostra que isso suba o QI em geral.`}</T>
        <Button label="Começar" onPress={comecar} />
      </Screen>
    );
  }

  const r = prep.ronda;
  const corrente = r.passos[Math.min(passo, r.passos.length - 1)];
  const podeResponder = passo >= r.n;
  const alternar = (k: 0 | 1) => { if (!podeResponder) return; tap('select'); const m = marcaRef.current; marcaRef.current = k === 0 ? [!m[0], m[1]] : [m[0], !m[1]]; setMarca(marcaRef.current); };
  return (
    <Screen title="Memória dupla" scroll={false}>
      <View style={{ flex: 1, paddingHorizontal: MARGEM.ecra, gap: ESPACO.s }}>
      <Progress value={passo / r.passos.length} label={`Passo ${passo + 1} de ${r.passos.length}`} />
      <T size="legenda" muted style={{ textAlign: 'center' }}>{podeResponder ? `Compare com há ${r.n} passos` : `Memorize os primeiros ${r.n}`}</T>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: ESPACO.xl }}>
        <View style={{ width: 264, flexDirection: 'row', flexWrap: 'wrap', gap: ESPACO.s }} accessibilityLabel={`Quadrado ${corrente.pos + 1} aceso, letra ${corrente.letra}`} accessibilityLiveRegion="polite">
          {Array.from({ length: 9 }, (_, i) => (
            <View key={i} style={{ width: 80, height: 80, borderRadius: theme.r.m, backgroundColor: i === corrente.pos ? theme.accent : theme.card, borderWidth: 1, borderColor: theme.line }} />
          ))}
        </View>
        <T size="ecra" weight="700" accessibilityElementsHidden>{corrente.letra}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: ESPACO.m, paddingBottom: ESPACO.l }}>
        <Button kind={marca[0] ? 'solid' : 'ghost'} label="Mesma posição" onPress={() => alternar(0)} disabled={!podeResponder} style={{ flex: 1 }} />
        <Button kind={marca[1] ? 'solid' : 'ghost'} label="Mesma letra" onPress={() => alternar(1)} disabled={!podeResponder} style={{ flex: 1 }} />
      </View>
      </View>
    </Screen>
  );
}
