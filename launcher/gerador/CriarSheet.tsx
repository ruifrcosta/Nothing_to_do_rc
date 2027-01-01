import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { useLlm, structured, type ChatMsg } from '@nothing/core/llm';
import { Button, Chip, Chips, Field, Sheet, T, tap } from '@nothing/ui/componentes';
import { catalogoActual } from '@nothing/services/gerador/catalogo';
import { comporPorRegras, EXEMPLOS } from '@nothing/services/gerador/compor';
import { gerar, type Geracao } from '@nothing/services/gerador/modelo';
import { NOME_PECA, noEm, type Espec, type No } from '@nothing/services/gerador/espec';
import { aplicar, metricasPossiveis, mudarMetrica, mudarTamanho, mudarTipo, tamanhosPossiveis, tiposPossiveis } from '@nothing/services/gerador/ajustar';
import { codigoDe } from '@nothing/services/gerador/partilha';
import { padroes, type Sugestao, mantido, conceitosDaEspec } from '@nothing/services/gerador/aprender';
import { dispensarSugestao, guardarNaBiblioteca, lerBiblioteca, lerDispensados, lerObservacoes, actualizarGuardado } from '@nothing/services/gerador/store';
import { ensureMic, hear, MIC_TEXT, errorCode, voiceErrorText } from '../apps/assistant/voice';
import { GeneratedWidget } from './GeneratedWidget';
import { COMO_JUNTAR, podeJuntarAoInicio, porNoInicio } from './inicio';
import { caps } from './pecas';
import { tLauncher } from '../i18n';

/*
 * Criar widget por pedido: a pessoa escreve ou diz o que quer ver e a pré-visualização muda enquanto escreve (regras,
 * instantâneas). O modelo do telefone entra quando a pessoa o pede ou quando as regras não perceberam. Ajustar deixa
 * tocar numa peça para lhe mudar o tipo, a métrica ou retirá-la, e mudar o tamanho. Guardar põe na biblioteca;
 * Partilhar dá um código só com a especificação; Pôr no início junta-o às páginas.
 */

type Props = {
  visivel: boolean;
  aoFechar: () => void;
  pedidoInicial?: string;
  /** Editar um widget já guardado. */
  guardado?: { id: string; espec: Espec; pedido: string } | null;
};

const ESPERA_MS = 280;

function Microfone({ cor }: { cor: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: 9, height: 13, borderRadius: 5, borderWidth: 1.6, borderColor: cor }} />
      <View style={{ width: 1.6, height: 4, backgroundColor: cor }} />
    </View>
  );
}

