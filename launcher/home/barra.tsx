import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Opaco, useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { getModules } from '@nothing/core/registry';
import { openInstalled, useInstalledApps, usePrefs } from '@nothing/core/launcher';
import { refreshLlm } from '@nothing/core/llm';
import { listTools } from '@nothing/services/agente/tools';
import { loadToolWeights } from '@nothing/services/agente/feedback';
import { getSafeMode } from '@nothing/services/dados/saude-app';
import { cachedInbox } from '@nothing/app-chat/backend';
import { Button, Dot, T, tap } from '@nothing/ui/componentes';
import { SPRING, isReduced } from '@nothing/ui/motion';
import { AgentRunView } from '../apps/assistant/agentChat';
import { MIC_TEXT, ensureMic, errorCode, hear, recognitionAvailable, voiceErrorText } from '../apps/assistant/voice';
import { safeModeActive } from '../safeMode';
import { SETTINGS_SECTIONS } from '../settingsSections';
import { barSuggestions, type BarContact, type BarItem } from '../agentico/barra';
import { closeAgentPanel, openAgentPanel, useAgentPrefs, usePanelRequest } from '../agentico/store';
import type { HomeSignals } from '../agentico/contexto';
import { useAgentRunner } from '../agentico/runner';
import { GlyphRing } from './glifo';
import '../agentico/registar';
import { AgentCardStack, NextActionsRow, useGlyph, useHomeSignals, useNextActions, useRunAction } from './accoes';
import { tLauncher } from '../i18n';

/*
 * Barra FDAIE. No ecrã inicial é uma linha fina com o anel de pontos e o microfone; ao tocar abre o painel do
 * agente por cima de tudo: escrever ou falar um objectivo, sugestões ao vivo (o que corre já, objectivos em
 * vários passos, ferramentas, apps, contactos das Conversas, Definições), os passos do agente à vista, o cartão
 * de confirmação no que é externo e Desfazer no que muda dados. O mesmo painel serve as sugestões do início,
 * a pesquisa, os menus das apps e os cartões dos agentes.
 */

const EXAMPLES = ['volume 30 e depois bateria', 'bebi um copo de água', 'prepara o meu dia', 'tarefas de hoje'];

// O reconhecimento de fala é uma pergunta síncrona ao Android: lida no máximo uma vez por minuto.
let micAt = 0;
let micOk = false;
function micAvailable(): boolean {
  if (Date.now() - micAt > 60000) { micAt = Date.now(); micOk = recognitionAvailable(); }
  return micOk;
}

/**
 * O FDAIE no ecrã inicial, igual em todos os estilos: a barra, a fila de acções seguintes e os cartões dos
 * agentes automáticos. Cada parte desliga-se em Definições, Ecrã inicial. Sem a barra, fica a caixa de pesquisa.
 */
export function AgentBlock({ fallback, compact }: { fallback?: React.ReactNode; compact?: boolean }) {
  const p = useAgentPrefs();
  const signals = useHomeSignals();
  const actions = useNextActions(signals, compact ? 3 : 5);
  if (!p.bar && !p.actions && !p.cards) return <>{fallback ?? null}</>;
  return (
    <View style={{ gap: 12 }}>
      {p.bar ? <CommandBar signals={signals} /> : fallback ?? null}
      {p.actions && <NextActionsRow actions={actions} compact={compact} />}
      {p.cards && <AgentCardStack />}
    </View>
  );
}

