// Jogo Explica como FDAIE (técnica de Feynman): escolher um tema e um público, explicar por palavras suas, por
// escrito ou a ditar, e ver as falhas. Com o modelo do telefone, a nota vem do Treinador contra os pontos-chave;
// sem modelo, por regras e pela auto-avaliação. Não vai ao ranking: a nota não é verificável no servidor.
import React, { useState } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import type { ScreenProps } from '@nothing/core/registry';
import { Button, Card, ESPACO, Field, Row, Screen, SectionTitle, Segmented, SwitchRow, T, aviso, tap } from '@nothing/ui/componentes';
import { useAi } from '@nothing/services/ai';
import { ModelLink } from '@nothing/services/solo/launcherOnly';
import { PUBLICOS, TEMAS_FEYNMAN, type AvaliacaoFeynman, type Publico, type Tema } from './logica/treinador';
import { registarFeynman } from './logica/progresso';
import { nomeCompetencia } from './logica/tipos';
import { avaliarExplicacao } from './ia';
import { ditar, podeDitar } from './voz';
import { aplicar, estadoActual, lerEstado } from './estado';
import { Partes } from './comum';

function Escolher({ onEscolher }: { onEscolher: (t: Tema) => void }) {
  return (
    <>
      <T size="corpo" style={{ lineHeight: 24 }}>Explicar obriga a perceber. Escolha um tema, diga-o por palavras suas a quem vai ouvir, e veja o que ficou de fora.</T>
      <Card>
        {TEMAS_FEYNMAN.map((t) => <Row key={t.id} title={t.titulo} subtitle={t.livre ? 'Explique um projecto seu: problema, solução, tecnologias, riscos e resultado.' : `${nomeCompetencia(t.competencia)}, ${t.pontos.length} pontos-chave`} onPress={() => onEscolher(t)} />)}
      </Card>
    </>
  );
}

export function FeynmanScreen({ params }: ScreenProps) {
  const { back } = useNav();
  const ai = useAi();
  const [tema, setTema] = useState<Tema | null>(TEMAS_FEYNMAN.find((t) => t.id === params?.tema) ?? null);
  const [publico, setPublico] = useState<Publico>('cliente');
  const [texto, setTexto] = useState('');
  const [marcados, setMarcados] = useState<string[]>([]);
  const [av, setAv] = useState<AvaliacaoFeynman | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aOuvir, setAOuvir] = useState(false);

  if (!tema) return <Screen title="Explica como FDAIE"><Escolher onEscolher={setTema} /></Screen>;

  const avaliar = async () => {
    if (texto.trim().split(/\s+/).length < 12) { aviso('Escreva pelo menos três ou quatro frases.'); return; }
    setOcupado(true);
    const r = await avaliarExplicacao(tema, texto, publico, marcados, ai.ready);
    setAv(r);
    await lerEstado();
    const g = await aplicar(registarFeynman(estadoActual(), tema.id, r.nota, tema.competencia, Date.now()));
    tap('success');
    aviso(`Mais ${g.xp} de experiência`);
    setOcupado(false);
  };
  const ouvir = async () => {
    setAOuvir(true);
    try { const t = await ditar(); setTexto((x) => (x ? `${x} ${t}` : t)); } catch (e) { aviso(e instanceof Error ? e.message : 'Não consegui ouvir.'); }
    setAOuvir(false);
  };

  return (
    <Screen title="Explica como FDAIE">
      <T size="titulo" weight="700" accessibilityRole="header">{tema.titulo}</T>
      <SectionTitle>Para quem</SectionTitle>
      <Segmented label="Público" options={PUBLICOS} value={publico} onChange={(v) => { setPublico(v); setAv(null); }} />
      <Field label="A sua explicação" placeholder={tema.livre ? 'Que problema resolve, como funciona, porque estas tecnologias, que riscos e que resultados.' : 'Explique como se a pessoa nunca tivesse ouvido falar disto.'}
        value={texto} onChangeText={(v) => { setTexto(v); setAv(null); }} multiline maxHeight={240} counter maxLength={2400} />
      {podeDitar() && <Button kind="ghost" label={aOuvir ? 'A ouvir' : 'Ditar'} loading={aOuvir} onPress={ouvir} style={{ alignSelf: 'flex-start' }} />}
      {!av && <Button label={ocupado ? 'A avaliar' : 'Avaliar a explicação'} loading={ocupado} onPress={avaliar} />}
      {!ai.ready && !av && (
        <Card style={{ gap: ESPACO.s }}>
          <T size="nota" muted>Sem o modelo do telefone, a nota vem das regras: pontos-chave, exemplos, ligações entre ideias, frases curtas e palavras certas para o público.</T>
          <ModelLink label="Avaliar com o Treinador" kind="ghost" />
        </Card>
      )}
      {av && (
        <>
          <Card style={{ gap: ESPACO.l }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: ESPACO.s }}>
              <T size="grande" weight="700">{String(av.nota)}</T>
              <T size="apoio" muted>{av.pelaIa ? 'em 100, pelo Treinador' : 'em 100, pelas regras'}</T>
            </View>
            <Partes partes={[['Precisão', av.rubrica.precisao * 25], ['Estrutura', av.rubrica.estrutura * 25], ['Clareza', av.rubrica.clareza * 25], ['Adequação ao público', av.rubrica.publico * 25]]} />
          </Card>
          {av.lacunas.length > 0 && (
            <Card style={{ gap: ESPACO.s }}>
              <T size="apoio" weight="700">O que ficou de fora</T>
              {av.lacunas.map((l) => <T key={l} size="apoio">{l}</T>)}
            </Card>
          )}
          {av.conselhos.length > 0 && (
            <Card style={{ gap: ESPACO.s }}>
              <T size="apoio" weight="700">Para a próxima</T>
              {av.conselhos.map((c) => <T key={c} size="apoio" muted>{c}</T>)}
            </Card>
          )}
          <SectionTitle>Auto-avaliação</SectionTitle>
          <Card>
            {tema.pontos.map((p) => (
              <SwitchRow key={p.ideia} title={p.ideia} value={marcados.includes(p.ideia) || av.cobertos.includes(p.ideia)}
                onValueChange={(v) => setMarcados((x) => (v ? [...x, p.ideia] : x.filter((y) => y !== p.ideia)))} />
            ))}
          </Card>
          <T size="nota" muted>Marque o que tem a certeza de ter explicado e volte a avaliar: conta na próxima nota.</T>
          <Button label="Avaliar de novo" onPress={() => setAv(null)} />
          <Button kind="text" label="Outro tema" onPress={() => { setTema(null); setTexto(''); setAv(null); setMarcados([]); }} />
          <Button kind="text" label="Voltar" onPress={back} />
        </>
      )}
    </Screen>
  );
}
