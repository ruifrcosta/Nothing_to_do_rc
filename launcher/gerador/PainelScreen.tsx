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
import { tLauncher } from '../i18n';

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
  const pedido = typeof params?.pedido === 'string' && params.pedido.trim() ? params.pedido : tLauncher.in('pt', 'gerador_painel.meu_dia');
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
    if (eInicio && podeJuntarAoInicio() && (await porNoInicio(w, { guardado: g.id, pedido }))) { tap('success'); setNota(tLauncher('gerador_painel.esta_ecra_inicial')); return; }
    tap('success');
    setNota(eInicio ? COMO_JUNTAR : tLauncher('gerador_painel.guardado_biblioteca_ecra_pedido'));
  };

  return (
    <Screen title={espec?.titulo ?? tLauncher('gerador_painel.painel_pedido')} subtitle={tLauncher('gerador_painel.painel_pedido_seus_dados')}>
      <View style={{ gap: 16 }}>
        <Field value={texto} onChangeText={setTexto} placeholder={tLauncher('gerador_painel.mostra_me_meu_dia')} returnKeyType="go" accessibilityLabel={tLauncher('gerador_painel.pedir_outro_painel')}
          onSubmitEditing={() => { if (texto.trim() && texto.trim() !== pedido) setParams({ pedido: texto.trim() }); }} />
        {espec ? blocosDoPainel(espec).map((b, i) => (
          <GeneratedWidget key={`${i}-${JSON.stringify(b.raiz).length}`} spec={b} size={{ width: largura, height: Math.max(110, b.tamanho.h * 92) }} modo="painel" titulo={false} />
        )) : aCompor ? (
          <T size={14} muted>{tLauncher('gerador_painel.compor_modelo_telefone')}</T>
        ) : (
          <EmptyState title={tLauncher('gerador_painel.nao_percebi_mostrar')} hint={gen?.avisos[0] ?? tLauncher('gerador_painel.experimente_meu_dia_saude')} />
        )}
        {gen?.avisos.length && espec ? <T size={12} muted>{gen.avisos.slice(0, 2).join(' ')}</T> : null}
        {nota ? <T size={13} style={{ color: theme.accent }} accessibilityLiveRegion="polite">{nota}</T> : null}
        {espec ? (
          <View style={{ gap: 8 }}>
            <Button kind="accent" label={tLauncher('gerador_painel.ecra_inicial_como_widget')} onPress={() => { guardarComoWidget(true).catch(() => {}); }} />
            <Button kind="ghost" label={tLauncher('gerador_painel.guardar_biblioteca')} onPress={() => { guardarComoWidget(false).catch(() => {}); }} />
          </View>
        ) : null}
        <T size={11} muted style={caps}>{gen?.origem === 'modelo' ? tLauncher('gerador_painel.composto_modelo_telefone') : tLauncher('gerador_painel.composto_regras_telefone')}</T>
      </View>
    </Screen>
  );
}