/** A barra compacta do ecrã inicial. */
export function CommandBar({ signals }: { signals: HomeSignals }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const glyph = useGlyph(signals);
  const open = (voice = false) => { tap('light'); openAgentPanel({ kind: 'escrever', voice }); };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, borderRadius: 26, paddingLeft: 12, paddingRight: 4, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <Pressable onPress={() => open(false)} onLongPress={() => { tap('select'); go('agentes'); }} delayLongPress={450} accessibilityRole="button" accessibilityLabel={tLauncher('barra.abrir_barra_fdaie', { glyphLabel: glyph.label })} accessibilityHint={tLauncher('barra.toque_sem_largar_abrir')} hitSlop={6} style={{ minHeight: 44, justifyContent: 'center' }}>
        <GlyphRing state={glyph} size={24} />
      </Pressable>
      <Pressable onPress={() => open(false)} accessibilityRole="search" accessibilityLabel={tLauncher('barra.barra_fdaie_escreva_pedido')} style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}>
        <T muted size={15} numberOfLines={1}>{glyph.kind === 'agente' ? tLauncher('barra.agente_esta_trabalhar') : tLauncher('barra.pedir_ao_fdaie')}</T>
      </Pressable>
      {micAvailable() && (
        <Pressable onPress={() => open(true)} accessibilityRole="button" accessibilityLabel={tLauncher('barra.falar_fdaie')} hitSlop={4}
          style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? theme.line : 'transparent' })}>
          <MicGlyph />
        </Pressable>
      )}
    </View>
  );
}

function MicGlyph({ active }: { active?: boolean }) {
  const { theme } = useTheme();
  const c = active ? theme.accent : theme.ink;
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: 9, height: 14, borderRadius: 5, borderWidth: 1.6, borderColor: c }} />
      <View style={{ width: 1.6, height: 4, backgroundColor: c }} />
      <View style={{ width: 9, height: 1.6, backgroundColor: c }} />
    </View>
  );
}

/** Fontes das sugestões ao vivo, lidas quando o painel abre. */
function useBarSources(open: boolean) {
  const { apps } = useInstalledApps();
  const prefs = usePrefs();
  const [contacts, setContacts] = useState<BarContact[]>([]);
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [modelReady, setModelReady] = useState(false);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    cachedInbox().then((l) => { if (alive) setContacts((Array.isArray(l) ? l : []).filter((c) => !c.blocked).map((c) => ({ id: c.conversation_id, name: c.is_group ? c.title || tLauncher('barra.grupo') : c.other_name || tLauncher('barra.conversa'), unread: Number(c.unread) || 0 }))); }).catch(() => {});
    loadToolWeights().then((w) => { if (alive) setWeights(w); }).catch(() => {});
    if (!safeModeActive() && !getSafeMode('assistant')) refreshLlm().then((s) => { if (alive) setModelReady(s.status === 'ready'); }).catch(() => {});
    return () => { alive = false; };
  }, [open]);
  const appList = useMemo(() => {
    const hidden = new Set(prefs.hidden);
    return [
      ...getModules().filter((m) => !hidden.has(`m:${m.id}`)).map((m) => ({ key: `m:${m.id}`, label: m.title })),
      ...apps.filter((a) => !hidden.has(a.package)).map((a) => ({ key: `a:${a.package}:${a.activity}`, label: a.label })),
    ];
  }, [apps, prefs.hidden]);
  const settings = useMemo(() => SETTINGS_SECTIONS.map((s) => ({ id: s.id, title: s.title, keywords: `${s.desc} ${s.keywords ?? ''}` })), []);
  return { appList, contacts, settings, weights, modelReady, apps };
}

/**
 * O painel do agente, por cima de todas as camadas do launcher. Montado uma vez em App.tsx. O motor vive aqui,
 * sempre montado, para um passo em curso acabar mesmo com o painel fechado (o anel de pontos continua a rodar);
 * o corpo do painel, com os sinais e as fontes das sugestões, só existe com o painel aberto.
 */
export function AgentHost() {
  const req = usePanelRequest();
  const runner = useAgentRunner();
  const [q, setQ] = useState('');
  const [focusSeq, setFocusSeq] = useState(0);
  const [voiceSeq, setVoiceSeq] = useState(0);
  const handled = useRef(0);

  // Cada pedido novo: correr o passo, o objectivo, ou preparar a escrita.
  useEffect(() => {
    if (!req || req.seq === handled.current) return;
    handled.current = req.seq;
    const r = req.req;
    if (r.kind === 'passo') { setQ(''); runner.runStep(r.tool, r.args, r.label, { feedbackId: r.feedbackId, imported: r.importado }).catch(() => {}); return; }
    if (r.kind === 'objectivo') { setQ(r.goal); runner.runGoal(r.goal).catch(() => {}); return; }
    if (!runner.running) runner.reset();
    setQ(r.text ?? '');
    if (r.voice && micAvailable()) setVoiceSeq((n) => n + 1);
    else setFocusSeq((n) => n + 1);
  }, [req]); // eslint-disable-line react-hooks/exhaustive-deps

  // Painel fechado com uma confirmação à espera: conta como não, e o agente pára nesse passo.
  useEffect(() => { if (!req && runner.ask) runner.answer(false); }, [req, runner.ask]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!req) return null;
  return <AgentPanel runner={runner} q={q} setQ={setQ} focusSeq={focusSeq} voiceSeq={voiceSeq} />;
}

