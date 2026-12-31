import React, { useEffect, useState } from 'react';
import { Pressable, Share, View, useWindowDimensions } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import type { ScreenProps } from '@nothing/core/registry';
import { Button, Chip, EmptyState, Field, Screen, SectionTitle, T, surfaceStyle, tap } from '@nothing/ui/componentes';
import { catalogoActual } from '@nothing/services/gerador/catalogo';
import { validarEspec } from '@nothing/services/gerador/validar';
import { codigoDe, lerCodigo } from '@nothing/services/gerador/partilha';
import { conceitosDaEspec, mantido, padroes, type Guardado, type Sugestao } from '@nothing/services/gerador/aprender';
import {
  dispensarSugestao, esquecerAprendizagem, guardarNaBiblioteca, lerDispensados, lerObservacoes, removerDaBiblioteca, useBiblioteca, aoMudar,
} from '@nothing/services/gerador/store';
import { GeneratedWidget } from './GeneratedWidget';
import { CriarSheet } from './CriarSheet';
import { COMO_JUNTAR, podeJuntarAoInicio, porNoInicio } from './inicio';
import { caps } from './pecas';

/*
 * Ecrã por pedido: criar widgets e painéis a partir do que a pessoa descreve, a biblioteca dos que guardou (os que
 * mantém no início primeiro), sugestões quando um padrão se repete, colar um código partilhado e o que fica guardado.
 */

