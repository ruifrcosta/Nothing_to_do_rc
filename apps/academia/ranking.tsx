// Rankings: semana, sempre, por jogo (classificação Glicko-2) e por competência; de todos ou só dos amigos.
// Só aparecem alcunhas. Sem conta, sem servidor ou sem rede, o ecrã diz o que falta.
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { Card, Chip, Chips, EmptyState, ErrorState, ESPACO, Loading, Row, Screen, Segmented, SwitchRow, T } from '@nothing/ui/componentes';
import { COMPETENCIAS, JOGOS } from './logica/tipos';
import { AcademiaErro, ranking, temRankings, type LinhaRanking, type TipoRanking } from './servidor';
import { perfilActual } from './partida';

export function RankingScreen() {
  const { go } = useNav();
  const [tipo, setTipo] = useState<TipoRanking>('semana');
  const [jogo, setJogo] = useState('compat');
  const [comp, setComp] = useState('mobile');
  const [amigos, setAmigos] = useState(false);
  const [linhas, setLinhas] = useState<LinhaRanking[] | null>(null);
  const [erro, setErro] = useState<AcademiaErro | null>(null);
  const [semPerfil, setSemPerfil] = useState(false);

  const carregar = useCallback(async () => {
    setLinhas(null); setErro(null);
    try {
      const p = await perfilActual();
      if (!p) { setSemPerfil(true); setLinhas([]); return; }
      setSemPerfil(false);
      setLinhas(await ranking(tipo, tipo === 'jogo' ? jogo : tipo === 'competencia' ? comp : null, amigos));
    } catch (e) { setErro(e instanceof AcademiaErro ? e : new AcademiaErro('O servidor não respondeu como esperado.')); setLinhas([]); }
  }, [tipo, jogo, comp, amigos]);
  useEffect(() => { void carregar(); }, [carregar]);

  const valor = (v: number) => (tipo === 'jogo' ? `${Math.round(v)}` : `${Math.round(v)} pontos`);
  return (
    <Screen title="Rankings" onRefresh={carregar}>
      <Segmented label="Tipo de ranking" options={[['semana', 'Semana'], ['global', 'Sempre'], ['jogo', 'Jogo'], ['competencia', 'Área']]} value={tipo} onChange={setTipo} />
      {tipo === 'jogo' && <Chips>{JOGOS.filter((j) => j.ranking).map((j) => <Chip key={j.id} label={j.nome} active={jogo === j.id} onPress={() => setJogo(j.id)} />)}</Chips>}
      {tipo === 'competencia' && <Chips>{COMPETENCIAS.map((c) => <Chip key={c.id} label={c.nome} active={comp === c.id} onPress={() => setComp(c.id)} />)}</Chips>}
      <Card><SwitchRow title="Só amigos" subtitle="Quem juntou com o código de amigo." value={amigos} onValueChange={setAmigos} /></Card>
      {!temRankings() ? <EmptyState title="Rankings por ligar" hint="Esta versão ainda não tem o servidor da Academia. Tudo o resto funciona no telefone." />
        : linhas === null ? <Loading label="A carregar o ranking" />
        : semPerfil ? <EmptyState title="Entre para aparecer" hint="Com uma conta e uma alcunha, as suas rondas contam para os rankings. O nome e o email nunca aparecem." action={{ label: 'Conta e alcunha', onPress: () => go('academy', 'conta') }} />
        : erro ? <ErrorState title="Sem ranking agora" message={erro.message} onRetry={carregar} />
        : !linhas.length ? <EmptyState title="Ainda ninguém aqui" hint={tipo === 'jogo' ? 'A classificação aparece depois de 5 rondas oficiais neste jogo.' : 'Jogue uma ronda com conta para abrir o ranking.'} />
        : (
          <Card>
            {linhas.map((l) => (
              <Row key={`${l.posicao}-${l.alcunha}`} title={l.eu ? `${l.alcunha} (eu)` : l.alcunha} value={valor(l.valor)}
                left={<View style={{ width: 32, alignItems: 'center' }}><T size="apoio" weight="700" tone={l.posicao <= 3 ? 'accent' : undefined}>{String(l.posicao)}</T></View>} />
            ))}
          </Card>
        )}
      <T size="nota" muted>{'Os pontos só entram depois de o servidor recriar a ronda e voltar a contar as respostas. Semana de segunda a domingo, hora de Luanda.'}</T>
      <View style={{ height: ESPACO.l }} />
    </Screen>
  );
}
