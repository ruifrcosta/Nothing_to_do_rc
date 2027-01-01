// Peças comuns dos ecrãs da Academia: opção de resposta, excerto de código, matriz, barra da ronda, partes da nota,
// notas das regras e a explicação do Treinador. Só peças do sistema de desenho e cores do tema.
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, ESPACO, Progress, T, TOQUE, tap } from '@nothing/ui/componentes';
import { Mira, TresBarras } from '@nothing/ui/marca';
import { useAi } from '@nothing/services/ai';
import { explicarMelhor } from './ia';
import type { Pergunta } from './logica/tipos';

export const LETRAS_OPCAO = ['A', 'B', 'C', 'D', 'E', 'F'];

export type EstadoOpcao = 'normal' | 'escolhida' | 'certa' | 'errada' | 'apagada';

/** Opção de resposta: alvo grande, letra à esquerda, estado pela linha e pela letra (nunca só pela cor). */
export function Opcao({ letra, texto, estado, onPress, mono }: { letra: string; texto: string; estado: EstadoOpcao; onPress?: () => void; mono?: boolean }) {
  const { theme } = useTheme();
  const cor = estado === 'certa' ? theme.success : estado === 'errada' ? theme.danger : estado === 'escolhida' ? theme.accent : theme.line;
  const sinal = estado === 'certa' ? 'Certa' : estado === 'errada' ? 'Errada' : '';
  return (
    <Pressable
      onPress={onPress ? () => { tap('select'); onPress(); } : undefined}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`Opção ${letra}: ${texto}${sinal ? `. ${sinal}` : ''}`}
      accessibilityState={{ selected: estado === 'escolhida' || estado === 'certa', disabled: !onPress }}
      style={({ pressed }) => ({
        minHeight: TOQUE + ESPACO.s, flexDirection: 'row', alignItems: 'center', gap: ESPACO.m, paddingHorizontal: ESPACO.l, paddingVertical: ESPACO.m,
        borderRadius: theme.r.m, borderWidth: estado === 'normal' || estado === 'apagada' ? 1 : 2, borderColor: cor, backgroundColor: theme.card,
        opacity: estado === 'apagada' ? 0.5 : 1, transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: estado === 'normal' || estado === 'apagada' ? theme.bg : cor }}>
        <T size="apoio" weight="700" style={{ color: estado === 'normal' || estado === 'apagada' ? theme.ink : estado === 'escolhida' ? theme.accentInk : theme.bg }}>{estado === 'certa' ? '✓' : estado === 'errada' ? '✕' : letra}</T>
      </View>
      <T size="corpo" style={[{ flex: 1 }, mono ? { fontFamily: theme.mono } : null]}>{texto}</T>
    </Pressable>
  );
}

/** Excerto de código ou de registo, em letra mono, com rolagem horizontal. */
export function Codigo({ texto }: { texto: string }) {
  const { theme } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ borderRadius: theme.r.m, backgroundColor: theme.invert }} contentContainerStyle={{ padding: ESPACO.l }}
      accessibilityLabel={`Excerto: ${texto.replace(/\n/g, '. ')}`}>
      <T size="nota" style={{ fontFamily: theme.mono, color: theme.onInvert, lineHeight: 20 }}>{texto}</T>
    </ScrollView>
  );
}

/** Matriz 3 por 3 do Raciocínio; a célula em falta leva a mira. */
export function Matriz({ celulas }: { celulas: string[] }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: ESPACO.s, alignSelf: 'center', width: 3 * 88 + 2 * ESPACO.s }} accessibilityLabel={`Matriz: ${celulas.map((c) => (c === '?' ? 'em falta' : c)).join(', ')}`}>
      {celulas.map((c, i) => (
        <View key={i} style={{ width: 88, height: 88, borderRadius: theme.r.m, borderWidth: c === '?' ? 2 : 1, borderColor: c === '?' ? theme.accent : theme.line, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.card }}>
          {c === '?' ? <Mira tamanho={20} /> : <T size="titulo" style={{ letterSpacing: 2 }}>{c}</T>}
        </View>
      ))}
    </View>
  );
}