type Runner = ReturnType<typeof useAgentRunner>;

function AgentPanel({ runner, q, setQ, focusSeq, voiceSeq }: { runner: Runner; q: string; setQ: (v: string) => void; focusSeq: number; voiceSeq: number }) {
  const { theme } = useTheme();
  const { go, route } = useNav();
  // Abrir um ecrã a partir do painel (botão Abrir de um passo, uma app, as Definições) fecha o painel.
  const routeId = `${route.moduleId ?? ''}|${route.screen}|${route.key ?? ''}`;
  const firstRoute = useRef(routeId);
  useEffect(() => { if (routeId !== firstRoute.current) { if (runner.ask) runner.answer(false); closeAgentPanel(); } }, [routeId]); // eslint-disable-line react-hooks/exhaustive-deps
  const insets = useSafeAreaInsets();
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const input = useRef<TextInputInstance | null>(null);
  const src = useBarSources(true);
  const signals = useHomeSignals();
  const glyph = useGlyph(signals);
  const next = useNextActions(signals, 5);
  const runAction = useRunAction();
  const enter = useRef(new Animated.Value(isReduced() ? 1 : 0)).current;

  const close = useCallback(() => {
    // Uma confirmação por responder conta como não. Passos de leitura e de escrita já em curso acabam sozinhos.
    if (runner.ask) runner.answer(false);
    Keyboard.dismiss();
    closeAgentPanel();
  }, [runner]);

  useEffect(() => {
    if (isReduced()) return;
    Animated.spring(enter, { toValue: 1, ...SPRING.sheet, useNativeDriver: true }).start();
  }, [enter]);

  useEffect(() => {
    if (!focusSeq) return;
    // Aquece o modelo local e lê de antemão o início fixo do prompt enquanto a pessoa escreve.
    try { runner.prepare(); } catch {}
    const t = setTimeout(() => input.current?.focus(), Platform.OS === 'android' ? 260 : 80);
    return () => clearTimeout(t);
  }, [focusSeq]);

  const sources = { tools: listTools(), apps: src.appList, contacts: src.contacts, settings: src.settings, weights: src.weights, modelReady: src.modelReady };
  const items = useMemo(() => barSuggestions(q, sources, 8), [q, src.appList, src.contacts, src.settings, src.weights, src.modelReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (it: BarItem) => {
    tap('light');
    switch (it.kind) {
      case 'fazer': Keyboard.dismiss(); runner.runStep(it.tool!, it.args ?? {}, it.title).catch(() => {}); return;
      case 'objectivo': Keyboard.dismiss(); runner.runGoal(it.query ?? q).catch(() => {}); return;
      case 'ferramenta':
        if (it.example) { setQ(it.example); input.current?.focus(); return; }
        Keyboard.dismiss(); runner.runStep(it.tool!, it.args ?? {}, it.title).catch(() => {}); return;
      case 'app': {
        close();
        const key = it.appKey ?? '';
        if (key.startsWith('m:')) go(key.slice(2));
        else { const a = src.apps.find((x) => `a:${x.package}:${x.activity}` === key); if (a) openInstalled(a); }
        return;
      }
      case 'contacto': close(); go('chat', 'conversation', { id: it.contactId }); return;
      case 'definicao': close(); if (it.settingId === 'agentes') go('agentes'); else go(null, 'settings', { section: it.settingId }); return;
      case 'perguntar': close(); go('assistant', 'index', { q: it.query ?? q }); return;
      case 'pesquisar': close(); go(null, 'search', { q: it.query ?? q }); return;
    }
  };
  const submit = (text: string) => {
    const list = barSuggestions(text, sources, 8);
    if (list[0] && text.trim()) act(list[0]);
  };

  const listen = async () => {
    if (listening) return;
    setNote(null);
    const mic = await ensureMic();
    if (mic !== 'ok') { setNote(MIC_TEXT[mic]); return; }
    setListening(true);
    try {
      const said = (await hear()).trim();
      if (said) { setQ(said); submit(said); }
    } catch (e) {
      setNote(voiceErrorText(errorCode(e)));
    } finally { setListening(false); }
  };
  useEffect(() => { if (voiceSeq) listen().catch(() => {}); }, [voiceSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  const showRun = !!runner.trace;
  const translateY = enter.interpolate({ inputRange: [0, 1], outputRange: [-28, 0] });

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.mode === 'dark' ? 'rgba(0,0,0,0.72)' : 'rgba(10,10,10,0.38)', opacity: enter }]}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel={tLauncher('barra.fechar_barra_fdaie')} />
      </Animated.View>
      <Animated.View accessibilityViewIsModal style={{ position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', opacity: enter, transform: [{ translateY }] }}>
        <View style={{ width: '100%', maxWidth: 640, paddingTop: insets.top + 10, paddingHorizontal: 12 }}>
          <Opaco><View style={{ backgroundColor: theme.solid, borderRadius: 28, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, overflow: 'hidden', maxHeight: 640 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 8, minHeight: 60, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
              <GlyphRing state={listening ? { kind: 'musica', progress: null, get label() { return tLauncher('barra.ouvir'); } } : glyph} size={24} />
              <TextInput ref={input} value={q} onChangeText={(t) => { setQ(t); if (runner.trace && !runner.running) runner.reset(); }}
                placeholder={listening ? tLauncher('barra.ouvir') : tLauncher('barra.peca_ou_descreva_objectivo')} placeholderTextColor={theme.muted}
                returnKeyType="go" onSubmitEditing={() => submit(q)} blurOnSubmit={false} autoCorrect
                accessibilityLabel={tLauncher('barra.pedido_ao_fdaie')}
                style={{ flex: 1, minHeight: 48, fontSize: 17, color: theme.ink, paddingVertical: 12 }} />
              {micAvailable() && (
                <Pressable onPress={() => { listen().catch(() => {}); }} accessibilityRole="button" accessibilityLabel={listening ? tLauncher('barra.ouvir') : tLauncher('barra.falar')} accessibilityState={{ busy: listening }}
                  style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed || listening ? theme.line : 'transparent' })}>
                  <MicGlyph active={listening} />
                </Pressable>
              )}
              <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={tLauncher('barra.fechar')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 14, height: 14 }}>
                  <View style={{ position: 'absolute', top: 6, width: 14, height: 1.6, backgroundColor: theme.ink, transform: [{ rotate: '45deg' }] }} />
                  <View style={{ position: 'absolute', top: 6, width: 14, height: 1.6, backgroundColor: theme.ink, transform: [{ rotate: '-45deg' }] }} />
                </View>
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, gap: 12 }} style={{ flexGrow: 0 }}>
              {!!note && <T size={13} muted style={{ paddingHorizontal: 4 }}>{note}</T>}

              {showRun && runner.trace && (
                <>
                  <AgentRunView trace={runner.trace} running={runner.running} onStop={runner.stop}
                    onUndo={(id, n) => { runner.undo(id, n).catch(() => {}); }}
                    onSuggest={(s) => { runner.runStep(s.tool, s.args, s.label, { explicit: true }).catch(() => {}); }} />
                  {runner.ask && (
                    <View style={{ borderRadius: 24, padding: 16, gap: 12, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.accent }} accessibilityLiveRegion="polite">
                      <T size={12} muted>{tLauncher('barra.confirmacao')}</T>
                      <T weight="600">{runner.ask.text}</T>
                      {!!runner.ask.warn && <T size={13} style={{ color: theme.accent }}>{runner.ask.warn}</T>}
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <View style={{ flex: 1 }}><Button kind="accent" label={tLauncher('barra.confirmar')} onPress={() => runner.answer(true)} /></View>
                        <View style={{ flex: 1 }}><Button kind="ghost" label={tLauncher('barra.cancelar')} onPress={() => runner.answer(false)} /></View>
                      </View>
                    </View>
                  )}
                  {!runner.running && !!runner.trace.final && (
                    <View style={{ paddingHorizontal: 4, gap: 12 }}>
                      <T style={{ lineHeight: 22 }} selectable>{runner.trace.final}</T>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <View style={{ flex: 1 }}><Button kind="ghost" label={tLauncher('barra.novo_pedido')} onPress={() => { runner.reset(); setQ(''); input.current?.focus(); }} /></View>
                        <View style={{ flex: 1 }}><Button kind="ghost" label={tLauncher('barra.continuar_fdaie')} onPress={() => { const g = runner.trace?.goal ?? q; close(); go('assistant', 'index', { q: g }); }} /></View>
                      </View>
                    </View>
                  )}
                </>
              )}

              {!showRun && q.trim().length > 0 && items.map((it) => <BarRow key={it.id} item={it} onPress={() => act(it)} />)}

              {!showRun && !q.trim() && (
                <>
                  {next.length > 0 && <Dot size={14} color={theme.muted} style={{ paddingHorizontal: 4, letterSpacing: 2 }}>{tLauncher('barra.agora')}</Dot>}
                  {next.map((a) => (
                    <BarRow key={a.id} item={{ id: a.id, kind: a.tool ? 'fazer' : 'app', title: a.label, subtitle: a.reason, score: a.score, risk: a.risk }} onPress={() => runAction(a)} />
                  ))}
                  <Dot size={14} color={theme.muted} style={{ paddingHorizontal: 4, paddingTop: 8, letterSpacing: 2 }}>{tLauncher('barra.experimente')}</Dot>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {EXAMPLES.map((e) => (
                      <Pressable key={e} onPress={() => { tap('light'); setQ(e); input.current?.focus(); }} accessibilityRole="button" accessibilityLabel={tLauncher('barra.escrever', { e })}
                        style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
                        <T size={13}>{e}</T>
                      </Pressable>
                    ))}
                  </View>
                  <T size={12} muted style={{ paddingHorizontal: 4, paddingTop: 4 }}>{tLauncher('barra.so_le_corre_logo')}</T>
                </>
              )}
            </ScrollView>
          </View></Opaco>
        </View>
      </Animated.View>
    </Modal>
  );
}