export function CriarSheet({ visivel, aoFechar, pedidoInicial, guardado }: Props) {
  const { theme } = useTheme();
  const { width: larguraEcra } = useWindowDimensions();
  const llm = useLlm();
  const modeloPronto = llm.status === 'ready';
  const [pedido, setPedido] = useState(pedidoInicial ?? guardado?.pedido ?? '');
  const [gen, setGen] = useState<Geracao | null>(null);
  const [espec, setEspec] = useState<Espec | null>(guardado?.espec ?? null);
  const [ajustar, setAjustar] = useState(false);
  const [sel, setSel] = useState<number[] | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [aOuvir, setAOuvir] = useState(false);
  const [aCompor, setACompor] = useState(false);
  const [guardadoId, setGuardadoId] = useState<string | null>(guardado?.id ?? null);
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const editadoAMao = useRef(!!guardado);

  // Ao abrir: estado limpo e sugestões aprendidas.
  useEffect(() => {
    if (!visivel) return;
    setPedido(pedidoInicial ?? guardado?.pedido ?? '');
    setEspec(guardado?.espec ?? null); setGuardadoId(guardado?.id ?? null); editadoAMao.current = !!guardado;
    setAjustar(false); setSel(null); setNota(null); setGen(null);
    (async () => {
      const [obs, bib, disp] = await Promise.all([lerObservacoes(), lerBiblioteca(), lerDispensados()]);
      const agora = Date.now();
      setSugestoes(padroes(obs, agora, { cobertos: bib.filter((g) => mantido(g, agora)).map((g) => conceitosDaEspec(g.espec)), dispensados: disp }));
    })().catch(() => setSugestoes([]));
  }, [visivel]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pré-visualização ao vivo, por regras, enquanto escreve.
  useEffect(() => {
    if (!visivel || editadoAMao.current) return;
    const id = setTimeout(() => {
      if (!pedido.trim()) { setGen(null); setEspec(null); return; }
      const r = comporPorRegras(pedido, catalogoActual());
      setGen({ ...r, origem: 'regras' });
      setEspec(r.espec);
      setSel(null);
      setGuardadoId(null);
    }, ESPERA_MS);
    return () => clearTimeout(id);
  }, [pedido, visivel]);

  const escrever = (t: string) => { editadoAMao.current = false; setNota(null); setPedido(t); };

  const comModelo = async () => {
    if (!pedido.trim() || aCompor) return;
    setACompor(true); setNota(null);
    try {
      const g = await gerar(pedido, catalogoActual(), { modelo: (m, s, n) => structured(m as ChatMsg[], s, n), preferirModelo: true });
      setGen(g); setEspec(g.espec); setSel(null); setGuardadoId(null); editadoAMao.current = false;
      if (g.origem === 'regras') setNota(tLauncher('gerador_criar.modelo_nao_deu_resposta'));
    } catch { setNota(tLauncher('gerador_criar.modelo_nao_respondeu_fica')); }
    finally { setACompor(false); }
  };

  const ouvir = async () => {
    if (aOuvir) return;
    const mic = await ensureMic();
    if (mic !== 'ok') { setNota(MIC_TEXT[mic]); return; }
    setAOuvir(true); setNota(null);
    try { const dito = (await hear()).trim(); if (dito) escrever(dito); }
    catch (e) { setNota(voiceErrorText(errorCode(e))); }
    finally { setAOuvir(false); }
  };

  const mudar = (fn: (e: Espec) => ReturnType<typeof aplicar>) => {
    if (!espec) return;
    const r = fn(espec);
    if (!r.ok) { setNota(r.erros[0]); tap('warn'); return; }
    tap('select');
    editadoAMao.current = true;
    setEspec(r.espec); setGuardadoId(null); setNota(null);
  };

  const guardar = async (): Promise<string | null> => {
    if (!espec) return null;
    if (guardadoId) return guardadoId;
    if (guardado?.id && editadoAMao.current) { await actualizarGuardado(guardado.id, { espec, pedido }); setGuardadoId(guardado.id); return guardado.id; }
    const g = await guardarNaBiblioteca(espec, pedido, gen?.origem ?? 'regras');
    setGuardadoId(g.id);
    return g.id;
  };

  const porInicio = async () => {
    if (!espec) return;
    const id = await guardar();
    if (podeJuntarAoInicio() && (await porNoInicio(espec, { guardado: id ?? undefined, pedido }))) { tap('success'); setNota(tLauncher('gerador_criar.esta_ecra_inicial')); aoFechar(); return; }
    setNota(COMO_JUNTAR);
  };

  const partilhar = async () => {
    if (!espec) return;
    try { await Share.share({ message: tLauncher('gerador_criar.widget_fdaie_cole_este', { titulo: espec.titulo, v: codigoDe(espec) }) }); } catch {}
  };

  // Pré-visualização à escala da grelha do início (4 colunas, células quadradas).
  const largura = Math.min(larguraEcra, 560) - 48;
  const gap = theme.sp(8);
  const celula = (largura - gap * 3) / 4;
  const dim = espec ? { width: celula * espec.tamanho.w + gap * (espec.tamanho.w - 1), height: celula * espec.tamanho.h + gap * (espec.tamanho.h - 1) } : null;
  const peca: No | null = espec && sel ? noEm(espec.raiz, sel) : null;
  const cat = useMemo(() => (visivel ? catalogoActual() : null), [visivel, espec]);

  return (
    <Sheet visible={visivel} onClose={aoFechar}>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingBottom: 8 }}>
        <View style={{ gap: 2 }}>
          <T size={20} weight="600" accessibilityRole="header">{guardado ? tLauncher('gerador_criar.ajustar_widget') : tLauncher('gerador_criar.criar_widget_pedido')}</T>
          <T size={13} muted>{tLauncher('gerador_criar.descreva_quer_ver_widget')}</T>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
          <Field containerStyle={{ flex: 1 }} value={pedido} onChangeText={escrever} placeholder={aOuvir ? tLauncher('gerador_criar.ouvir') : tLauncher('gerador_criar.exemplo_jejum_agua_lado')} multiline maxLength={300}
            returnKeyType="done" blurOnSubmit onSubmitEditing={() => { if (!espec && modeloPronto) comModelo(); }} accessibilityLabel={tLauncher('gerador_criar.quer_ver_widget')} />
          <Pressable onPress={() => { ouvir().catch(() => {}); }} accessibilityRole="button" accessibilityLabel={aOuvir ? tLauncher('gerador_criar.ouvir') : tLauncher('gerador_criar.dizer_pedido')} accessibilityState={{ busy: aOuvir }}
            style={({ pressed }) => ({ width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: aOuvir ? theme.accent : pressed ? theme.line : theme.card, borderWidth: aOuvir ? 0 : 1, borderColor: theme.line })}>
            <Microfone cor={aOuvir ? theme.accentInk : theme.ink} />
          </Pressable>
        </View>

        {!pedido.trim() && sugestoes.map((s) => (
          <View key={s.chave} style={{ borderRadius: theme.r.m, borderWidth: 1, borderColor: theme.accent, padding: 16, gap: 8 }}>
            <T size={11} style={[caps, { color: theme.accent }]}>{tLauncher('gerador_criar.sugestao_si')}</T>
            <T size={14}>{s.motivo}</T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Chip label={tLauncher('gerador_criar.criar', { pedido: s.pedido })} onPress={() => escrever(s.pedido)} />
              <Chip label={tLauncher('gerador_criar.agora_nao')} onPress={() => { dispensarSugestao(s.chave).catch(() => {}); setSugestoes((l) => l.filter((x) => x.chave !== s.chave)); }} />
            </View>
          </View>
        ))}

        {!pedido.trim() ? (
          <View style={{ gap: 8 }}>
            <T size={11} muted style={caps}>{tLauncher('gerador_criar.experimente')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{EXEMPLOS.map((e) => <Chip key={e} label={e} onPress={() => escrever(e)} />)}</View>
          </View>
        ) : null}

        {espec && dim ? (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T size={11} muted style={caps}>{ajustar ? tLauncher('gerador_criar.toque_numa_peca_ajustar') : tLauncher('gerador_criar.pre_visualizacao_x', { w: espec.tamanho.w, h: espec.tamanho.h })}</T>
              <Pressable onPress={() => { tap('select'); setAjustar((a) => !a); setSel(null); }} accessibilityRole="button" accessibilityState={{ selected: ajustar }} hitSlop={8} style={{ minHeight: 32, justifyContent: 'center' }}>
                <T size={13} weight="600" style={{ color: ajustar ? theme.accent : theme.ink }}>{ajustar ? tLauncher('gerador_criar.concluir') : tLauncher('gerador_criar.ajustar')}</T>
              </Pressable>
            </View>
            <Grelha largura={largura} celula={celula} gap={gap} linhas={espec.tamanho.h}>
              <GeneratedWidget spec={espec} size={dim} edicao={ajustar ? { seleccionado: sel, aoTocar: setSel } : undefined} />
            </Grelha>
            {gen && (gen.entendidos.length || gen.avisos.length) && !editadoAMao.current ? (
              <T size={12} muted>{[gen.entendidos.length ? tLauncher('gerador_criar.percebi', { entendidos: gen.entendidos.join(', ') }) : '', gen.origem === 'modelo' ? tLauncher('gerador_criar.composto_modelo_telefone') : '', ...gen.avisos.slice(0, 2)].filter(Boolean).join(' ')}</T>
            ) : null}
          </View>
        ) : pedido.trim() && gen ? (
          <View style={{ gap: 8, paddingVertical: 8 }}>
            <T size={14}>{gen.avisos[0] ?? tLauncher('gerador_criar.nao_percebi_mostrar')}</T>
            {!modeloPronto ? <T size={12} muted>{tLauncher('gerador_criar.modelo_fdaie_instalado_pedidos')}</T> : null}
          </View>
        ) : null}

        {modeloPronto && pedido.trim() && !editadoAMao.current ? (
          <Button kind="ghost" label={aCompor ? tLauncher('gerador_criar.compor_modelo') : tLauncher('gerador_criar.compor_modelo_telefone')} onPress={comModelo} disabled={aCompor} />
        ) : null}

        {ajustar && espec && cat ? (
          <View style={{ gap: 12, borderTopWidth: 1, borderColor: theme.line, paddingTop: 12 }}>
            {peca ? (
              <>
                <T size={14} weight="600">{NOME_PECA[peca.t]}</T>
                {tiposPossiveis(peca).length > 1 ? (
                  <Chips>{tiposPossiveis(peca).map((t) => <Chip key={t} label={NOME_PECA[t]} active={peca.t === t} onPress={() => { const n = mudarTipo(peca, t, cat); if (n) mudar((e) => aplicar(e, sel!, n, cat)); }} />)}</Chips>
                ) : null}
                {metricasPossiveis(peca, cat).length ? (
                  <Chips>{metricasPossiveis(peca, cat).slice(0, 10).map((m) => <Chip key={m.id} label={m.label} onPress={() => { const n = mudarMetrica(peca, m.id, cat); if (n) mudar((e) => aplicar(e, sel!, n, cat)); }} />)}</Chips>
                ) : null}
                <Chip label={tLauncher('gerador_criar.retirar_esta_peca')} onPress={() => { mudar((e) => aplicar(e, sel!, null, cat)); setSel(null); }} />
              </>
            ) : <T size={13} muted>{tLauncher('gerador_criar.toque_numa_peca_pre')}</T>}
            <T size={11} muted style={caps}>{tLauncher('gerador_criar.tamanho')}</T>
            <Chips>{tamanhosPossiveis(espec.raiz).map((t) => <Chip key={`${t.w}x${t.h}`} label={`${t.w} x ${t.h}`} active={espec.tamanho.w === t.w && espec.tamanho.h === t.h} onPress={() => mudar((e) => mudarTamanho(e, t, cat))} />)}</Chips>
          </View>
        ) : null}

        {nota ? <T size={13} style={{ color: theme.accent }} accessibilityLiveRegion="polite">{nota}</T> : null}

        {espec ? (
          <View style={{ gap: 8 }}>
            <Button kind="accent" label={tLauncher('gerador_criar.ecra_inicial')} onPress={() => { porInicio().catch(() => {}); }} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button style={{ flex: 1 }} kind="ghost" label={guardadoId ? tLauncher('gerador_criar.guardado') : tLauncher('gerador_criar.guardar')} disabled={!!guardadoId} onPress={() => { guardar().then(() => { tap('success'); setNota(tLauncher('gerador_criar.guardado_biblioteca')); }).catch(() => {}); }} />
              <Button style={{ flex: 1 }} kind="ghost" label={tLauncher('gerador_criar.partilhar')} onPress={() => { partilhar().catch(() => {}); }} />
            </View>
            <T size={11.5} muted>{tLauncher('gerador_criar.codigo_partilhado_leva_so')}</T>
          </View>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

/** Fundo com a grelha do início em pontos, para ver o tamanho real do widget. */
function Grelha({ largura, celula, gap, linhas, children }: { largura: number; celula: number; gap: number; linhas: number; children: React.ReactNode }) {
  const { theme } = useTheme();
  const altura = celula * linhas + gap * (linhas - 1);
  return (
    <View style={{ width: largura, height: altura }}>
      {Array.from({ length: linhas + 1 }).flatMap((_, r) => Array.from({ length: 5 }).map((__, c) => (
        <View key={`${r}-${c}`} style={{ position: 'absolute', width: 3, height: 3, borderRadius: 1.5, backgroundColor: theme.line,
          left: Math.max(0, Math.min(largura - 3, c * (celula + gap) - gap / 2 - 1.5)), top: Math.max(0, Math.min(altura - 3, r * (celula + gap) - gap / 2 - 1.5)) }} />
      )))}
      {children}
    </View>
  );
}