/** Barra da ronda: passo actual, total e a competência, com as três barras da marca. */
export function BarraRonda({ i, n, etiqueta }: { i: number; n: number; etiqueta: string }) {
  return (
    <View style={{ gap: ESPACO.s }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: ESPACO.s }}>
        <TresBarras altura={10} />
        <T size="legenda" muted style={{ flex: 1 }}>{etiqueta}</T>
        <T size="legenda" muted accessibilityLabel={`Pergunta ${i + 1} de ${n}`}>{`${i + 1} de ${n}`}</T>
      </View>
      <Progress value={(i + 1) / n} label={`Ronda: ${i + 1} de ${n}`} />
    </View>
  );
}

/** Partes de uma nota, cada uma com a sua barra (0 a 100). */
export function Partes({ partes }: { partes: [string, number][] }) {
  return (
    <View style={{ gap: ESPACO.m }}>
      {partes.map(([nome, v]) => (
        <View key={nome} style={{ gap: ESPACO.xs }}>
          <View style={{ flexDirection: 'row' }}>
            <T size="apoio" style={{ flex: 1 }}>{nome}</T>
            <T size="apoio" weight="700">{Math.round(v)}</T>
          </View>
          <Progress value={v / 100} tone={v >= 80 ? 'success' : v >= 50 ? 'accent' : 'danger'} label={`${nome}: ${Math.round(v)} em 100`} />
        </View>
      ))}
    </View>
  );
}

/** Notas das regras (o que está bem, o que falta, o que é risco). */
export function NotasRegras({ notas }: { notas: { tipo: 'bom' | 'falta' | 'risco'; texto: string }[] }) {
  const { theme } = useTheme();
  if (!notas.length) return null;
  const nome = { bom: 'Bem', falta: 'Falta', risco: 'Risco' } as const;
  return (
    <View style={{ gap: ESPACO.m }}>
      {notas.map((n, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: ESPACO.m, alignItems: 'flex-start' }} accessible accessibilityLabel={`${nome[n.tipo]}: ${n.texto}`}>
          <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: ESPACO.s, backgroundColor: n.tipo === 'bom' ? theme.success : n.tipo === 'falta' ? theme.warning : theme.danger }} />
          <View style={{ flex: 1 }}>
            <T size="legenda" muted>{nome[n.tipo]}</T>
            <T size="apoio">{n.texto}</T>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Explicação verificada da pergunta, as fontes e, com o modelo, a explicação mais longa do Treinador. */
export function Explicacao({ p, certa }: { p: Pergunta; certa: boolean }) {
  const ai = useAi();
  const [texto, setTexto] = useState<string | null>(null);
  const [aPensar, setAPensar] = useState(false);
  const pedir = async () => {
    setAPensar(true);
    setTexto('');
    const r = await explicarMelhor(p, '', (s) => setTexto(s));
    setTexto(r ?? 'O Treinador não respondeu agora. A explicação acima vem do pacote verificado.');
    setAPensar(false);
  };
  return (
    <Card style={{ gap: ESPACO.m }}>
      <T size="apoio" weight="700" tone={certa ? 'success' : 'danger'} accessibilityLiveRegion="polite">{certa ? 'Certo' : 'Ainda não'}</T>
      <T size="apoio" style={{ lineHeight: 21 }}>{p.explicacao}</T>
      {p.fontes.length > 0 && <T size="legenda" muted>{`Fonte: ${p.fontes.map((f) => f.nome).join('; ')}`}</T>}
      {texto !== null && <T size="apoio" muted style={{ lineHeight: 21 }}>{texto || 'O Treinador está a pensar'}</T>}
      {ai.ready && texto === null && <Button kind="ghost" size="s" label="Explicar melhor" onPress={pedir} loading={aPensar} accessibilityHint="O Treinador FDAIE explica com o modelo do telefone, só a partir do que está verificado." style={{ alignSelf: 'flex-start' }} />}
    </Card>
  );
}