export function BibliotecaScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { go, setParams } = useNav();
  const { width } = useWindowDimensions();
  const lista = useBiblioteca();
  const [criar, setCriar] = useState<{ pedido?: string; guardado?: Guardado | null } | null>(null);
  const [painel, setPainel] = useState('');
  const [codigo, setCodigo] = useState('');
  const [nota, setNota] = useState<string | null>(null);
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [apagado, setApagado] = useState<Guardado | null>(null);

  // Pedido vindo da barra FDAIE, do convite do widget no início ou de um atalho.
  useEffect(() => {
    if (params?.criar || typeof params?.pedido === 'string') {
      setCriar({ pedido: typeof params.pedido === 'string' ? params.pedido : undefined });
      setParams({ criar: undefined, pedido: undefined });
    }
  }, [params?.criar, params?.pedido]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const ler = () => {
      Promise.all([lerObservacoes(), lerDispensados()]).then(([obs, disp]) => {
        const agora = Date.now();
        setSugestoes(padroes(obs, agora, { cobertos: lista.filter((g) => mantido(g, agora)).map((g) => conceitosDaEspec(g.espec)), dispensados: disp }));
      }).catch(() => {});
    };
    ler();
    return aoMudar(ler);
  }, [lista]);

  const largura = Math.min(width, 720) - 40;
  const gap = theme.sp(8);
  const celula = (largura - gap * 3) / 4;
  const cat = catalogoActual();

  const colar = async () => {
    const r = lerCodigo(codigo, cat);
    if (!r.ok) { tap('warn'); setNota(r.erros[0]); return; }
    await guardarNaBiblioteca(r.espec, '', 'codigo');
    tap('success');
    setCodigo('');
    setNota(r.avisos.length ? `Juntei "${r.espec.titulo}". ${r.avisos[0]}` : `Juntei "${r.espec.titulo}" à biblioteca.`);
  };

  const apagar = async (g: Guardado) => { await removerDaBiblioteca(g.id); setApagado(g); tap('select'); };
  const repor = async () => { if (!apagado) return; await guardarNaBiblioteca(apagado.espec, apagado.pedido, apagado.origem); setApagado(null); };

  return (
    <Screen title="Ecrã por pedido" subtitle="Widgets e painéis feitos a partir do que pede">
      <View style={{ gap: 20 }}>
        <Pressable onPress={() => { tap('light'); setCriar({}); }} accessibilityRole="button" accessibilityLabel="Criar widget por pedido"
          style={({ pressed }) => [{ backgroundColor: theme.invert, borderRadius: theme.r.l, padding: theme.sp(20), gap: 8, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
          <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === 3 ? theme.accent : theme.onInvert, opacity: i === 3 ? 1 : 0.5 + i * 0.15 }} />)}</View>
          <T size={20} weight="600" style={{ color: theme.onInvert }}>Criar widget por pedido</T>
          <T size={13} style={{ color: theme.onInvert, opacity: 0.75 }}>Escreva ou diga o que quer ver. A pré-visualização muda enquanto escreve.</T>
        </Pressable>

        <View style={{ gap: 8 }}>
          <Field label="Painel por pedido" value={painel} onChangeText={setPainel} placeholder="Mostra-me o meu dia" returnKeyType="go"
            onSubmitEditing={() => { go('gerador', 'painel', { pedido: painel.trim() || 'o meu dia' }); }} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {['O meu dia', 'Saúde de hoje', 'Foco'].map((p) => <Chip key={p} label={p} onPress={() => go('gerador', 'painel', { pedido: p })} />)}
          </View>
        </View>

        {sugestoes.map((s) => (
          <View key={s.chave} style={{ borderRadius: theme.r.l, borderWidth: 1, borderColor: theme.accent, padding: theme.sp(16), gap: 12 }}>
            <T size={11} style={[caps, { color: theme.accent }]}>Sugestão para si</T>
            <T size={15}>{s.motivo}</T>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Chip label={`Criar: ${s.pedido}`} active onPress={() => setCriar({ pedido: s.pedido })} />
              <Chip label="Agora não" onPress={() => { dispensarSugestao(s.chave).catch(() => {}); }} />
            </View>
          </View>
        ))}

        <View style={{ gap: 12 }}>
          <SectionTitle>A sua biblioteca</SectionTitle>
          {apagado ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <T size={13} muted>{`Apagou "${apagado.espec.titulo}".`}</T>
              <Chip label="Desfazer" onPress={() => { repor().catch(() => {}); }} />
            </View>
          ) : null}
          {!lista.length ? <EmptyState title="Ainda não guardou widgets" hint="Os widgets que criar e guardar ficam aqui, e os que mantém no início aparecem primeiro." /> : null}
          {lista.map((g) => {
            const v = validarEspec(g.espec, cat);
            if (!v.ok) {
              return (
                <View key={g.id} style={[surfaceStyle(theme), { borderRadius: theme.r.l, padding: 16, gap: 8 }]}>
                  <T size={15} weight="600">{g.espec.titulo}</T>
                  <T size={13} muted>Usa apps que já não estão neste telefone.</T>
                  <Chip label="Apagar" onPress={() => { apagar(g).catch(() => {}); }} />
                </View>
              );
            }
            const e = v.espec;
            const dim = { width: celula * e.tamanho.w + gap * (e.tamanho.w - 1), height: celula * e.tamanho.h + gap * (e.tamanho.h - 1) };
            return (
              <View key={g.id} style={{ gap: 8 }}>
                <GeneratedWidget spec={e} size={dim} titulo />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {mantido(g, Date.now()) ? <T size={11} style={[caps, { color: theme.accent }]}>No início</T> : null}
                  {g.origem === 'codigo' ? <T size={11} muted style={caps}>Recebido</T> : null}
                  <Chip label="Ajustar" onPress={() => setCriar({ guardado: g })} />
                  <Chip label="Pôr no início" onPress={async () => { const ok = podeJuntarAoInicio() && (await porNoInicio(e, { guardado: g.id, pedido: g.pedido })); setNota(ok ? `"${e.titulo}" está no ecrã inicial.` : COMO_JUNTAR); }} />
                  <Chip label="Partilhar" onPress={() => { Share.share({ message: `${e.titulo}\nWidget do FDAIE: cole este código em Ecrã por pedido, Colar código.\n${codigoDe(e)}` }).catch(() => {}); }} />
                  <Chip label="Apagar" onPress={() => { apagar(g).catch(() => {}); }} />
                </View>
              </View>
            );
          })}
        </View>

        {nota ? <T size={13} style={{ color: theme.accent }} accessibilityLiveRegion="polite">{nota}</T> : null}

        <View style={{ gap: 8 }}>
          <SectionTitle>Colar código</SectionTitle>
          <Field value={codigo} onChangeText={setCodigo} placeholder="FDAIE1..." autoCapitalize="none" autoCorrect={false} multiline maxLength={2400}
            helper="Um código partilhado leva só a forma do widget. O que não existir neste telefone fica de fora." />
          <Button kind="ghost" label="Juntar à biblioteca" disabled={!codigo.trim()} onPress={() => { colar().catch(() => {}); }} />
        </View>

        <View style={{ gap: 8 }}>
          <SectionTitle>Privacidade</SectionTitle>
          <T size={13} muted>Os widgets lêem as suas métricas e as ferramentas de leitura das apps, no telefone. As acções seguem as regras do agente: mudanças nos seus dados correm com Desfazer; o que chega a outra pessoa ou app pede sempre confirmação no FDAIE.</T>
          <T size={13} muted>Para sugerir widgets, o FDAIE guarda só que coisa consultou e a que horas, durante 21 dias. Nunca os valores.</T>
          <Button kind="ghost" label="Esquecer o que aprendi" onPress={() => { esquecerAprendizagem().then(() => { tap('success'); setNota('Esqueci as consultas e as sugestões dispensadas. A biblioteca fica.'); }).catch(() => {}); }} />
        </View>
      </View>

      <CriarSheet visivel={!!criar} aoFechar={() => setCriar(null)} pedidoInicial={criar?.pedido}
        guardado={criar?.guardado ? { id: criar.guardado.id, espec: criar.guardado.espec, pedido: criar.guardado.pedido } : null} />
    </Screen>
  );
}
