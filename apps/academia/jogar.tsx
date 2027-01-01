// Jogos de perguntas (Compatibilidades, Diagnóstico, Raciocínio) e a Revisão. Uma pergunta de cada vez, com a
// explicação logo a seguir (prática de recuperação com retorno imediato) e o que falhou a voltar na Revisão.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import type { ScreenProps } from '@nothing/core/registry';
import { Button, ESPACO, EmptyState, Loading, Screen, T, tap } from '@nothing/ui/componentes';
import { BarraRonda, Codigo, Explicacao, LETRAS_OPCAO, Matriz, Opcao, type EstadoOpcao } from './comum';
import { ResultadoRonda } from './resultado';
import { preparar, terminar, type Preparada, type Terminada } from './partida';
import { aplicar, estadoActual, lerEstado, useEstado } from './estado';
import { registarRevisao, nivelRecomendado } from './logica/progresso';
import { paraRever } from './logica/fsrs';
import { certaPergunta, nomeCompetencia, nomeJogo, nomeNivel, type Pergunta, type RespostaPergunta } from './logica/tipos';
import type { JogoRanking } from './logica/ronda';

type Jogo = 'compat' | 'diag' | 'raciocinio' | 'revisao';

function PerguntaVista({ p, onResponder }: { p: Pergunta; onResponder: (r: RespostaPergunta, ms: number) => void }) {
  const [escolha, setEscolha] = useState<number | null>(null);
  const [ordem, setOrdem] = useState<number[]>([]);
  const [respondida, setRespondida] = useState<RespostaPergunta | undefined>(undefined);
  const inicio = useRef(Date.now());
  const ms = useRef(0);
  useEffect(() => { setEscolha(null); setOrdem([]); setRespondida(undefined); inicio.current = Date.now(); }, [p.id]);

  const confirmar = (r: RespostaPergunta) => {
    ms.current = Date.now() - inicio.current;
    setRespondida(r);
    tap(certaPergunta(p, r) ? 'success' : 'warn');
  };
  const estadoDe = (i: number): EstadoOpcao => {
    if (respondida === undefined) return p.tipo === 'ordem' ? (ordem.includes(i) ? 'escolhida' : 'normal') : escolha === i ? 'escolhida' : 'normal';
    if (p.tipo === 'escolha') return i === p.certa ? 'certa' : i === respondida ? 'errada' : 'apagada';
    const pos = (respondida as number[]).indexOf(i);
    return (p.certa as number[])[pos] === i ? 'certa' : 'errada';
  };
  const ok = respondida !== undefined && certaPergunta(p, respondida);

  return (
    <View style={{ gap: ESPACO.l }}>
      <T size="destaque" weight="600" style={{ lineHeight: 26 }} accessibilityRole="header">{p.enunciado}</T>
      {!!p.detalhe && (p.jogo === 'raciocinio' && !p.detalhe.includes('\n')
        ? <T size="grande" weight="700" style={{ textAlign: 'center', letterSpacing: 2 }}>{p.detalhe}</T>
        : p.jogo === 'raciocinio' ? <View style={{ gap: ESPACO.xs }}>{p.detalhe.split('\n').map((l) => <T key={l} size="apoio">{l}</T>)}</View>
        : <Codigo texto={p.detalhe} />)}
      {p.grelha && <Matriz celulas={p.grelha} />}
      {p.tipo === 'ordem' && respondida === undefined && <T size="nota" muted>{ordem.length ? `Escolhidos ${ordem.length} de ${p.opcoes.length}. Toque de novo para tirar.` : 'Toque nos passos pela ordem certa.'}</T>}
      <View style={{ gap: ESPACO.s }}>
        {p.opcoes.map((o, i) => (
          <Opcao key={i} letra={p.tipo === 'ordem' && ordem.includes(i) && respondida === undefined ? String(ordem.indexOf(i) + 1) : p.tipo === 'ordem' && respondida !== undefined ? String((respondida as number[]).indexOf(i) + 1) : LETRAS_OPCAO[i]}
            texto={o} estado={estadoDe(i)}
            onPress={respondida !== undefined ? undefined : p.tipo === 'ordem' ? () => setOrdem((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i])) : () => setEscolha(i)} />
        ))}
      </View>
      {respondida === undefined ? (
        <Button label="Confirmar" disabled={p.tipo === 'ordem' ? ordem.length !== p.opcoes.length : escolha === null}
          onPress={() => confirmar(p.tipo === 'ordem' ? ordem : escolha)} />
      ) : (
        <>
          {p.tipo === 'ordem' && !ok && <T size="nota" muted>{`Ordem certa: ${(p.certa as number[]).map((i) => p.opcoes[i]).join('; ')}.`}</T>}
          <Explicacao p={p} certa={ok} />
          <Button label="Seguinte" onPress={() => onResponder(respondida, ms.current)} />
        </>
      )}
    </View>
  );
}

