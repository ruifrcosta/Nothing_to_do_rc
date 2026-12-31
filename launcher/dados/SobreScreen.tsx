import React, { useState } from 'react';
import { Button, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { clearInsightFeedback } from '@nothing/services/dados/insights';
import { CORRELATION_CAUTION } from '@nothing/services/dados/models';
import { PRIVACY } from './DadosScreen';

/** Como funcionam os dados: modelos, limites, aprendizagem e privacidade, em linguagem simples. */
export function SobreScreen() {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Screen title="Como funciona">
      <SectionTitle>Modelos</SectionTitle>
      <T size={14}>Tendência: média exponencial para o nível e regressão linear para a direcção. Só diz que sobe ou desce quando o intervalo de 95% não inclui zero.</T>
      <T size={14}>Mudança de nível: procura o dia que melhor separa a série em antes e depois, e só a mostra se a diferença for clara.</T>
      <T size={14}>Fora do habitual: compara cada dia com a mediana e com o desvio absoluto mediano, que não se deixam enganar por um dia extremo.</T>
      <T size={14}>Previsão a 7 dias: regressão linear, com o efeito do dia da semana quando há dados para isso, e um intervalo de previsão de 95%. A qualidade mede-se nos últimos 14 dias, comparando com repetir o valor do dia anterior.</T>
      <T size={14}>{`Relações: correlação de Pearson e de Spearman, com pelo menos 14 dias em comum e um limiar mais exigente quando há muitas comparações. ${CORRELATION_CAUTION}`}</T>
      <T size={14}>Objectivos: com 21 ou mais dias, regressão logística pequena (ontem, a semana anterior e o tipo de dia); com 7 a 20 dias, a frequência com que atingiu. Com menos, não há previsão.</T>
      <SectionTitle>Limites</SectionTitle>
      <T size={14}>Com poucos dados, cada modelo diz dados insuficientes e não inventa. As previsões são estimativas com incerteza, não certezas, e não substituem a opinião de um profissional de saúde.</T>
      <SectionTitle>O que aprende consigo</SectionTitle>
      <T size={14}>As leituras que abre ganham peso; as que dispensa perdem peso e não voltam durante 7 dias. O peso esquece metade a cada 30 dias.</T>
      <Button kind="ghost" label="Apagar o que aprendeu com as leituras" onPress={async () => { await clearInsightFeedback(); setMsg('Apagado.'); }} />
      {msg && <T size={13} muted>{msg}</T>}
      <SectionTitle>Auto-análise da app</SectionTitle>
      <T size={14}>A app regista no telefone as suas falhas, ecrãs lentos, bloqueios, arranque e memória, e calcula a estabilidade de cada app. Se uma app falhar duas vezes em 24 horas, liga o modo seguro dessa app e limpa a cache dela. Cada correcção fica registada e pode ser desfeita. O código da app nunca é alterado sozinho: as correcções de código passam sempre por revisão.</T>
      <SectionTitle>Privacidade</SectionTitle>
      <T size={14}>{PRIVACY}</T>
    </Screen>
  );
}
