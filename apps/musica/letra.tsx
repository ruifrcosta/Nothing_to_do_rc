/*
 * Letra da faixa a tocar, numa folha: com tempos, rola sozinha e marca a linha cantada; tocar numa linha salta
 * para esse momento. Sem tempos, mostra a letra simples. A letra vem do LRCLIB só quando a pessoa a pede e fica
 * guardada no telefone para a próxima vez (useResource com cacheUrl).
 * Ideias do Void Player (MIT) e do PixelPlayer (GPL-3.0, só ideia); código próprio.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { usePlayerProgress, usePlayerState } from '@nothing/core/player';
import { useResource } from '@nothing/core/useResource';
import { useTheme } from '@nothing/core/theme';
import { useReduceMotion } from '@nothing/ui/motion';
import { Attribution, EmptyState, ErrorState, ESPACO, Loading, Sheet, T, tap } from '@nothing/ui/componentes';
import { linhaActiva, pedidoLetra, type Letra } from '@nothing/services/musica/letras';
import { chaveLetra, procurarLetra } from './letraRede';

function Linhas({ letra, offset }: { letra: Letra; offset?: number }) {
  const { theme } = useTheme();
  const p = usePlayerState();
  const { position } = usePlayerProgress();
  const reduce = useReduceMotion();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const ys = useRef<number[]>([]);
  const parado = useRef(0);
  const activa = linhaActiva(letra.linhas, position + (offset ?? 0));

  useEffect(() => {
    // Depois de a pessoa rolar à mão, espera 4 segundos antes de voltar a seguir a música.
    if (activa < 0 || Date.now() - parado.current < 4000) return;
    const y = ys.current[activa];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 120), animated: !reduce });
  }, [activa, reduce]);

  return (
    <ScrollView ref={scroll} style={{ maxHeight: 460 }} onScrollBeginDrag={() => { parado.current = Date.now(); }}
      contentContainerStyle={{ paddingVertical: ESPACO.s, gap: ESPACO.xs }} accessibilityLabel="Letra com tempos">
      {letra.linhas.map((l, i) => {
        const agora = i === activa;
        const passou = i < activa;
        return (
          <Pressable key={`${l.t}-${i}`} onLayout={(e: LayoutChangeEvent) => { ys.current[i] = e.nativeEvent.layout.y; }}
            onPress={() => { tap('select'); parado.current = 0; p.seekTo(l.t); }}
            accessibilityRole="button" accessibilityLabel={l.texto || 'Pausa instrumental'} accessibilityHint="Toque para ouvir a partir desta linha"
            accessibilityState={{ selected: agora }} style={{ minHeight: 44, justifyContent: 'center', paddingVertical: ESPACO.xs }}>
            {l.texto ? (
              <T size={agora ? 'titulo' : 'destaque'} weight={agora ? '700' : '600'} muted={!agora}
                style={{ opacity: passou ? 0.55 : 1, lineHeight: agora ? 28 : 24 }}>{l.texto}</T>
            ) : (
              <View style={{ flexDirection: 'row', gap: ESPACO.xs }} importantForAccessibility="no-hide-descendants">
                {[0, 1, 2].map((d) => <View key={d} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: agora ? theme.accent : theme.line }} />)}
              </View>
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Folha da letra da faixa a tocar. Só pede à rede quando abre. */
export function LetraSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const p = usePlayerState();
  const t = p.track;
  const [pedida, setPedida] = useState(false);
  useEffect(() => { if (visible) setPedida(true); }, [visible]);
  const valida = !!t && t.kind === 'track' && !!pedidoLetra(t);
  const r = useResource({
    load: () => (t ? procurarLetra(t) : Promise.resolve(null)),
    cacheUrl: t ? chaveLetra(t) : undefined,
    deps: [t?.id],
    enabled: pedida && valida,
  });
  const letra = r.data;

  return (
    <Sheet visible={visible} onClose={onClose} title="Letra" subtitle={t ? `${t.title}, ${t.subtitle.split(',')[0]}` : undefined}>
      {!valida ? (
        <EmptyState title="Sem letra para esta faixa" hint="A letra só existe para canções com artista e título conhecidos." />
      ) : r.status === 'loading' && !letra ? (
        <Loading label="A procurar a letra" />
      ) : r.status === 'error' && !letra ? (
        <ErrorState message={r.error ?? 'O serviço de letras não respondeu.'} onRetry={r.reload} />
      ) : !letra ? (
        <EmptyState title="Letra não encontrada" hint="Ninguém publicou ainda a letra desta faixa no LRCLIB." />
      ) : letra.instrumental && !letra.linhas.length ? (
        <EmptyState title="Faixa instrumental" hint="Esta faixa não tem letra." />
      ) : letra.linhas.length ? (
        <Linhas letra={letra} />
      ) : (
        <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: ESPACO.xs, paddingVertical: ESPACO.s }}>
          <T size="apoio" muted>Letra sem tempos: não acompanha a música.</T>
          {letra.simples.map((l, i) => (l ? <T key={i} size="destaque" style={{ lineHeight: 26 }}>{l}</T> : <View key={i} style={{ height: ESPACO.m }} />))}
        </ScrollView>
      )}
      {!!letra && <Attribution>{`Letra: LRCLIB, publicada pela comunidade.${r.source === 'cache' ? ' Cópia guardada no telefone.' : ''}`}</Attribution>}
    </Sheet>
  );
}
