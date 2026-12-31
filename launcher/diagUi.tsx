import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Chips, Dot, Row, SectionTitle, Sheet, T, tap, uiBusy } from '@nothing/ui/componentes';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { load, save } from '@nothing/core/storage';
import { currentVersion } from './system';
import { flush, getConsent, onConsent, peekQueue, queueSize, setConsent, type Consent, type WireEvent } from '@nothing/core/telemetry';
import { SLOW_SCREEN_MS, onPerf, perfSnapshot, watchFps, type PerfSnapshot } from '@nothing/core/perf';

/*
 * Interface do diagnóstico: a pergunta única sobre os relatórios, as opções em Definições > Sobre >
 * Registo de erros e a camada de desempenho para programador (activa com 7 toques na versão).
 */

const WHAT_IS_SENT =
  'O que é enviado: o tipo de erro e a app do NOTHING onde aconteceu, a mensagem e o ponto do código onde falhou, tempos de arranque e de abertura dos ecrãs, bloqueios da app, a versão do NOTHING, a marca e o modelo do telefone, a versão do Android e um número aleatório desta instalação, que não está ligado a nenhuma conta.';
const WHAT_IS_NOT =
  'O que nunca é enviado: a sua conta, o email, mensagens, notas, contactos, localização ou endereços completos das páginas que abre. Nos erros de ligação vai só o nome do servidor.';
const WHERE =
  'Os relatórios ficam 30 dias num servidor Neon na Europa e servem só para corrigir erros. Pode mudar a escolha em Definições, Sobre, Registo de erros.';

// ------------------------------------------------------------ preferências de programador

const DEV_KEY = 'diag:dev';
const OVERLAY_KEY = 'diag:overlay';
let overlayOn = false;
const overlaySubs = new Set<(v: boolean) => void>();
load<boolean>(OVERLAY_KEY, false).then((v) => { overlayOn = !!v; overlaySubs.forEach((f) => f(overlayOn)); }).catch(() => {});
function setOverlay(v: boolean) { overlayOn = v; save(OVERLAY_KEY, v); overlaySubs.forEach((f) => f(v)); }
function useOverlay() {
  const [v, setV] = useState(overlayOn);
  useEffect(() => { overlaySubs.add(setV); setV(overlayOn); return () => { overlaySubs.delete(setV); }; }, []);
  return v;
}

function useConsent() {
  const [c, setC] = useState<Consent | undefined>(undefined);
  useEffect(() => { getConsent().then(setC).catch(() => setC(null)); return onConsent(setC); }, []);
  return c;
}

// ------------------------------------------------------------ pergunta única

/** Folha "Enviar relatórios de erros?", mostrada uma vez no ecrã inicial enquanto não houver resposta. */
function ConsentSheet() {
  const consent = useConsent();
  const { route } = useNav();
  const [open, setOpen] = useState(false);
  const shown = useRef(false);
  const onHome = route.moduleId === null && route.screen === 'home';
  useEffect(() => {
    if (consent !== null || shown.current || !onHome) return;
    // Espera 6 s no ecrã inicial e só aparece com nada aberto por cima (gaveta, outra folha): antes abria por
    // cima das opções da gaveta, duas folhas empilhadas.
    let t: ReturnType<typeof setTimeout>;
    const tryOpen = () => {
      if (uiBusy()) { t = setTimeout(tryOpen, 4000); return; }
      shown.current = true;
      setOpen(true);
    };
    t = setTimeout(tryOpen, 6000);
    return () => clearTimeout(t);
  }, [consent, onHome]);
  const choose = (v: 'sim' | 'nao') => { setOpen(false); setConsent(v).catch(() => {}); };
  return (
    <Sheet visible={open} onClose={() => setOpen(false)}>
      <View style={{ gap: 12 }}>
        <Dot size={26} accessibilityRole="header">Enviar relatórios de erros?</Dot>
        <T size={15}>Quando uma app do NOTHING falha ou fica lenta, o NOTHING pode enviar um relatório técnico ao programador para o problema ser corrigido.</T>
        <T size={14} muted>{WHAT_IS_SENT}</T>
        <T size={14} muted>{WHAT_IS_NOT}</T>
        <T size={13} muted>{WHERE}</T>
        <View style={{ gap: 12, marginTop: 4 }}>
          <Button kind="accent" label="Enviar" onPress={() => choose('sim')} />
          <Button kind="ghost" label="Não enviar" onPress={() => choose('nao')} />
        </View>
      </View>
    </Sheet>
  );
}

// ------------------------------------------------------------ camada de desempenho

function PerfOverlay() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [s, setS] = useState<PerfSnapshot>(perfSnapshot);
  useEffect(() => {
    const stop = watchFps();
    const off = onPerf(() => setS(perfSnapshot()));
    return () => { off(); stop(); };
  }, []);
  const slow = s.lastRenderMs != null && s.lastRenderMs > SLOW_SCREEN_MS;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.overlay, { top: insets.top + 6, backgroundColor: theme.invert, borderColor: theme.line }]}>
      <T size={11} style={{ color: theme.onInvert }}>{`Fotogramas/s ${s.fps ?? '...'}`}</T>
      <T size={11} style={{ color: theme.onInvert }}>{`Bloqueios ${s.stalls}${s.worstStallMs ? ` (máx. ${s.worstStallMs} ms)` : ''}`}</T>
      <T size={11} style={{ color: slow ? theme.accent : theme.onInvert }}>{`Ecrã ${s.lastRenderMs != null ? `${s.lastRenderMs} ms` : '...'}`}</T>
      <T size={10} style={{ color: theme.onInvert, opacity: 0.7 }} numberOfLines={1}>{s.screen}</T>
    </View>
  );
}