const KIND_WORD: Record<BarItem['kind'], string> = {
  fazer: 'Fazer', objectivo: 'Agente', ferramenta: 'Ferramenta', app: 'App', contacto: 'Contacto', definicao: 'Definições', perguntar: 'FDAIE', pesquisar: 'Pesquisa',
};

/** Uma linha de sugestão: marca do tipo à esquerda, título e o que acontece ao tocar. */
function BarRow({ item, onPress }: { item: BarItem; onPress: () => void }) {
  const { theme } = useTheme();
  const strong = item.kind === 'fazer' || item.kind === 'objectivo';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${KIND_WORD[item.kind]}: ${item.title}${item.subtitle ? `. ${item.subtitle}` : ''}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: pressed ? theme.line : strong ? theme.card : 'transparent' })}>
      <View style={{ width: 28, alignItems: 'center' }}>
        <View style={{ width: strong ? 10 : 6, height: strong ? 10 : 6, borderRadius: 5, backgroundColor: item.risk === 'external' ? 'transparent' : strong ? theme.accent : theme.muted, borderWidth: item.risk === 'external' ? 1.5 : 0, borderColor: theme.accent }} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={15} weight={strong ? '600' : undefined} numberOfLines={2}>{item.title}</T>
        {!!item.subtitle && <T size={12} muted numberOfLines={2}>{item.subtitle}</T>}
        {!!item.steps?.length && item.steps.map((s, i) => <T key={i} size={12} muted numberOfLines={1}>{`${i + 1}. ${s}`}</T>)}
      </View>
      <T size={11} muted>{KIND_WORD[item.kind]}</T>
    </Pressable>
  );
}
