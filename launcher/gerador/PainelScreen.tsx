import React, { useEffect, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { useLlm, structured, type ChatMsg } from '@nothing/core/llm';
import { useNav } from '@nothing/core/nav';
import type { ScreenProps } from '@nothing/core/registry';
import { Button, EmptyState, Field, Screen, T, tap } from '@nothing/ui/componentes';
import { catalogoActual } from '@nothing/services/gerador/catalogo';
import { comporPorRegras } from '@nothing/services/gerador/compor';
import { gerar, type Geracao } from '@nothing/services/gerador/modelo';
import { eContentor, type Espec } from '@nothing/services/gerador/espec';
import { tamanhoMinimo } from '@nothing/services/gerador/validar';
import { conceitosDaEspec } from '@nothing/services/gerador/aprender';
import { guardarNaBiblioteca, registarObservacoes } from '@nothing/services/gerador/store';
import { GeneratedWidget } from './GeneratedWidget';
import { COMO_JUNTAR, podeJuntarAoInicio, porNoInicio } from './inicio';
import { caps } from './pecas';

/*
 * Painel por pedido: o mesmo formato dos widgets, com mais espaço. Aberto pela barra FDAIE ("mostra-me o meu dia")
 * ou daqui. Cada parte do pedido fica num cartão próprio; dá para guardar como widget ou pôr no início.
 */

/** Cartões do painel: cada bloco da coluna principal num cartão, com a altura do seu conteúdo. */
export function blocosDoPainel(e: Espec): Espec[] {
  const filhos = e.raiz.t === 'coluna' && eContentor(e.raiz) ? e.raiz.filhos : [e.raiz];
  return filhos.map((raiz) => ({ ...e, raiz, tamanho: { w: 4, h: tamanhoMinimo(raiz).h } }));
}

export function PainelScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const { setParams } = useNav();
  const llm = useLlm();
  const pedido = typeof params?.pedido === 'string' && params.pedido.trim() ? params.pedido : 'o meu dia';
  const [texto, setTexto] = useState(pedido);
  const [gen, setGen] = useState<Geracao | null>(null);
  const [aCompor, setACompor] = useState(false);
  const [nota, setNota] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setTexto(pedido); setNota(null);
    const cat = catalogoActual();
    const r = comporPorRegras(pedido, cat, { modo: 'painel' });
    setGen({ ...r, origem: 'regras' });
    if (r.espec) registarObservacoes(conceitosDaEspec(r.espec).map((c) => ({ at: Date.now(), c }))).catch(() => {});
    if (!r.espec && llm.status === 'ready') {
      setACompor(true);
      gerar(pedido, cat, { modo: 'painel', modelo: (m, s, n) => structured(m as ChatMsg[], s, n) })
        .then((g) => { if (vivo) setGen(g); }).catch(() => {}).finally(() => { if (vivo) setACompor(false); });
    }
    return () => { vivo = false; };
  }, [pedido]); // eslint-disable-line react-hooks/exhaustive-deps

  const espec = gen?.espec ?? null;
  const largura = Math.min(width, 720) - 40;

  const guardarComoWidget = async (eInicio: boolean) => {
    const w = comporPorRegras(pedido, catalogoActual()).espec ?? espec;
    if (!w) return;
    const g = await guardarNaBiblioteca(w, pedido, gen?.origem ?? 'regras');
    if (eInicio && podeJuntarAoInicio() && (await porNoInicio(w, { guardado: g.id, pedido }))) { tap('success'); setNota('Está no ecrã inicial.'); return; }
    tap('success');
    setNota(eInicio ? COMO_JUNTAR : 'Guardado na biblioteca do Ecrã por pedido.');
  };

  return (
    <Screen title={espec?.titulo ?? 'Painel por pedido'} subtitle="Painel por pedido, com os seus dados">
      <View style={{ gap: 16 }}>
        <Field value={texto} onChangeText={setTexto} placeholder="Mostra-me o meu dia" returnKeyType="go" accessibilityLabel="Pedir outro painel"
          onSubmitEditing={() => { if (texto.trim() && texto.trim() !== pedido) setParams({ pedido: texto.trim() }); }} />
        {espec ? blocosDoPainel(espec).map((b, i) => (
          <GeneratedWidget key={`${i}-${JSON.stringify(b.raiz).length}`} spec={b} size={{ width: largura, height: Math.max(110, b.tamanho.h * 92) }} modo="painel" titulo={false} />
        )) : aCompor ? (
          <T size={14} muted>A compor com o modelo do telefone.</T>
        ) : (
          <EmptyState title="Não percebi o que mostrar" hint={gen?.avisos[0] ?? 'Experimente: o meu dia, saúde de hoje, jejum e água.'} />
        )}
        {gen?.avisos.length && espec ? <T size={12} muted>{gen.avisos.slice(0, 2).join(' ')}</T> : null}
        {nota ? <T size={13} style={{ color: theme.accent }} accessibilityLiveRegion="polite">{nota}</T> : null}
        {espec ? (
          <View style={{ gap: 8 }}>
            <Button kind="accent" label="Pôr no ecrã inicial como widget" onPress={() => { guardarComoWidget(true).catch(() => {}); }} />
            <Button kind="ghost" label="Guardar na biblioteca" onPress={() => { guardarComoWidget(false).catch(() => {}); }} />
          </View>
        ) : null}
        <T size={11} muted style={caps}>{gen?.origem === 'modelo' ? 'Composto com o modelo do telefone' : 'Composto por regras, no telefone'}</T>
      </View>
    </Screen>
  );
}