/** Camada global: a pergunta dos relatórios e, se ligada, a camada de desempenho. */
export function DiagLayer() {
  const overlay = useOverlay();
  return (
    <>
      <ConsentSheet />
      {overlay && <PerfOverlay />}
    </>
  );
}

// ------------------------------------------------------------ Definições > Sobre > Registo de erros

const KIND_LABEL: Record<string, string> = {
  js_error: 'Erro', js_fatal: 'Erro que fechou a app', native_crash: 'Erro nativo', anr: 'App sem responder',
  perf: 'Desempenho', screen_slow: 'Ecrã lento', startup: 'Arranque', api_error: 'Erro de ligação',
};

/** Opções dos relatórios, mostradas por baixo do registo local de erros. */
export function DiagSettings() {
  const { theme } = useTheme();
  const consent = useConsent();
  const overlay = useOverlay();
  const [size, setSize] = useState<number | null>(null);
  const [preview, setPreview] = useState<WireEvent[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dev, setDev] = useState(false);
  const taps = useRef<{ n: number; at: number }>({ n: 0, at: 0 });
  const v = currentVersion();

  const refresh = useCallback(() => { queueSize().then(setSize).catch(() => setSize(null)); }, []);
  useEffect(() => { refresh(); load<boolean>(DEV_KEY, false).then((d) => setDev(!!d)).catch(() => {}); }, [refresh]);

  const sendNow = async () => {
    if (consent !== 'sim') { setMsg('Os relatórios estão desligados. Escolha Enviar acima para os ligar.'); return; }
    setBusy(true);
    setMsg(null);
    try {
      const r = await flush();
      setMsg(r.error ?? (r.sent ? `Enviados ${r.sent} ${r.sent === 1 ? 'relatório' : 'relatórios'}.` : 'Não havia relatórios por enviar.'));
    } catch {
      setMsg('Não foi possível enviar agora. Tente de novo dentro de momentos.');
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const tapVersion = () => {
    const now = Date.now();
    const t = taps.current;
    t.n = now - t.at < 1500 ? t.n + 1 : 1;
    t.at = now;
    if (t.n >= 7) {
      t.n = 0;
      const next = !dev;
      setDev(next);
      save(DEV_KEY, next);
      if (!next) setOverlay(false);
      tap('success');
      setMsg(next ? 'Opções de programador ligadas.' : 'Opções de programador desligadas.');
    } else if (t.n >= 4) {
      setMsg(`Faltam ${7 - t.n} toques para ${dev ? 'desligar' : 'ligar'} as opções de programador.`);
    }
  };

  return (
    <>
      <SectionTitle>Relatórios para o programador</SectionTitle>
      <T size={14} muted>{WHAT_IS_SENT}</T>
      <T size={14} muted>{WHAT_IS_NOT}</T>
      <Chips>
        <Chip label="Enviar" active={consent === 'sim'} onPress={() => { setConsent('sim').catch(() => {}); setMsg(null); }} />
        <Chip label="Não enviar" active={consent === 'nao'} onPress={() => { setConsent('nao').catch(() => {}); setMsg(null); }} />
      </Chips>
      <T size={13} muted>{size == null ? '' : size === 0 ? 'Sem relatórios à espera de envio.' : `${size} ${size === 1 ? 'relatório guardado' : 'relatórios guardados'} neste telefone${consent === 'sim' ? ', à espera de envio' : ''}.`}</T>
      <Row title="Ver o que seria enviado" subtitle="Os últimos 20 relatórios, tal como saem do telefone" onPress={() => { peekQueue(20).then(setPreview).catch(() => setPreview([])); }} />
      <Row title={busy ? 'A enviar...' : 'Enviar agora'} subtitle={consent === 'sim' ? 'Envia já os relatórios guardados' : 'Disponível com os relatórios ligados'} onPress={busy ? undefined : sendNow} />
      {msg && <T size={13} muted>{msg}</T>}
      <Pressable onPress={tapVersion} accessibilityRole="button" accessibilityLabel="Versão do NOTHING" style={{ minHeight: 44, justifyContent: 'center' }}>
        <T size={13} muted>{v ? `Versão ${v.name} (compilação ${v.code})` : 'Versão sem leitura'}</T>
      </Pressable>
      {dev && (
        <>
          <SectionTitle>Programador</SectionTitle>
          <T size={14} muted>Camada por cima de todas as apps com os fotogramas por segundo, os bloqueios do JavaScript e o tempo de abertura do último ecrã.</T>
          <Chips>
            <Chip label="Camada ligada" active={overlay} onPress={() => setOverlay(true)} />
            <Chip label="Camada desligada" active={!overlay} onPress={() => setOverlay(false)} />
          </Chips>
        </>
      )}
      <Sheet visible={preview !== null} onClose={() => setPreview(null)}>
        <View style={{ gap: 12 }}>
          <Dot size={22} accessibilityRole="header">O que seria enviado</Dot>
          {preview && !preview.length && <T size={14} muted>A fila está vazia.</T>}
          <ScrollView style={{ maxHeight: 460 }}>
            {(preview ?? []).map((e, i) => (
              <View key={`${i}:${String(e.data?.at ?? '')}`} style={{ paddingVertical: 12, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: theme.line, gap: 4 }}>
                <T size={14} weight="600">{`${KIND_LABEL[e.kind] ?? e.kind}${e.module ? `, ${e.module}` : ''}`}</T>
                <T size={12} muted selectable>{JSON.stringify(e, null, 1).slice(0, 1500)}</T>
              </View>
            ))}
          </ScrollView>
          <Button kind="ghost" label="Fechar" onPress={() => setPreview(null)} />
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', right: 8, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, opacity: 0.9, maxWidth: 180, zIndex: 9999, elevation: 30 },
});