function Revisao() {
  const { estado, pronto } = useEstado();
  const { back } = useNav();
  const [fila, setFila] = useState<string[] | null>(null);
  const [i, setI] = useState(0);
  const [certas, setCertas] = useState(0);
  useEffect(() => { if (pronto && fila === null) setFila(paraRever(estado.cartoes, Date.now()).slice(0, 10).map((c) => c.id)); }, [pronto]);
  if (!pronto || fila === null) return <Loading label="A preparar a revisão" />;
  if (!fila.length) return <EmptyState title="Nada para rever agora" hint="O que falhar nos jogos volta aqui na altura certa: pouco antes de o esquecer." action={{ label: 'Voltar', onPress: back }} />;
  if (i >= fila.length) return (
    <View style={{ gap: ESPACO.l, alignItems: 'center', paddingVertical: ESPACO.xxl }}>
      <T size="grande" weight="700">{`${certas} de ${fila.length}`}</T>
      <T size="corpo" muted style={{ textAlign: 'center' }}>Revisão feita. Cada cartão volta quando a memória estiver a descer, com intervalos cada vez maiores.</T>
      <Button label="Voltar" onPress={back} />
    </View>
  );
  const c = estado.cartoes.find((x) => x.id === fila[i]);
  if (!c) { setI(i + 1); return null; }
  return (
    <View style={{ gap: ESPACO.l }}>
      <BarraRonda i={i} n={fila.length} etiqueta={`Revisão, ${nomeCompetencia(c.pergunta.competencia)}`} />
      <PerguntaVista p={c.pergunta} onResponder={async (r, ms) => {
        const ok = certaPergunta(c.pergunta, r);
        if (ok) setCertas((x) => x + 1);
        await lerEstado();
        await aplicar(registarRevisao(estadoActual(), c.id, ok, ms, Date.now()));
        setI((x) => x + 1);
      }} />
    </View>
  );
}

function Ronda({ jogo, nivel }: { jogo: JogoRanking; nivel: number }) {
  const [prep, setPrep] = useState<Preparada | null>(null);
  const [i, setI] = useState(0);
  const [resp, setResp] = useState<RespostaPergunta[]>([]);
  const [tempos, setTempos] = useState<number[]>([]);
  const [fim, setFim] = useState<Terminada | null>(null);
  const [aEnviar, setAEnviar] = useState(false);
  const comecar = useCallback(async () => {
    setPrep(null); setFim(null); setI(0); setResp([]); setTempos([]);
    const n = nivel || nivelRecomendado(await lerEstado(), jogo);
    setPrep(await preparar(jogo, n));
  }, [jogo, nivel]);
  useEffect(() => { void comecar(); }, [comecar]);
  if (!prep) return <Loading label="A preparar a ronda" />;
  if (fim) return <ResultadoRonda fim={fim} jogo={jogo} deNovo={comecar} />;
  if (!('perguntas' in prep.ronda)) return null;
  const ps = prep.ronda.perguntas;
  if (aEnviar || i >= ps.length) return <Loading label={prep.oficial ? 'A validar no servidor' : 'A contar os pontos'} />;
  const p = ps[i];
  return (
    <View style={{ gap: ESPACO.l }}>
      <BarraRonda i={i} n={ps.length} etiqueta={`${nomeCompetencia(p.competencia)}, nível ${nomeNivel(p.nivel)}`} />
      {i === 0 && !!prep.motivo && <T size="nota" muted>{prep.motivo}</T>}
      <PerguntaVista p={p} onResponder={async (r, ms) => {
        const nr = [...resp, r]; const nt = [...tempos, ms];
        setResp(nr); setTempos(nt);
        if (i + 1 < ps.length) { setI(i + 1); return; }
        setAEnviar(true);
        const f = await terminar(prep, nr, nt);
        setAEnviar(false);
        setFim(f);
      }} />
    </View>
  );
}

export function JogarScreen({ params }: ScreenProps) {
  const jogo = (['compat', 'diag', 'raciocinio', 'revisao'].includes(params?.jogo) ? params.jogo : 'compat') as Jogo;
  const nivel = Number(params?.nivel) || 0;
  return (
    <Screen title={nomeJogo(jogo)}>
      {jogo === 'revisao' ? <Revisao /> : <Ronda jogo={jogo} nivel={nivel} />}
    </Screen>
  );
}
