import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { MODELS, cancelDownload, chat, llmErrorText, stopGenerating, structured, useLlm, useModelManager, type ChatMsg, type LlmState } from '@nothing/core/llm';
import { ModelsScreen } from './ModelsScreen';
import { load, save } from '@nothing/core/storage';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { getModules } from '@nothing/core/registry';
import { usePlayer } from '@nothing/core/player';
import { fold, openInstalled, prefsNow, setPrefs, useInstalledApps, type HomeStyle } from '@nothing/core/launcher';
import { addWidget, widgetLabels } from '../../home/widgets';
import type { InstalledApp } from '@nothing/native';
import { Ponto } from '@nothing/native';
import { openPdf } from '@nothing/services/pdf/native';
import { createAlarm, startTimerWithText } from '@nothing/services/relogio/clock';
import { usePdfViewerLink } from '@nothing/services/pdf/useViewer';
import { searchStations, toTrack } from '@nothing/app-radio';
import { acceptPattern, contextAnswer, contextFor, dueRoutines, memory, memoryCommand, proposalText, routineCommand, routines, splitCommands, suggestions } from './agent';
import { commandCategory, daysPhrase, logCommand, logFeedback, logMedia, minuteText, refreshPatterns, replyOk, setPatternStatus } from '@nothing/core/learn';
import { LearnedScreen, labelFor, openMapFor, useFdaieSuggestions } from '../../learnUi';
import { API_TYPES, setApiHandler } from '@nothing/core/api';
import { LOOKS_LIKE_ACTION, actionPrefix, contextLine, systemPrompt, voiceSystemPrompt } from './prompt';
import { VoiceMode, WakeListener, type VoiceApi, type VoiceIO } from './VoiceMode';
import { VoiceSettings } from './VoiceSettings';
import { getVoicePrefs, loadVoicePrefs, voiceSupported } from './voice';
import { controlOff, controlStatus, isRisky, resultText, runPhoneTask, screenSummary, toTargetApp, type Step } from './control';
import { ControlScreen } from './ControlScreen';
import { applySoundPreset } from '@nothing/app-som';
import { globalSearch } from '@nothing/core/search';
import { READY_THEMES, applyReadyTheme } from '../../themes';
import { LOCK_STYLES, getLockLook, setLockLook } from '../../system';
import { readEvents } from '@nothing/app-agenda';
import * as Calendar from 'expo-calendar/legacy';
import { Bubble, Button, Card, Chip, Chips, Dot, Field, IconButton, Screen, T } from '@nothing/ui/componentes';
import { type DeviceSpecs } from '@nothing/core/device';
import { safeModeActive } from '../../safeMode';
import { getSafeMode } from '@nothing/services/dados/saude-app';
import { getTool, listTools, type ToolContext } from '@nothing/services/agente/tools';
import { okText, registerApiTools, setApiExecutor, type ApiOutcome } from '@nothing/services/agente/apiTools';
import { runAgent, runSteps, traceSummary, type ConfirmRequest, type RunTrace, type Suggestion } from '@nothing/services/agente/runtime';
import { loadToolWeights, recordToolFeedback } from '@nothing/services/agente/feedback';
import { getCanAct } from '@nothing/services/agente/settings';
import { onProactiveChange, saveTrace, takeNewCards, type AgentCard, type CardSuggestion } from '@nothing/services/agente/proactivos';
import { useProactiveAgents } from '../../agentes/scheduler';
import { normalizar } from '@nothing/services/agente/intencao';
import { decidir, depoisDoTurno, estadoInicial, responderConhecimento, type Decisao, type EstadoConversa } from '@nothing/services/agente/turno';
import { carregarPerfil, guardarPerfil, perfilContexto } from '@nothing/services/agente/perfil';
import { canWarm as canWarmBase, prepararAgente } from '@nothing/services/agente/aquecer';
import { openSetup } from '@nothing/services/setup/store';
import { AgentCardView, AgentRunView, emptyTrace, undoKey, undos } from './agentChat';
import { tLauncher } from '../../i18n';
import { formatDate, formatTime } from '@nothing/core/i18n';

registerApiTools();

/** Espera depois de o ecrã aparecer antes de pré-carregar o modelo. */
export const WARM_DELAY_MS = 1500;
/**
 * Só pré-carrega o modelo com memória livre para ele e mais metade, sem aviso de pouca memória do Android.
 * Sem números do aparelho (versão antiga da app), não pré-carrega: o modelo carrega no primeiro pedido.
 */
export function canWarm(modelBytes: number, d: Pick<DeviceSpecs, 'availRam' | 'lowMemory' | 'lowRamDevice'> | null): boolean {
  return canWarmBase(modelBytes, d);
}

type Msg = {
  role: 'user' | 'assistant'; content: string;
  /** Passos de uma tarefa no telefone (só no ecrã, não fica no histórico do modelo). */
  steps?: Step[]; running?: boolean;
  /** Pergunta de confirmação com botões. */
  confirm?: { id: string; state: 'ask' | 'yes' | 'no' };
  /** Proposta de rotina aprendida, com Sim e Não. */
  proposal?: { id: string; state: 'ask' | 'yes' | 'no' };
  /** Avaliação da resposta (útil 1, não útil -1) e a chave que ela ajusta (categoria ou sugestão). */
  fb?: 1 | -1; key?: string;
  /** Aviso no cartão de confirmação do agente (passo surgido depois de ler conteúdo de fora). */
  warn?: string | null;
  /** Execução do agente (passos ao vivo, Desfazer, sugestões, registo). */
  agent?: { trace: RunTrace; running: boolean };
  /** Cartão de um agente automático. */
  card?: Pick<AgentCard, 'agent' | 'title' | 'text' | 'suggestions' | 'outside' | 'at'>;
};
type Action = { type: string; id?: string; query?: string; on?: boolean; value?: number };

type Device = {
  go: (id: string | null, screen?: string, params?: Record<string, unknown>) => void; play: (q: string) => Promise<boolean>; apps: InstalledApp[];
  /** Confirmação no chat (só existe no ecrã do FDAIE; sem ela, acções de risco são recusadas). */
  confirm?: (question: string) => Promise<boolean>;
  /** Tarefa em vários passos no telefone (só no ecrã do FDAIE). */
  task?: (goal: string) => Promise<string>;
};

const PANELS: Record<string, 'wifi' | 'internet' | 'bluetooth' | 'volume' | 'nfc' | 'location' | 'airplane' | 'battery' | 'display' | 'hotspot'> = {
  wifi: 'wifi', 'wi-fi': 'wifi', internet: 'internet', dados: 'internet', 'dados moveis': 'internet', bluetooth: 'bluetooth', volume: 'volume', som: 'volume',
  nfc: 'nfc', localizacao: 'location', location: 'location', gps: 'location', aviao: 'airplane', 'modo aviao': 'airplane', airplane: 'airplane',
  bateria: 'battery', battery: 'battery', ecra: 'display', display: 'display', hotspot: 'hotspot', 'ponto de acesso': 'hotspot', 'partilha de internet': 'hotspot',
};
const SYSTEM_ACTIONS = ['back', 'home', 'recents', 'notifications', 'quick_settings', 'power_dialog', 'lock_screen', 'screenshot', 'split_screen'] as const;
const SYSTEM_DONE: Record<string, string> = {
  back: 'Voltei atrás.', home: 'Fui ao ecrã inicial.', recents: 'Abri as apps recentes.', notifications: 'Abri as notificações.', quick_settings: 'Abri as definições rápidas.',
  power_dialog: 'Abri o menu de energia. Escolha a opção que quer.', lock_screen: 'Ecrã bloqueado.', screenshot: 'Captura de ecrã feita. Fica na galeria.', split_screen: 'Ecrã dividido.',
};

/** Acções que precisam do serviço de controlo: sem ele, o FDAIE explica como o ligar. */
function needControl(): string | null {
  const st = controlStatus();
  if (st === 'unsupported') return tLauncher('assistente.controlo_telefone_so_funciona');
  if (st === 'off') return controlOff();
  return null;
}

/** Acções no telefone, pedidas por comando local ou pelo modelo no servidor. */
async function runAction(a: Action, d: Device): Promise<string | null> {
  if (a.type === 'torch' && Ponto) { Ponto.setTorch(a.on !== false); return a.on === false ? tLauncher('assistente.lanterna_desligada') : tLauncher('assistente.lanterna_ligada'); }
  if (a.type === 'open_module' && a.id) {
    const m = getModules().find((x) => x.id === a.id || fold(x.title) === fold(a.id!));
    if (m) { d.go(m.id); return tLauncher('assistente.abrir', { mTitle: m.title }); }
    const app = d.apps.find((x) => fold(x.label) === fold(a.id!)) ?? d.apps.find((x) => fold(x.label).startsWith(fold(a.id!)));
    if (app) { openInstalled(app); return tLauncher('assistente.abrir_2', { appLabel: app.label }); }
    return null;
  }
  if (a.type === 'play' && a.query) return (await d.play(a.query)) ? tLauncher('assistente.tocar', { query: a.query }) : tLauncher('assistente.nao_encontrei', { query: a.query });
  if (a.type === 'battery' && Ponto) { const st = Ponto.controlState(); return tLauncher('assistente.bateria', { battery: st.battery, v: st.charging ? tLauncher('assistente.carregar') : '' }); }
  if (a.type === 'volume' && Ponto && typeof a.value === 'number') {
    const st = Ponto.controlState();
    Ponto.setVolume(Math.round((Math.max(0, Math.min(100, a.value)) / 100) * st.volumeMax));
    return tLauncher('assistente.volume', { Math: Math.round(a.value) });
  }
  if (a.type === 'brightness' && Ponto && typeof a.value === 'number') {
    const ok = Ponto.setBrightness(Math.round((Math.max(1, Math.min(100, a.value)) / 100) * 255));
    if (!ok) { Ponto.openWriteSettings(); return tLauncher('assistente.mudar_brilho_autorize_nothing'); }
    return tLauncher('assistente.brilho', { Math: Math.round(a.value) });
  }
  if (a.type === 'dnd' && Ponto) {
    const ok = Ponto.setDnd(a.on !== false);
    if (!ok) { Ponto.openDndAccess(); return tLauncher('assistente.ligar_nao_incomodar_autorize'); }
    return a.on === false ? tLauncher('assistente.nao_incomodar_desligado') : tLauncher('assistente.nao_incomodar_ligado');
  }
  if (a.type === 'set_style' && a.id) {
    const map: Record<string, HomeStyle> = { widgets: 'widgets', grelha: 'grelha', inteligente: 'inteligente', minimal: 'minimal', paginas: 'paginas', painel: 'painel', editorial: 'editorial', revista: 'editorial', colunas: 'colunas', foco: 'foco', matriz: 'matriz', polegar: 'periferico', periferico: 'periferico', laterais: 'laterais', paineis: 'laterais', linha: 'linha', 'linha do tempo': 'linha', mosaico: 'mosaico', blocos: 'mosaico' };
    const st = map[fold(a.id)];
    if (!st) return null;
    setPrefs({ style: st });
    return tLauncher('assistente.ecra_inicial_estilo', { id: a.id });
  }
  if (a.type === 'add_widget' && a.id) {
    const labels = widgetLabels();
    const t = Object.keys(labels).find((k) => k === a.id || fold(labels[k]).includes(fold(a.id!)));
    if (!t) return tLauncher('assistente.nao_conheco_widget', { id: a.id });
    addWidget(t);
    return tLauncher('assistente.juntei_widget_ao_ecra', { v: labels[t] });
  }
  if (a.type === 'open_settings') { d.go(null, 'settings', a.id ? { section: a.id } : undefined); return tLauncher('assistente.abrir_definicoes'); }
  if (a.type === 'set_alarm' && typeof a.value === 'number') return (await createAlarm({ hour: Math.floor(a.value / 60) % 24, minute: Math.round(a.value % 60), label: a.query || '' })).text;
  if (a.type === 'set_timer' && typeof a.value === 'number' && a.value > 0) return (await startTimerWithText(Math.round(a.value), a.query || '')).text;
  if (a.type === 'show_alarms') { d.go('clock'); return tLauncher('assistente.abrir_alarmes_relogio'); }
  if (a.type === 'call' && a.query) {
    const num = a.query.replace(/[^\d+]/g, '');
    if (num.length < 6) return tLauncher('assistente.nao_percebi_numero');
    return Ponto?.dial(num) ? tLauncher('assistente.marcador_aberto_toque_ligar', { num }) : tLauncher('assistente.nao_consegui_abrir_marcador');
  }
  if (a.type === 'reminder' && a.query) {
    const mins = typeof a.value === 'number' && a.value > 0 ? a.value : 60;
    try {
      const st = await readEvents(1);
      if (!st.writable) return tLauncher('assistente.criar_lembretes_autorize_calendario');
      const start = new Date(Date.now() + mins * 60000);
      await Calendar.createEventAsync(st.writable, { title: a.query, startDate: start, endDate: new Date(start.getTime() + 15 * 60000), alarms: [{ relativeOffset: 0 }], notes: tLauncher('assistente.criado_pelo_fdaie') });
      return tLauncher('assistente.lembrete_aviso', { query: a.query, v: formatTime(start), v2: start.toDateString() !== new Date().toDateString() ? tLauncher('assistente.amanha') : '' });
    } catch { return tLauncher('assistente.calendario_nao_aceitou_lembrete'); }
  }
  if (a.type === 'search' && a.query) {
    const g = await globalSearch(a.query).catch(() => []);
    const hits = g.flatMap((x) => x.results.slice(0, 2).map((r) => `${r.title} (${x.title})`)).slice(0, 5);
    d.go(null, 'search', { q: a.query });
    return hits.length ? tLauncher('assistente.encontrei_abri_pesquisa_tudo', { hits: hits.join('; ') }) : tLauncher('assistente.nao_encontrei_nada_sobre', { query: a.query });
  }
  if (a.type === 'set_theme' && a.id) {
    const t = READY_THEMES.find((x) => fold(x.name).includes(fold(a.id!)) || x.id === a.id);
    if (!t) return tLauncher('assistente.nao_conheco_tema_ha', { id: a.id, v: READY_THEMES.map((x) => x.name).join(', ') });
    const r = await applyReadyTheme(t, { lock: false });
    return r.ok ? tLauncher('assistente.tema_aplicado', { tName: t.name }) : tLauncher('assistente.tema_aplicado_sem_fundo', { tName: t.name });
  }
  if (a.type === 'set_lock_theme' && a.id) {
    const st = LOCK_STYLES.find((x) => x.id === fold(a.id!) || fold(x.name) === fold(a.id!));
    if (!st) return tLauncher('assistente.temas_bloqueio_sao', { v: LOCK_STYLES.map((x) => x.name).join(', ') });
    if (!Ponto) return tLauncher('assistente.bloqueio_so_muda_app');
    const cur = await getLockLook();
    await setLockLook({ ...cur, style: st.id });
    return tLauncher('assistente.ecra_bloqueio_tema', { stName: st.name });
  }
  if (a.type === 'add_task' && a.query) {
    const t = await loadTasks();
    await saveTasks([...t, { id: String(Date.now()), text: a.query.slice(0, 200), done: false }]);
    return tLauncher('assistente.adicionei_suas_tarefas', { query: a.query });
  }
  if (a.type === 'open_panel' && a.id) {
    if (!Ponto) return tLauncher('assistente.paineis_android_so_abrem');
    const k = PANELS[fold(a.id).replace(/^(o |a |as |os )/, '')];
    if (!k) return tLauncher('assistente.paineis_abro_sao_wi');
    return Ponto.openPanel(k) ? tLauncher('assistente.abri_painel_android_android') : tLauncher('assistente.nao_consegui_abrir_esse');
  }
  if (a.type === 'media' && Ponto) {
    const act = a.id === 'next' || a.id === 'previous' ? a.id : 'toggle';
    if (!Ponto.hasMediaAccess()) {
      if (!openSetup('acesso_notificacoes')) Ponto.openMediaAccess();
      return tLauncher('assistente.controlar_musica_outras_apps');
    }
    Ponto.mediaAction(act);
    return act === 'next' ? tLauncher('assistente.seguinte') : act === 'previous' ? tLauncher('assistente.anterior') : tLauncher('assistente.feito');
  }
  if (a.type === 'ringer' && Ponto && a.id) {
    const mode = a.id === 'silent' || a.id === 'vibrate' ? a.id : 'normal';
    if (!Ponto.setRinger(mode)) { Ponto.openDndAccess(); return tLauncher('assistente.mudar_modo_toque_autorize'); }
    return mode === 'silent' ? tLauncher('assistente.telefone_silencio') : mode === 'vibrate' ? tLauncher('assistente.telefone_vibrar') : tLauncher('assistente.toque_normal');
  }
  if (a.type === 'sound') {
    if (a.id) {
      const n = applySoundPreset(a.id);
      if (n) return tLauncher('assistente.centro_som_ligado_predefinicao', { n });
    }
    d.go('sound');
    return tLauncher('assistente.abrir_centro_som');
  }
  if (a.type === 'phone_task' && a.query) {
    if (!d.task) return tLauncher('assistente.tarefas_telefone_so_correm');
    return d.task(a.query);
  }
  if (a.type === 'system' && a.id) {
    const id = (SYSTEM_ACTIONS as readonly string[]).includes(a.id) ? a.id : null;
    if (!id) return null;
    const off = needControl(); if (off) return off;
    const r = Ponto!.globalAction(id as (typeof SYSTEM_ACTIONS)[number]);
    return r === 'ok' ? SYSTEM_DONE[id] : resultText(r);
  }
  if (a.type === 'read_screen') {
    const off = needControl() ?? (await toTargetApp()); if (off) return off;
    try {
      const r = await Ponto!.readScreen();
      if (!r.ok) return resultText(r.reason ?? 'failed');
      const { nodes } = screenSummary(r, 24);
      const text = nodes.filter((n) => n.text).map((n) => n.text).join('. ');
      return text ? tLauncher('assistente.ecra', { text: text.slice(0, 900) }) : tLauncher('assistente.nao_encontrei_texto_ecra');
    } catch { return tLauncher('assistente.nao_consegui_ler_ecra'); }
  }
  if ((a.type === 'tap' || a.type === 'long_press') && a.query) {
    const off = needControl(); if (off) return off;
    if (isRisky(a.query)) {
      if (!d.confirm) return tLauncher('assistente.esse_toque_pode_enviar');
      if (!(await d.confirm(tLauncher('assistente.posso_tocar_pode_enviar', { query: a.query })))) return tLauncher('assistente.nao_toquei');
    }
    const away = await toTargetApp(); if (away) return away;
    const r = a.type === 'tap' ? await Ponto!.tapText(a.query) : await Ponto!.longPressText(a.query);
    const out = r === 'ok' ? tLauncher('assistente.toquei', { query: a.query }) : resultText(r);
    try { Ponto!.toast(tLauncher('assistente.fdaie', { out })); } catch {}
    return out;
  }
  if (a.type === 'scroll') {
    const off = needControl() ?? (await toTargetApp()); if (off) return off;
    const dir = a.id === 'up' || a.id === 'left' || a.id === 'right' ? a.id : 'down';
    const r = await Ponto!.scroll(dir);
    const out = r === 'ok' ? tLauncher('assistente.deslizei') : resultText(r);
    try { Ponto!.toast(tLauncher('assistente.fdaie', { out })); } catch {}
    return out;
  }
  if (a.type === 'type_text' && a.query) {
    const off = needControl() ?? (await toTargetApp()); if (off) return off;
    const r = await Ponto!.typeText(a.query);
    const out = r === 'ok' ? tLauncher('assistente.escrevi_campo_nao_enviei') : resultText(r);
    try { Ponto!.toast(tLauncher('assistente.fdaie', { out })); } catch {}
    return out;
  }
  if (a.type === 'write_pdf' && a.query) {
    if (!Ponto) return tLauncher('assistente.pdf_so_criam_app');
    try {
      const title = (a.id || a.query.split(/[.\n]/)[0] || tLauncher('assistente.documento')).slice(0, 60);
      const f = await Ponto.writePdf(title, a.query, title);
      const opened = await openPdf(f.uri);
      return tLauncher('assistente.criei_pdf', { fName: f.name, pages: f.pages, v: f.pages === 1 ? tLauncher('assistente.pagina') : tLauncher('assistente.paginas'), v2: opened ? tLauncher('assistente.abri_ver') : tLauncher('assistente.fica_documentos_nothing') });
    } catch { return tLauncher('assistente.nao_consegui_criar_pdf'); }
  }
  return null;
}

/** Dispositivo do chat do FDAIE (com confirmação e tarefas no telefone), enquanto o ecrã está aberto. */
const chatDevice: { current: Device | null } = { current: null };
/** Avisa o chat quando a lista de tarefas muda fora dele (agente, Desfazer). */
const taskSubs = new Set<() => void>();

/**
 * Executor das ferramentas telefone.* do agente: corre a acção como o FDAIE e, quando o Android deixa ler o
 * estado anterior, devolve como a desfazer. Um passo já confirmado no cartão do agente não volta a perguntar.
 */
async function execApi(a: Action, ctx: ToolContext, fallback: Device): Promise<ApiOutcome> {
  const base = (ctx.origin === 'agent' || ctx.origin === 'chat') && chatDevice.current ? chatDevice.current : fallback;
  const d: Device = ctx.confirmed ? { ...base, confirm: async () => true } : ctx.origin === 'proactive' ? { ...base, confirm: undefined, task: undefined } : base;
  if (a.type === 'set_alarm' && typeof a.value === 'number') { const r = await createAlarm({ hour: Math.floor(a.value / 60) % 24, minute: Math.round(a.value % 60), label: a.query || '' }); return { text: r.text, undo: r.undo }; }
  if (a.type === 'set_timer' && typeof a.value === 'number' && a.value > 0) { const r = await startTimerWithText(Math.round(a.value), a.query || ''); return { text: r.text, undo: r.undo }; }
  let st: ReturnType<NonNullable<typeof Ponto>['controlState']> | null = null;
  try { st = Ponto?.controlState() ?? null; } catch { st = null; }
  const styleBefore = a.type === 'set_style' ? prefsNow().style : null;
  const tasksBefore = a.type === 'add_task' ? (await loadTasks()).map((t) => t.id) : null;
  const text = await runAction(a, d);
  let undo: (() => Promise<void>) | undefined;
  if (text && okText(text)) {
    const P = Ponto;
    if (P && st) {
      const was = st;
      if (a.type === 'torch') undo = async () => { P.setTorch(was.torch); };
      else if (a.type === 'volume') undo = async () => { P.setVolume(was.volume); };
      else if (a.type === 'dnd') undo = async () => { P.setDnd(was.dnd); };
      else if (a.type === 'ringer') undo = async () => { P.setRinger(was.ringer); };
      else if (a.type === 'brightness' && !was.autoBrightness) undo = async () => { P.setBrightness(was.brightness); };
    }
    if (a.type === 'set_style' && styleBefore) undo = async () => { await setPrefs({ style: styleBefore }); };
    if (a.type === 'add_task' && tasksBefore) {
      taskSubs.forEach((f) => f());
      undo = async () => { await saveTasks((await loadTasks()).filter((t) => tasksBefore.includes(t.id))); taskSubs.forEach((f) => f()); };
    }
  }
  return { text, undo };
}

/** Liga a API do NOTHING (ligações nothingapp://api/...) às acções do FDAIE, com a app aberta em qualquer ecrã. */
export function ApiBridge() {
  const { go } = useNav();
  usePdfViewerLink();
  const player = usePlayer();
  const { apps } = useInstalledApps();
  const ref = useRef<Device>({ go, apps, play: async () => false });
  ref.current = {
    go, apps,
    play: async (q) => { try { const l = await searchStations({ name: q }, 5); if (!l.length) return false; player.play(toTrack(l[0])); return true; } catch { return false; } },
  };
  // Agentes automáticos (desligados por omissão; ecrã Agentes).
  useProactiveAgents();
  useEffect(() => {
    setApiHandler((a) => runAction(a, ref.current));
    setApiExecutor((a, ctx) => execApi(a, ctx, ref.current));
    loadVoicePrefs().catch(() => {});
    // Atalho "Falar com o FDAIE" ao manter premido o ícone do NOTHING (Android 7.1 ou superior).
    if (voiceSupported()) { try { Ponto?.publishVoiceShortcut(); } catch {} }
  }, []);
  // Música tocada no NOTHING: entra na aprendizagem (título e artista, só no telefone).
  const trackId = player.track?.id;
  useEffect(() => {
    const t = player.track;
    if (t?.title) logMedia(t.title, t.subtitle || null).catch(() => {});
  }, [trackId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Rotinas aprendidas que a pessoa aceitou: correm sozinhas à hora, uma vez por dia, com o NOTHING no ecrã.
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (!alive || AppState.currentState !== 'active') return;
      const due = dueRoutines(await routines(), new Date(), await load<Record<string, string>>('learn:ran', {}));
      for (const r of due) {
        const ran = await load<Record<string, string>>('learn:ran', {});
        await save('learn:ran', { ...ran, [r.name]: new Date().toDateString() });
        for (const step of r.steps) await runLearnedStep(step, ref.current).catch(() => null);
      }
    };
    const i = setInterval(() => { tick().catch(() => {}); }, 60000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') tick().catch(() => {}); });
    tick().catch(() => {});
    return () => { alive = false; clearInterval(i); sub.remove(); };
  }, []);
  return <WakeListener />;
}

/** Um passo de rotina aprendida: abrir uma app ou módulo pelo nome, ou repetir um comando do telefone. */
async function runLearnedStep(step: string, d: Device): Promise<string | null> {
  const m = step.match(/^abrir (.+)$/i);
  if (m) return runAction({ type: 'open_module', id: m[1] }, d);
  return device(step, d);
}

/** Comandos que o FDAIE entende no próprio telefone, sem rede nem modelo. */
async function device(input: string, d: Device): Promise<string | null> {
  const t = fold(input.trim()).replace(/[.!?]+$/, '');
  if (/^(que horas sao|horas)$/.test(t)) return tLauncher('assistente.sao', { v: formatTime(new Date()) });
  // Controlo do telefone: tarefas em vários passos e acções directas.
  const raw = input.trim().replace(/[.!]+$/, '');
  const task = raw.match(/^(?:faz|faça|fazer|no telefone|controla|tarefa no telefone)\s*:\s*(.+)$/i);
  if (task) return runAction({ type: 'phone_task', query: task[1] }, d);
  if (/^(controlo do telefone|controlar o telefone|ligar o controlo|activar o controlo|ativar o controlo)$/.test(t)) { d.go('assistant', 'control'); return tLauncher('assistente.abrir_controlo_telefone'); }
  const typ = raw.match(/^(?:escreve|escrever|digita|digitar)(?:\s+aqui|\s+no campo)?\s*:\s*(.+)$/i) ?? raw.match(/^(?:escreve|escrever|digita|digitar)\s+(?:aqui|no campo)\s+(.+)$/i);
  if (typ) return runAction({ type: 'type_text', query: typ[1] }, d);
  const longM = t.match(/^(?:toque longo|pressiona sem largar|mantem premido) (?:no |na |em )?(.+)$/);
  if (longM) return runAction({ type: 'long_press', query: longM[1] }, d);
  // "toca em Aceitar" toca no ecrã; "toca rádio nacional" continua a ser música.
  const tapM = t.match(/^(?:toca|toque|tocar|carrega|carregar|clica|clicar|prime|primir) (?:no |na |em |sobre )(?:botao )?(.+)$/);
  if (tapM && !/^radio\b/.test(tapM[1])) return runAction({ type: 'tap', query: tapM[1] }, d);
  const scr = t.match(/^(?:desliza|deslizar|rola|rolar|scroll)(?: o ecra)?(?: para)? (?:a |o )?(baixo|cima|esquerda|direita)$/);
  if (scr) return runAction({ type: 'scroll', id: { baixo: 'down', cima: 'up', esquerda: 'left', direita: 'right' }[scr[1] as 'baixo'] }, d);
  if (/^(o que esta no ecra|le o ecra|ler o ecra|le-me o ecra|o que diz o ecra)$/.test(t)) return runAction({ type: 'read_screen' }, d);
  const sys: [RegExp, string][] = [
    [/^(volta|voltar|volta atras|voltar atras|retroceder)$/, 'back'],
    [/^(ecra inicial|inicio|ir para o inicio|vai para o inicio|pagina inicial)$/, 'home'],
    [/^((abrir |abre |mostrar )?(as )?(apps )?recentes|multitarefa)$/, 'recents'],
    [/^((abrir|abre|mostrar|mostra) (as )?notificacoes|notificacoes|puxar as notificacoes)$/, 'notifications'],
    [/^((abrir|abre) (as )?)?definicoes rapidas$/, 'quick_settings'],
    [/^((tira|tirar|faz|fazer) (uma )?)?(captura de ecra|print|screenshot)$/, 'screenshot'],
    [/^(bloquear|bloqueia|tranca|trancar) (o )?(telefone|ecra|telemovel)$/, 'lock_screen'],
    [/^(ecra dividido|dividir o ecra|dividir ecra)$/, 'split_screen'],
    [/^(menu de energia|desligar o telefone|reiniciar o telefone|reiniciar)$/, 'power_dialog'],
  ];
  for (const [re, id] of sys) if (re.test(t)) return runAction({ type: 'system', id }, d);
  const panel = t.match(/^(?:abrir|abre|abra|ligar|liga|desligar|desliga|ativar|activar|desativar|desactivar|mostrar|definicoes de|definicoes do|definicoes da) (?:o |a |os |as )?(wi-?fi|internet|dados|dados moveis|bluetooth|nfc|localizacao|gps|modo aviao|aviao|hotspot|ponto de acesso|partilha de internet)$/);
  if (panel) return runAction({ type: 'open_panel', id: panel[1].replace('wifi', 'wi-fi') }, d);
  const ring = t.match(/^(?:modo |por em |poe em |telefone em )?(silencio|silencioso|vibrar|vibracao|som normal|toque normal|modo normal)$/);
  if (ring) return runAction({ type: 'ringer', id: /^silenc/.test(ring[1]) ? 'silent' : /^vibra/.test(ring[1]) ? 'vibrate' : 'normal' }, d);
  if (/^(centro de som|equalizador|abrir o equalizador|abre o equalizador|abrir centro de som)$/.test(t)) return runAction({ type: 'sound' }, d);
  const snd = t.match(/^(?:som|equalizador|predefinicao) (normal|graves|voz|agudos|kizomba|rock|pop|classica|noite|filmes)$/);
  if (snd) return runAction({ type: 'sound', id: snd[1] }, d);
  const pdf = raw.match(/^(?:cria|criar|faz|fazer|gera|gerar) (?:um )?pdf(?: com| sobre| de)?\s*:?\s+(.+)$/i) ?? raw.match(/^pdf\s*:\s*(.+)$/i);
  if (pdf) return runAction({ type: 'write_pdf', query: pdf[1] }, d);
  if (/^(musica |radio )?(seguinte|proxima musica)$/.test(t) && Ponto?.media().active) return runAction({ type: 'media', id: 'next' }, d);
  if (/^(musica |radio )?(anterior|musica anterior)$/.test(t) && Ponto?.media().active) return runAction({ type: 'media', id: 'previous' }, d);
  const torch = t.match(/^(ligar|ligue|liga|acender|acende|desligar|desligue|desliga|apagar|apaga) (a )?lanterna$/);
  if (torch) return Ponto ? runAction({ type: 'torch', on: !/^(des|apag)/.test(torch[1]) }, d) : tLauncher('assistente.lanterna_so_funciona_app');
  // "põe/mete" só toca com "rádio" ou "música": "põe um alarme às 7" não é música.
  const play = t.match(/^(?:tocar|toca|toque|ouvir|(?:por|poe|mete) (?:a )?(?=radio|musica)) ?(?:a )?(?:radio |musica )?(.+)$/);
  if (play) return runAction({ type: 'play', query: play[1] }, d);
  if (/^(bateria|quanta bateria tenho|nivel da bateria)$/.test(t)) return runAction({ type: 'battery' }, d);
  const vol = t.match(/^(?:volume|por o volume|poe o volume)(?: a| em| no)? (\d{1,3})\s*%?$/);
  if (vol) return runAction({ type: 'volume', value: Number(vol[1]) }, d);
  const bri = t.match(/^(?:brilho|por o brilho|poe o brilho)(?: a| em| no)? (\d{1,3})\s*%?$/);
  if (bri) return runAction({ type: 'brightness', value: Number(bri[1]) }, d);
  const dnd = t.match(/^(ligar|ligue|liga|ativar|activar|desligar|desligue|desliga|desativar|desactivar) (?:o )?nao incomodar$/);
  if (dnd) return runAction({ type: 'dnd', on: !/^des/.test(dnd[1]) }, d);
  const sty = t.match(/^(?:estilo|ecra inicial|ecra) (widgets|grelha|inteligente|minimal|paginas|painel)$/);
  if (sty) return runAction({ type: 'set_style', id: sty[1] }, d);
  const wid = t.match(/^(?:adicionar|adiciona|juntar|junta|por|poe) (?:o )?widget (?:de |do |da )?(.+)$/);
  if (wid) return runAction({ type: 'add_widget', id: wid[1] }, d);
  const alarm = t.match(/^(?:alarme|despertador|acorda-me|acordar|desperta-me)(?: para| as| a)? (\d{1,2})(?:[:h.](\d{2}))?h?(?: da (manha|tarde|noite))?$/);
  if (alarm) {
    let h = Number(alarm[1]); const m = Number(alarm[2] ?? 0);
    if ((alarm[3] === 'tarde' || alarm[3] === 'noite') && h < 12) h += 12;
    if (h > 23 || m > 59) return tLauncher('assistente.nao_percebi_hora_alarme');
    return runAction({ type: 'set_alarm', value: h * 60 + m }, d);
  }
  const timer = t.match(/^(?:temporizador|timer|cronometro|contagem)(?: de)? (\d{1,3}) ?(segundos?|s|minutos?|min|m|horas?|h)$/);
  if (timer) {
    const n = Number(timer[1]); const u = timer[2][0];
    return runAction({ type: 'set_timer', value: u === 's' ? n : u === 'h' ? n * 3600 : n * 60 }, d);
  }
  if (/^(mostrar|ver|abrir) (?:os )?alarmes$/.test(t)) return runAction({ type: 'show_alarms' }, d);
  const call = t.match(/^(?:liga|ligar|telefona|telefonar)(?: para| ao| a)? ([+\d][\d\s]{5,})$/);
  if (call) return runAction({ type: 'call', query: call[1] }, d);
  const rem = t.match(/^lembra-me (?:de |para )?(.+?) (?:daqui a|em|dentro de) (\d{1,3}) ?(minutos?|min|horas?|h)$/);
  if (rem) return runAction({ type: 'reminder', query: rem[1], value: Number(rem[2]) * (rem[3][0] === 'h' ? 60 : 1) }, d);
  const remAt = t.match(/^lembra-me (?:de |para )?(.+?) as (\d{1,2})(?:[:h.](\d{2}))?h?$/);
  if (remAt) {
    const now = new Date(); const at = new Date(now); at.setHours(Number(remAt[2]), Number(remAt[3] ?? 0), 0, 0);
    if (at <= now) at.setDate(at.getDate() + 1);
    return runAction({ type: 'reminder', query: remAt[1], value: Math.round((at.getTime() - now.getTime()) / 60000) }, d);
  }
  const find = t.match(/^(?:procura|procurar|pesquisa|pesquisar|encontra|encontrar) (?:por )?(.+)$/);
  if (find) return runAction({ type: 'search', query: find[1] }, d);
  const theme = t.match(/^(?:tema|aplicar o tema|aplica o tema|muda para o tema) (.+)$/);
  if (theme) return runAction({ type: 'set_theme', id: theme[1] }, d);
  const lock = t.match(/^(?:bloqueio|ecra de bloqueio|tema do bloqueio) (.+)$/);
  if (lock) return runAction({ type: 'set_lock_theme', id: lock[1] }, d);
  if (/^(mudar|trocar|escolher) (?:o )?fundo$/.test(t)) { d.go(null, 'settings', { section: 'fundo' }); return tLauncher('assistente.abrir_fundo_widgets'); }
  if (/^(definicoes|abrir definicoes|abre as definicoes)$/.test(t)) return runAction({ type: 'open_settings' }, d);
  const open = t.match(/^(?:abrir|abre|abra|iniciar) (?:o |a )?(.+)$/);
  if (open) return (await runAction({ type: 'open_module', id: open[1] }, d)) ?? tLauncher('assistente.nao_encontrei_telefone', { v: open[1] });
  return null;
}
type Task = { id: string; text: string; done: boolean };
const WELCOME: Msg = { role: 'assistant', content: 'Olá, sou o FDAIE e corro no seu telefone, sem servidor. Abro apps, toco rádio, controlo volume, brilho, lanterna e Não incomodar, marco alarmes e lembretes, leio o tempo, a agenda e a bateria, crio PDF e ajusto o som. Com o controlo do telefone ligado, faço tarefas dentro das apps: diga, por exemplo, "faz: no WhatsApp escreve olá à Ana". Guardo o que me pedir ("lembra-te que...") e corro rotinas ("bom dia", "boa noite", "modo foco"). Toque no microfone para falar.' };


async function loadTasks() { return load<Task[]>('assistant:tasks', []); }
async function saveTasks(t: Task[]) { await save('assistant:tasks', t); }

/** Comandos que funcionam sempre, sem rede: gerir a lista de tarefas. */
async function local(input: string, tasks: Task[]): Promise<{ reply: string; tasks: Task[] } | null> {
  const t = input.trim();
  const add = t.match(/^(?:adicionar|adiciona|nova tarefa|lembrar(?: de)?|tarefa)[:\s]+(.+)$/i);
  if (add) {
    const next = [...tasks, { id: String(Date.now()), text: add[1], done: false }];
    return { reply: tLauncher('assistente.adicionei_suas_tarefas_2', { v: add[1] }), tasks: next };
  }
  if (/^(tarefas|lista|o que tenho)\??$/i.test(t)) {
    const open = tasks.filter((x) => !x.done);
    return { reply: open.length ? tLauncher('assistente.tem_tarefas', { openLength: open.length, v: open.map((x, i) => `${i + 1}. ${x.text}`).join('; ') }) : tLauncher('assistente.nao_tem_tarefas_pendentes'), tasks };
  }
  const done = t.match(/^(?:concluir|feito|feita)\s+(\d+)$/i);
  if (done) {
    const open = tasks.filter((x) => !x.done);
    const target = open[Number(done[1]) - 1];
    if (!target) return { reply: tLauncher('assistente.nao_encontrei_essa_tarefa'), tasks };
    return { reply: tLauncher('assistente.marquei_como_feita', { text: target.text }), tasks: tasks.map((x) => (x.id === target.id ? { ...x, done: true } : x)) };
  }
  return null;
}

/** Conversa livre e escolha de acções com o modelo no telefone. */
const ACTION_TYPES = ['none', ...API_TYPES];
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['reply', 'action'],
  properties: {
    reply: { type: 'string' },
    action: {
      type: 'object', additionalProperties: false, required: ['type'],
      properties: { type: { type: 'string', enum: ACTION_TYPES }, id: { type: 'string' }, query: { type: 'string' }, value: { type: 'integer' }, on: { type: 'boolean' } },
    },
  },
};

/**
 * Resposta do modelo no telefone. Pedidos com cara de acção passam pela escolha estruturada
 * (prefixo fixo com exemplos, em cache); se não houver acção, a conversa livre dá a resposta completa.
 */
async function onDevice(history: Msg[], tasks: Task[], nowPlaying: string | null, onText: (s: string) => void, voice = false): Promise<{ reply: string; action?: Action }> {
  // Conversa recente, com cada mensagem cortada, para caber no contexto do modelo.
  // Execuções do agente e cartões automáticos ficam fora: podem trazer texto de fora (notícias, páginas).
  const past = history.filter((m) => !m.steps && !m.confirm && !m.proposal && !m.agent && !m.card && m.content !== '...').slice(-6).map((m) => ({ role: m.role, content: m.content.slice(0, 700) }) as ChatMsg);
  const last = past[past.length - 1];
  if (!last) return { reply: tLauncher('assistente.diga_me_precisa') };
  const question = last.content;
  // Factos escolhidos pela pergunta e preferências aprendidas (confirmadas ou marcadas como inferidas).
  const c = await contextFor(question);
  const line = contextLine({ ...c, nowPlaying: nowPlaying ?? c.nowPlaying, tasks: tasks.filter((t) => !t.done).map((t) => t.text) });
  // O contexto que muda vai no fim, junto da pergunta, para o início do pedido ficar igual e em cache.
  last.content = `${line}\n${question}`;
  if (LOOKS_LIKE_ACTION.test(fold(question))) {
    // Para escolher a acção basta a pergunta e a troca anterior.
    const r = await structured<{ reply: string; action: Action }>([...actionPrefix(), ...past.slice(-3)], SCHEMA);
    if (r && r.action?.type && r.action.type !== 'none') return { reply: (r.reply ?? '').trim(), action: r.action };
  }
  // Por voz, respostas de uma ou duas frases: menos texto para gerar e para ouvir.
  if (voice) return { reply: await chat([{ role: 'system', content: voiceSystemPrompt() }, ...past], onText, { maxTokens: 120 }) };
  return { reply: await chat([{ role: 'system', content: systemPrompt() }, ...past], onText) };
}

/**
 * Estado da tarefa no telefone, fora do ecrã: se o NOTHING voltar ao início a meio (botão de início),
 * a tarefa continua e o Parar do FDAIE, aberto de novo, chega-lhe.
 */
const taskState = { running: false, stop: false, subs: new Set<(running: boolean) => void>() };
function setTaskRunning(v: boolean) { taskState.running = v; taskState.subs.forEach((f) => f(v)); }

function AssistantHome({ startVoice = false }: Partial<ScreenProps> & { startVoice?: boolean }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const player = usePlayer();
  const { apps } = useInstalledApps();
  const llm = useLlm();
  const { route } = useNav();
  const [msgs, setMsgsState] = useState<Msg[]>([WELCOME]);
  const msgsRef = useRef<Msg[]>([WELCOME]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [voiceOut, setVoiceOut] = useState(false);
  /** Modo de voz em ecrã inteiro (botão do microfone, entrada de assistente, Definições rápidas, "Olá NOTHING"). */
  const [voiceOpen, setVoiceOpenState] = useState(startVoice);
  const voiceOpenRef = useRef(startVoice);
  const setVoiceOpen = (v: boolean) => { voiceOpenRef.current = v; setVoiceOpenState(v); };
  const voiceApi = useRef<VoiceApi | null>(null);
  /** Pedido por voz em curso: o que diz antes de agir e o texto enquanto o modelo escreve. */
  const ioRef = useRef<VoiceIO | null>(null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const scroll = useRef<any>(null);
  const appsRef = useRef(apps);
  appsRef.current = apps;
  const stopRef = useRef(false);
  const [taskRunning, setTaskRunningState] = useState(taskState.running);
  const [control, setControl] = useState(controlStatus());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') setControl(controlStatus()); });
    return () => sub.remove();
  }, []);
  useEffect(() => { taskState.subs.add(setTaskRunningState); return () => { taskState.subs.delete(setTaskRunningState); }; }, []);
  const waiting = useRef(new Map<string, (yes: boolean) => void>());
  useEffect(() => {
    let alive = true;
    loadTasks().then((t) => { if (!alive) return; tasksRef.current = t; setTasks(t); });
    const reloadTasks = () => { loadTasks().then((t) => { if (alive) { tasksRef.current = t; setTasks(t); } }).catch(() => {}); };
    taskSubs.add(reloadTasks);
    // Cartões dos agentes automáticos: aparecem no chat quando chegam.
    const pullCards = () => {
      if (startVoice) return;
      takeNewCards().then((cards) => {
        if (!alive || !cards.length) return;
        setMsgs([...msgsRef.current, ...cards.map((c): Msg => ({ role: 'assistant', content: `${c.title}: ${c.text}`, card: { agent: c.agent, title: c.title, text: c.text, suggestions: c.suggestions, outside: c.outside, at: c.at } }))]);
      }).catch(() => {});
    };
    const offCards = onProactiveChange(pullCards);
    setTimeout(pullCards, 600);
    load<Msg[]>('fdaie:history', []).then((h) => {
      if (!alive) return;
      const clean = (Array.isArray(h) ? h : []).filter((m) => m && typeof m.content === 'string' && m.content !== WELCOME.content && !m.content.startsWith(tLauncher('assistente.ola_sou_fdaie')) && !m.confirm);
      if (clean.length && msgsRef.current.length <= 1) { msgsRef.current = [WELCOME, ...clean]; setMsgsState(msgsRef.current); }
    }).catch(() => {}).finally(() => { if (alive && !startVoice) proposeLearned().catch(() => {}); });
    load<boolean>('fdaie:voice', false).then((v) => { if (alive) setVoiceOut(v); });
    // Ao sair do ecrã, confirmações por responder contam como não; a tarefa em si continua até Parar.
    return () => { alive = false; taskSubs.delete(reloadTasks); offCards(); chatDevice.current = null; waiting.current.forEach((r) => r(false)); waiting.current.clear(); };
  }, []);
  // Pré-carregar o modelo (centenas de MB) ao abrir chegou a deixar o ecrã 23 s sem aparecer: agora só depois
  // de o ecrã aparecer, com a app à frente, memória livre suficiente e fora do modo seguro.
  // Além de carregar, lê já o início fixo do prompt do agente: o primeiro pedido não espera por essa leitura.
  useEffect(() => {
    if (llm.status !== 'ready') return;
    const t = setTimeout(() => { prepararAgente(llm, { safe: safeModeActive() }).catch(() => {}); }, WARM_DELAY_MS);
    return () => clearTimeout(t);
  }, [llm.status]); // eslint-disable-line react-hooks/exhaustive-deps
  // Histórico guardado no telefone (últimas 40 mensagens). Perguntas de confirmação não ficam guardadas.
  const setMsgs = (m: Msg[]) => {
    msgsRef.current = m;
    setMsgsState(m);
    save('fdaie:history', m.filter((x) => x.content !== WELCOME.content && x.content !== '...' && !x.confirm && !x.proposal).map((x) => (x.running ? { ...x, running: false } : x.agent?.running ? { ...x, agent: { ...x.agent, running: false } } : x)).slice(-40));
  };
  /** Chave da resposta em curso (categoria do pedido ou sugestão tocada), para os botões útil e não útil. */
  const keyRef = useRef('cat:conversa');
  const append = (m: Msg) => {
    const x = m.role === 'assistant' && !m.key && !m.steps && !m.confirm && !m.proposal ? { ...m, key: keyRef.current } : m;
    setMsgs([...msgsRef.current, x]);
    return msgsRef.current.length - 1;
  };
  /** Botões útil e não útil: ajustam as sugestões e o tom das respostas. */
  const rate = (idx: number, v: 1 | -1) => {
    const m = msgsRef.current[idx];
    if (!m || m.fb) return;
    patchAt(idx, { fb: v });
    logFeedback(m.key ?? 'cat:conversa', m.content.length, v).catch(() => {});
  };
  /** Uma proposta de rotina aprendida por dia, no máximo, ao abrir o FDAIE. */
  const proposeLearned = async () => {
    const today = new Date().toDateString();
    if ((await load<string>('learn:proposedOn', '')) === today) return;
    const p = (await refreshPatterns()).find((x) => x.status === 'novo');
    if (!p) return;
    const label = labelFor(p, appsRef.current);
    if (!label) return;
    await setPatternStatus(p.id, 'proposto');
    await save('learn:proposedOn', today);
    append({ role: 'assistant', content: proposalText(p, label), proposal: { id: p.id, state: 'ask' } });
  };
  const answerProposal = async (id: string, yes: boolean) => {
    setMsgs(msgsRef.current.map((m) => (m.proposal?.id === id ? { ...m, proposal: { id, state: yes ? 'yes' : 'no' } } : m)));
    const p = (await refreshPatterns()).find((x) => x.id === id);
    if (!p) return;
    if (yes) {
      const name = await acceptPattern(p, labelFor(p, appsRef.current) ?? p.target);
      append({ role: 'assistant', content: tLauncher('assistente.combinado_rotina_corre_sozinha', { name, v: daysPhrase(p.days), v2: minuteText(p.minute) }) });
    } else {
      await setPatternStatus(id, 'recusado');
      append({ role: 'assistant', content: tLauncher('assistente.esta_bem_nao_volto') });
    }
  };
  const patchAt = (idx: number, p: Partial<Msg>) => setMsgs(msgsRef.current.map((x, i) => (i === idx ? { ...x, ...p } : x)));
  /** Texto a aparecer enquanto o modelo escreve (sem guardar a cada letra). */
  const streamAt = (idx: number, content: string) => { msgsRef.current = msgsRef.current.map((x, i) => (i === idx ? { ...x, content } : x)); setMsgsState(msgsRef.current); };
  const clearHistory = () => { msgsRef.current = [WELCOME]; setMsgsState([WELCOME]); save('fdaie:history', []); };
  // No modo de voz quem fala é o próprio modo de voz; no chat, só com as respostas em voz ligadas.
  const say = (reply: string) => { if (voiceOut && !voiceOpenRef.current && Ponto) try { Ponto.speak(reply, getVoicePrefs().lang); } catch {} };

  /** Pergunta no chat com Confirmar e Cancelar; a tarefa espera pela resposta. */
  const confirm = (question: string, extra: { warn?: string | null } = {}) => new Promise<boolean>((resolve) => {
    if (stopRef.current) return resolve(false);
    const id = `c${Date.now()}`;
    waiting.current.set(id, resolve);
    append({ role: 'assistant', content: question, confirm: { id, state: 'ask' }, warn: extra.warn ?? null });
    // No modo de voz, a confirmação também se faz por voz; os botões do chat continuam a valer.
    const v = voiceApi.current;
    if (v) v.confirm(question).then((yes) => { if (yes !== null && waiting.current.has(id)) answer(id, yes); }).catch(() => {});
    else say(question);
  });
  const answer = (id: string, yes: boolean) => {
    const r = waiting.current.get(id);
    waiting.current.delete(id);
    setMsgs(msgsRef.current.map((m) => (m.confirm?.id === id ? { ...m, confirm: { id, state: yes ? 'yes' : 'no' } } : m)));
    r?.(yes);
  };
  /** Parar: tarefa em curso, confirmações à espera e o texto do modelo. */
  const stopAll = () => {
    stopRef.current = true;
    taskState.stop = true;
    waiting.current.forEach((r) => r(false));
    waiting.current.clear();
    setMsgs(msgsRef.current.map((m) => (m.confirm?.state === 'ask' ? { ...m, confirm: { ...m.confirm, state: 'no' } } : m)));
    stopGenerating();
  };

  /** Tarefa em vários passos no telefone, com cada passo à vista no chat. */
  const runTask = async (goal: string): Promise<string> => {
    if (taskState.running) return tLauncher('assistente.ja_ha_tarefa_correr');
    // Por voz, diz o que vai fazer antes de começar.
    if (ioRef.current) {
      try { await ioRef.current.announce(tLauncher('assistente.vou_fazer_isto_telefone', { goal })); } catch {}
      if (stopRef.current) return tLauncher('assistente.parei_como_pediu');
    }
    stopRef.current = false;
    taskState.stop = false;
    setTaskRunning(true);
    const idx = append({ role: 'assistant', content: tLauncher('assistente.tarefa', { goal }), steps: [], running: true });
    try {
      const reply = await runPhoneTask(goal, {
        onStep: (steps) => patchAt(idx, { steps }),
        confirm,
        shouldStop: () => stopRef.current || taskState.stop,
        openApp: (name) => {
          const f = fold(name.trim());
          if (!f) return null;
          const list = appsRef.current;
          const app = list.find((x) => fold(x.label) === f) ?? list.find((x) => fold(x.label).startsWith(f)) ?? list.find((x) => fold(x.label).includes(f));
          if (!app || !openInstalled(app)) return null;
          return { label: app.label, package: app.package };
        },
      });
      try { Ponto?.toast(tLauncher('assistente.fdaie_2', { reply })); } catch {}
      return reply;
    } catch (e) {
      return llmErrorText(e);
    } finally {
      patchAt(idx, { running: false });
      setTaskRunning(false);
    }
  };

  const dev: Device = {
    go, apps, confirm: (q: string) => confirm(q), task: runTask,
    play: async (q) => {
      try {
        const list = await searchStations({ name: q }, 5);
        if (!list.length) return false;
        player.play(toTrack(list[0]));
        return true;
      } catch { return false; }
    },
  };

  chatDevice.current = dev;

  const tasksRef = useRef<Task[]>([]);
  const updateTasks = (t: Task[]) => { tasksRef.current = t; setTasks(t); saveTasks(t); };

  /** Actualiza a execução do agente na mensagem idx (passos ao vivo). */
  const patchAgent = (idx: number, trace: RunTrace, running = true) => {
    msgsRef.current = msgsRef.current.map((x, i) => (i === idx ? { ...x, agent: { trace, running } } : x));
    setMsgsState(msgsRef.current);
  };
  const agentHooks = (idx: number) => ({
    onUpdate: (t: RunTrace) => patchAgent(idx, t),
    confirm: (c: ConfirmRequest) => confirm(tLauncher('assistente.confirma_este_passo', { text: c.text }), { warn: c.warn }),
    shouldStop: () => stopRef.current || taskState.stop,
    onUndo: (n: number, fn: () => Promise<void>, runId: string) => { undos.set(undoKey(runId, n), fn); },
  });

  /**
   * Objectivo em vários passos: corre o agente com os passos à vista no chat. Devolve a resposta final,
   * ou null quando nenhuma ferramenta serve o pedido (segue para a conversa normal).
   */
  const runGoal = async (goal: string): Promise<string | null> => {
    if (taskState.running) return tLauncher('assistente.ja_ha_tarefa_correr');
    stopRef.current = false;
    taskState.stop = false;
    setTaskRunning(true);
    const idx = append({ role: 'assistant', content: goal, agent: { trace: emptyTrace(goal), running: true } });
    try {
      const [weights, canAct, c] = await Promise.all([loadToolWeights().catch(() => ({})), getCanAct().catch(() => true), contextFor(goal).catch(() => null)]);
      const safeAll = safeModeActive() || getSafeMode('assistant');
      const modelReady = llm.status === 'ready' && !safeAll;
      const perfil = perfilContexto(convRef.current.perfil);
      const agora = formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
      const context = c ? tLauncher('assistente.agora_bateria', { agora, v: c.battery ?? '?', v2: c.nextEvent ? tLauncher('assistente.proximo_evento', { nextEvent: c.nextEvent }) : '', v3: perfil ? tLauncher('assistente.perfil', { perfil }) : '', v4: c.facts.length ? tLauncher('assistente.sobre_pessoa', { v: c.facts.slice(0, 5).join('; ') }) : '' }).trim() : undefined;
      const trace = await runAgent(goal, agentHooks(idx), {
        origin: 'agent',
        model: modelReady ? (msgs, schema, max, onText) => structured(msgs as ChatMsg[], schema, max, onText) : null,
        cancelModel: () => { stopGenerating(); },
        canAct,
        isSafe: (app) => getSafeMode(app),
        weights,
        context,
        feedback: (tool, kind) => { recordToolFeedback(tool, kind).catch(() => {}); },
      });
      if (trace.noTools && !trace.steps.length) {
        setMsgs(msgsRef.current.filter((_, i) => i !== idx));
        return modelReady ? null : trace.final ?? null;
      }
      patchAgent(idx, trace, false);
      setMsgs(msgsRef.current);
      saveTrace(traceSummary(trace)).catch(() => {});
      // O estado da conversa (seguimentos e pergunta pendente) é actualizado no fim do turno com este registo.
      lastTraceRef.current = trace;
      return trace.final ?? tLauncher('assistente.terminei');
    } catch (e) {
      return llmErrorText(e);
    } finally {
      const m = msgsRef.current[idx];
      if (m?.agent?.running) patchAgent(idx, m.agent.trace, false);
      setTaskRunning(false);
    }
  };

  /** Desfazer um passo do agente. */
  const undoStep = async (runId: string, n: number) => {
    const fn = undos.get(undoKey(runId, n));
    if (!fn) return;
    undos.delete(undoKey(runId, n));
    let tool: string | null = null;
    try {
      await fn();
      setMsgs(msgsRef.current.map((m) => (m.agent?.trace.id === runId
        ? { ...m, agent: { ...m.agent, trace: { ...m.agent.trace, steps: m.agent.trace.steps.map((s) => { if (s.n !== n) return s; tool = s.tool; return { ...s, status: 'undone' as const, undo: false }; }) } } }
        : m)));
      if (tool) recordToolFeedback(tool, 'desfeito').catch(() => {});
    } catch {
      append({ role: 'assistant', content: tLauncher('assistente.nao_consegui_desfazer_este') });
    }
  };

  /** Sugestão tocada pela pessoa (do agente ou de um agente automático): corre esse passo, com confirmação se for externo. */
  const runSuggestion = async (s: Suggestion | CardSuggestion) => {
    const tool = getTool(s.tool);
    if (!tool) { append({ role: 'assistant', content: tLauncher('assistente.esta_sugestao_ja_nao') }); return; }
    if (busyRef.current || taskState.running) return;
    busyRef.current = true;
    setBusy(true);
    stopRef.current = false;
    taskState.stop = false;
    setTaskRunning(true);
    const label = 'label' in s ? s.label : tool.description;
    const idx = append({ role: 'assistant', content: label, agent: { trace: emptyTrace(label), running: true } });
    try {
      const trace = await runSteps(label, [{ tool, args: s.args }], agentHooks(idx), {
        origin: 'agent', canAct: true, isSafe: (app) => getSafeMode(app),
        feedback: (t, kind) => { recordToolFeedback(t, kind).catch(() => {}); },
      });
      patchAgent(idx, trace, false);
      setMsgs(msgsRef.current);
      saveTrace(traceSummary(trace)).catch(() => {});
      if (trace.final) { append({ role: 'assistant', content: trace.final }); say(trace.final); }
    } finally {
      const m = msgsRef.current[idx];
      if (m?.agent?.running) patchAgent(idx, m.agent.trace, false);
      setTaskRunning(false);
      busyRef.current = false;
      setBusy(false);
    }
  };

  /** Resolve um pedido no telefone: memória, rotinas, contexto, tarefas e acções. */
  const handleLocal = async (q: string, depth = 0): Promise<string | null> => {
    const mem = await memoryCommand(q);
    if (mem) return mem;
    const rt = await routineCommand(q);
    if (rt?.reply) return rt.reply;
    if (rt?.run && depth < 2) {
      const out: string[] = [];
      for (const step of rt.run.steps) out.push((await handleLocal(step, depth + 1)) ?? tLauncher('assistente.nao_consegui', { step }));
      return tLauncher('assistente.rotina', { runName: rt.run.name, out: out.join(' ') });
    }
    const ctx = await contextAnswer(q);
    if (ctx) return ctx;
    const n = fold(q).replace(/[.!?]+$/, '');
    if (/^(parar|pausa|pausar|continuar|retomar)( a)?( musica| radio)?$/.test(n) && player.track) { player.toggle(); return player.playing ? tLauncher('assistente.pausa') : tLauncher('assistente.continuar'); }
    if (/^(parar|pausa|pausar|continuar|retomar)( a)?( musica)?$/.test(n) && !player.track && Ponto?.media().active) return runAction({ type: 'media', id: 'toggle' }, dev);
    if (/^(proxima|seguinte|proxima musica)$/.test(n) && player.track) { player.next(); return tLauncher('assistente.seguinte'); }
    if (/^(o que esta a tocar|que musica e esta)$/.test(n)) {
      if (player.track) return `${player.track.title}, ${player.track.subtitle}.`;
      try { const m = Ponto?.media(); if (m?.active && m.title) return `${m.title}${m.artist ? `, ${m.artist}` : ''}.`; } catch {}
      return tLauncher('assistente.nada_tocar_agora');
    }
    const l = await local(q, tasksRef.current);
    if (l) { updateTasks(l.tasks); return l.reply; }
    // Sem cortesias ("podes pôr o volume a 30, por favor" passa a "pôr o volume a 30").
    return device(normalizar(q).orig || q, dev);
  };

  /** Abre o modo de voz em ecrã inteiro. */
  const openVoice = () => { setVoiceOpen(true); };

  const asked = useRef(false);
  useEffect(() => {
    const q = (route.params as any)?.q;
    // No modo de voz, o pedido que veio com "Olá NOTHING" é tratado pelo próprio modo de voz.
    const from = (route.params as any)?.from;
    if (q && !asked.current && !startVoice) { asked.current = true; setTimeout(() => send(String(q), undefined, typeof from === 'string' ? from : undefined), 300); }
  }, [route.params]);

  const busyRef = useRef(false);
  /**
   * Estado da conversa a curto prazo (último passo, pessoa, resposta e pergunta pendente) e o perfil que a pessoa
   * ditou. Vive na sessão; só o perfil fica guardado no telefone.
   */
  const convRef = useRef<EstadoConversa>(estadoInicial());
  useEffect(() => { carregarPerfil().then((p) => { convRef.current = { ...convRef.current, perfil: p }; }).catch(() => {}); }, []);
  /** Última execução do agente neste turno (para o estado da conversa) e a do turno anterior (para corrigir). */
  const lastTraceRef = useRef<RunTrace | null>(null);
  const prevRunRef = useRef<RunTrace | null>(null);
  /** Corre passos já decididos (caminho rápido, seguimento, correcção), com os passos à vista e as regras de sempre. */
  const runRoute = async (q: string, passos: { tool: NonNullable<ReturnType<typeof getTool>>; args: Record<string, unknown> }[]): Promise<string> => {
    const idx = append({ role: 'assistant', content: q, agent: { trace: emptyTrace(q), running: true } });
    setTaskRunning(true);
    try {
      const canAct = await getCanAct().catch(() => true);
      const trace = await runSteps(q, passos, agentHooks(idx), {
        origin: 'agent', canAct, isSafe: (app) => getSafeMode(app),
        feedback: (t, kind) => { recordToolFeedback(t, kind).catch(() => {}); },
      });
      patchAgent(idx, trace, false);
      setMsgs(msgsRef.current);
      saveTrace(traceSummary(trace)).catch(() => {});
      lastTraceRef.current = trace;
      return trace.final ?? tLauncher('assistente.terminei');
    } finally {
      const m = msgsRef.current[idx];
      if (m?.agent?.running) patchAgent(idx, m.agent.trace, false);
      setTaskRunning(false);
    }
  };
  /**
   * Resolve um pedido escrito ou falado. Devolve a resposta final (para o modo de voz a dizer), ou null.
   * Ordem: comandos no telefone primeiro, escolha de acção só para pedidos com cara de comando,
   * conversa com o modelo nos restantes, tarefa em vários passos para pedidos dentro de outras apps.
   */
  const send = async (raw: string = text, io?: VoiceIO, origin?: string): Promise<string | null> => {
    const q = raw.trim();
    if (!q || busyRef.current) return null;
    keyRef.current = origin ?? `cat:${commandCategory(q)}`;
    const reply = await sendCore(raw, io);
    // Regista a categoria do pedido e se correu bem (o texto da conversa não fica guardado).
    logCommand(q, replyOk(reply)).catch(() => {});
    return reply;
  };
  const sendCore = async (raw: string, io?: VoiceIO): Promise<string | null> => {
    const q = raw.trim();
    if (!q || busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    stopRef.current = false;
    ioRef.current = io ?? null;
    if (!io) setText('');
    append({ role: 'user', content: q });
    try {
      // Decisão do turno (packages/services/agente/turno.ts): pergunta pendente, recusas, perfil, data e contas,
      // seguimentos ("e amanhã?", "não, às 8", "manda isso à Joana"), caminho rápido, conhecimento e agente.
      const weights = await loadToolWeights().catch(() => ({}));
      const tools = listTools();
      const modelReady = llm.status === 'ready' && !safeModeActive() && !getSafeMode('assistant');
      lastTraceRef.current = null;
      const d: Decisao = decidir(q, convRef.current, { tools, modelReady, routines: (await routines()).map((r) => r.name), weights });
      /** Fecha o turno: estado da conversa, mensagem e voz. */
      const fechar = (reply: string, extra: { show?: boolean } = {}) => {
        const t = lastTraceRef.current;
        const pend = t?.pending ? getTool(t.pending.tool) : undefined;
        convRef.current = depoisDoTurno(convRef.current, q, {
          decisao: d,
          passos: t ? t.steps.filter((x) => x.tool).map((x) => ({ tool: x.tool!, args: x.args ?? {}, status: x.status, resultado: x.result })) : [],
          final: reply,
          pendente: pend && t?.pending ? { tool: pend, args: t.pending.args, falta: t.pending.falta, pergunta: t.pending.pergunta, confianca: 0.95, origem: 'intencao' } : null,
          now: Date.now(),
        });
        if (t) prevRunRef.current = t;
        if (extra.show !== false) { append({ role: 'assistant', content: reply }); say(reply); }
        return reply;
      };
      if (d.tipo === 'perfil') {
        if (d.perfil) await guardarPerfil(d.perfil).catch(() => {});
        let reply = d.resposta;
        // "O que sabes de mim": o perfil e os factos guardados com "lembra-te que".
        if (/^(?:Sei isto|Ainda não sei)/.test(reply)) {
          const f = (await memory().catch(() => [])).map((x) => x.text);
          if (f.length) reply = /^Ainda/.test(reply) ? tLauncher('assistente.sei_isto', { f: f.join('; ') }) : `${reply.replace(/\.$/, '')}; ${f.join('; ')}.`;
        }
        return fechar(reply);
      }
      if (d.tipo === 'recusa' || d.tipo === 'pergunta') return fechar(d.tipo === 'recusa' ? d.resposta : d.pergunta);
      if (d.tipo === 'passos') {
        // Correcção de uma mudança ("não, às 8"): desfaz primeiro o passo anterior, quando pode.
        const prev = prevRunRef.current;
        if (d.corrige && prev) {
          for (const st of [...prev.steps].reverse()) {
            const fn = st.undo && st.status === 'ok' ? undos.get(undoKey(prev.id, st.n)) : undefined;
            if (fn) { await undoStep(prev.id, st.n); break; }
          }
        }
        return fechar(await runRoute(d.goal, d.passos));
      }
      if (d.tipo === 'agente') {
        const out = await runGoal(d.goal);
        if (out !== null) return fechar(out);
      }
      if (d.tipo === 'local' && d.resposta) return fechar(d.resposta);
      if (d.tipo === 'conhecimento') {
        const idx = append({ role: 'assistant', content: '...' });
        const modelo = modelReady ? (p: string) => chat([{ role: 'system', content: tLauncher('assistente.responde_perguntas_cultura_geral', { SYSTEM: systemPrompt() }) }, { role: 'user', content: p }], (partial) => { streamAt(idx, partial); io?.onStream(partial); }, { maxTokens: 220 }) : null;
        try {
          const r = await responderConhecimento(d.termo, q, { tools, modelo });
          lastTraceRef.current = null;
          patchAt(idx, { content: r.texto });
          say(r.texto);
          // O passo conta para os seguimentos ("e a respiração celular?").
          convRef.current = depoisDoTurno(convRef.current, q, { decisao: d, passos: r.tool ? [{ tool: r.tool, args: { termo: d.termo }, status: r.ok ? 'ok' : 'fail', resultado: r.texto }] : [], final: r.texto, now: Date.now() });
          return r.texto;
        } catch (e) {
          const msg = llmErrorText(e);
          patchAt(idx, { content: msg });
          return msg;
        }
      }
      // Vários pedidos numa frase: cada um é resolvido no telefone; se algum não for, vai tudo ao modelo.
      const parts = splitCommands(q);
      const answers: string[] = [];
      for (const part of parts) {
        const a = await handleLocal(part);
        if (a === null) { answers.length = 0; break; }
        answers.push(a);
        if (stopRef.current) break;
      }
      if (answers.length && (answers.length === parts.length || stopRef.current)) {
        const reply = answers.join(' ');
        convRef.current = depoisDoTurno(convRef.current, q, { decisao: d, passos: [], final: reply, now: Date.now() });
        append({ role: 'assistant', content: reply });
        say(reply);
        return reply;
      }
      if (llm.status !== 'ready') {
        const msg = llm.status === 'downloading'
          ? tLauncher('assistente.modelo_fdaie_esta_descarregar', { Math: Math.round(llm.progress * 100) })
          : tLauncher('assistente.conversar_fazer_tarefas_nas');
        append({ role: 'assistant', content: msg });
        return io ? (llm.status === 'downloading' ? tLauncher('assistente.modelo_ainda_esta_descarregar') : tLauncher('assistente.conversar_escolha_primeiro_modelo')) : msg;
      }
      const history = msgsRef.current.filter((m) => m.content !== WELCOME.content);
      const idx = append({ role: 'assistant', content: '...' });
      let nowPlaying: string | null = null;
      if (player.track) nowPlaying = tLauncher('assistente.nothing', { trackTitle: player.track.title, v: player.track.subtitle ? `, ${player.track.subtitle}` : '' });
      try {
        const r = await onDevice(history, tasksRef.current, nowPlaying, (partial) => { streamAt(idx, partial); io?.onStream(partial); }, !!io);
        let reply = r.reply;
        // Por voz, o que o FDAIE vai fazer é dito antes de agir; no fim só se diz o resultado novo.
        let spoken: string | null = null;
        if (r.action?.type === 'add_task' && r.action.query) {
          updateTasks([...tasksRef.current, { id: String(Date.now()), text: r.action.query.slice(0, 200), done: false }]);
          if (!reply) reply = tLauncher('assistente.adicionei_suas_tarefas', { query: r.action.query });
        } else if (r.action) {
          if (r.action.type === 'phone_task') {
            patchAt(idx, { content: reply || tLauncher('assistente.vou_fazer_isso_telefone') });
            const done = await runAction(r.action, dev);
            if (done) { append({ role: 'assistant', content: done }); say(done); }
            return done;
          }
          if (io && reply) { await io.announce(reply); spoken = reply; }
          if (stopRef.current) { patchAt(idx, { content: tLauncher('assistente.parei_como_pediu_2', { reply }).trim() }); return null; }
          const done = await runAction(r.action, dev);
          if (done && !reply.includes(done)) reply = `${reply} ${done}`.trim();
          if (!done && !reply) reply = tLauncher('assistente.nao_consegui_fazer_isso');
        }
        patchAt(idx, { content: reply || tLauncher('assistente.feito') });
        convRef.current = depoisDoTurno(convRef.current, q, { decisao: d, passos: [], final: reply, now: Date.now() });
        say(reply);
        if (spoken !== null) return reply.startsWith(spoken) ? reply.slice(spoken.length).trim() || null : reply;
        return reply || tLauncher('assistente.feito');
      } catch (e) {
        const msg = llmErrorText(e);
        patchAt(idx, { content: msg });
        return msg;
      }
    } finally {
      ioRef.current = null;
      busyRef.current = false;
      setBusy(false);
    }
  };

  const open = tasks.filter((t) => !t.done);
  const [showTasks, setShowTasks] = useState(false);
  // Sugestões do FDAIE pelo contexto (hora, música, carregador, próximo evento), seguidas das fixas.
  const smart = useFdaieSuggestions(3);
  const picks = [
    ...smart.map((x) => ({ id: x.id, label: x.label, run: () => (x.map ? openMapFor(x.map, go) : send(x.say ?? x.label, undefined, `chip:${x.id}`)) })),
    ...suggestions().map((x) => ({ id: fold(x), label: x, run: () => send(x, undefined, `chip:${fold(x)}`) })),
  ].filter((x, i, all) => all.findIndex((y) => fold(y.label) === fold(x.label)) === i);
  const lastAssistant = (() => { for (let i = msgs.length - 1; i > 0; i--) if (msgs[i].role === 'assistant' && !msgs[i].steps && !msgs[i].confirm && !msgs[i].proposal && !msgs[i].agent && !msgs[i].card) return i; return -1; })();
  const empty = msgs.length <= 1;
  const voiceToggle = (
    <IconButton label={voiceOut ? tLauncher('assistente.desligar_respostas_voz') : tLauncher('assistente.ligar_respostas_voz')} active={voiceOut} size={40}
      onPress={() => { const v = !voiceOut; setVoiceOut(v); save('fdaie:voice', v); if (!v) try { Ponto?.silence(); } catch {} }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        {[8, 14, 10].map((h, i) => <View key={i} style={{ width: 3, height: h, borderRadius: 2, backgroundColor: voiceOut ? theme.accentInk : theme.ink }} />)}
      </View>
    </IconButton>
  );
  return (
    <Screen title="FDAIE" scroll={false} right={voiceToggle}>
      <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 16, gap: 16, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        {llm.status !== 'ready' && <ModelCard state={llm} />}
        {control === 'off' && (
          <Pressable onPress={() => go('assistant', 'control')} accessibilityRole="button" accessibilityLabel={tLauncher('assistente.ligar_controlo_telefone')}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: theme.muted }} />
            <T size={14} style={{ flex: 1 }}>{tLauncher('assistente.controlo_telefone_desligado')}</T>
            <T size={13} muted>{tLauncher('assistente.como_ligar')}</T>
          </Pressable>
        )}
        {taskRunning && !busy && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
            <T size={14} style={{ flex: 1 }}>{tLauncher('assistente.tarefa_telefone_esta_correr')}</T>
            <Button kind="ghost" label={tLauncher('assistente.parar')} onPress={stopAll} />
          </View>
        )}
        {open.length > 0 && (
          <Pressable onPress={() => setShowTasks((v) => !v)} accessibilityRole="button" accessibilityLabel={tLauncher('assistente.tarefas_fazer', { openLength: open.length })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
            <T size={14} weight="600" style={{ flex: 1 }}>{tLauncher('assistente.fazer', { openLength: open.length, v: open.length === 1 ? 'tarefa' : 'tarefas' })}</T>
            <T size={13} muted>{showTasks ? tLauncher('assistente.esconder') : tLauncher('assistente.ver')}</T>
          </Pressable>
        )}
        {showTasks && open.map((t) => (
          <Pressable key={t.id} onPress={() => updateTasks(tasks.map((x) => (x.id === t.id ? { ...x, done: true } : x)))} accessibilityRole="checkbox" accessibilityState={{ checked: false }} accessibilityLabel={tLauncher('assistente.marcar_como_feita', { text: t.text })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: theme.muted }} />
            <T style={{ flex: 1 }}>{t.text}</T>
          </Pressable>
        ))}
        {empty ? (
          <View style={{ flex: 1, justifyContent: 'center', gap: 20, paddingVertical: 24 }}>
            <View style={{ gap: 8 }}>
              <Dot size={40}>{greeting()}</Dot>
              <T muted>{tLauncher('assistente.corro_seu_telefone_peca')}</T>
            </View>
            <T size={13} muted>{tLauncher('assistente.sugestoes_fdaie')}</T>
            <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, marginTop: -12 }}>
              {picks.slice(0, 5).map((sug) => (
                <Pressable key={sug.id} onPress={() => { sug.run(); }} accessibilityRole="button"
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
                  <T>{sug.label}</T>
                  <View style={{ width: 8, height: 8, borderRightWidth: 2, borderTopWidth: 2, borderColor: theme.muted, transform: [{ rotate: '45deg' }] }} />
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          msgs.slice(1).map((m, i) => m.role === 'user'
            ? <Bubble key={`${i}-u-${m.content.length}`} mine text={m.content} />
            : m.steps
              ? <StepsView key={`${i}-s`} title={m.content} steps={m.steps} running={!!m.running} onStop={stopAll} />
              : m.agent
              ? <AgentRunView key={`${i}-g`} trace={m.agent.trace} running={m.agent.running} onStop={stopAll} onUndo={(id, n) => { undoStep(id, n).catch(() => {}); }} onSuggest={(s) => { runSuggestion(s).catch(() => {}); }} />
              : m.card
              ? <AgentCardView key={`${i}-k`} card={m.card} onSuggest={(s) => { runSuggestion(s).catch(() => {}); }} />
              : (
                <View key={`${i}-a`} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', maxWidth: '92%' }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent, marginTop: 8 }} />
                  <View style={{ flex: 1, gap: 12 }}>
                    {m.content === '...' ? <Thinking /> : <T style={{ lineHeight: 24 }} selectable>{m.content}</T>}
                    {m.confirm && !!m.warn && <T size={13} style={{ color: theme.accent }}>{m.warn}</T>}
                    {m.proposal && (m.proposal.state === 'ask' ? (
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Button kind="accent" label={tLauncher('assistente.sim_faca_sozinho')} onPress={() => { answerProposal(m.proposal!.id, true).catch(() => {}); }} />
                        <Button kind="ghost" label={tLauncher('assistente.nao')} onPress={() => { answerProposal(m.proposal!.id, false).catch(() => {}); }} />
                      </View>
                    ) : <T size={13} muted>{m.proposal.state === 'yes' ? tLauncher('assistente.rotina_ligada') : tLauncher('assistente.nao_volto_propor')}</T>)}
                    {!m.confirm && !m.proposal && m.content !== '...' && (m.fb
                      ? <T size={12} muted>{m.fb > 0 ? tLauncher('assistente.marcada_como_util') : tLauncher('assistente.marcada_como_nao_util')}</T>
                      : i + 1 === lastAssistant && !busy && (
                        <View style={{ flexDirection: 'row', gap: 20 }}>
                          <Pressable onPress={() => rate(i + 1, 1)} hitSlop={10} accessibilityRole="button" accessibilityLabel={tLauncher('assistente.resposta_util')} style={{ minHeight: 32, justifyContent: 'center' }}>
                            <T size={13} muted>{tLauncher('assistente.util')}</T>
                          </Pressable>
                          <Pressable onPress={() => rate(i + 1, -1)} hitSlop={10} accessibilityRole="button" accessibilityLabel={tLauncher('assistente.resposta_nao_util')} style={{ minHeight: 32, justifyContent: 'center' }}>
                            <T size={13} muted>{tLauncher('assistente.nao_util')}</T>
                          </Pressable>
                        </View>
                      ))}
                    {m.confirm && (m.confirm.state === 'ask' ? (
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Button kind="accent" label={tLauncher('assistente.confirmar')} onPress={() => answer(m.confirm!.id, true)} />
                        <Button kind="ghost" label={tLauncher('assistente.cancelar')} onPress={() => answer(m.confirm!.id, false)} />
                      </View>
                    ) : <T size={13} muted>{m.confirm.state === 'yes' ? tLauncher('assistente.confirmado') : tLauncher('assistente.cancelado')}</T>)}
                  </View>
                </View>
              ))
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 8 }}>
        {!empty && !text && !busy && (
          <Chips>
            {picks.slice(0, 4).map((sug) => <Chip key={sug.id} label={sug.label} onPress={() => { sug.run(); }} />)}
            <Chip label={tLauncher('assistente.aprendi')} onPress={() => go('assistant', 'aprendeu')} />
            <Chip label={tLauncher('assistente.controlo_telefone')} onPress={() => go('assistant', 'control')} />
            <Chip label={tLauncher('assistente.agentes')} onPress={() => go('agentes')} />
            <Chip label={tLauncher('assistente.voz')} onPress={() => go('assistant', 'voz')} />
            <Chip label={tLauncher('assistente.limpar_conversa')} onPress={clearHistory} />
          </Chips>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 8, borderRadius: 28, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <TextInput ref={input} value={text} onChangeText={setText} placeholder={tLauncher('assistente.pergunte_ou_peca_algo')} placeholderTextColor={theme.muted}
            onSubmitEditing={() => send()} returnKeyType="send" multiline blurOnSubmit
            style={{ flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, color: theme.ink }} accessibilityLabel={tLauncher('assistente.mensagem_fdaie')} />
          {!!Ponto && !text.trim() && (
            <IconButton label={tLauncher('assistente.falar_fdaie')} onPress={openVoice} size={44}>
              <View style={{ width: 10, height: 16, borderRadius: 5, backgroundColor: theme.ink }} />
            </IconButton>
          )}
          {(!!text.trim() || busy) && (
            <IconButton label={busy ? tLauncher('assistente.parar') : tLauncher('assistente.enviar')} active onPress={() => (busy ? stopAll() : send())} size={44}>
              {busy
                ? <View style={{ width: 12, height: 12, borderRadius: 2, backgroundColor: theme.accentInk }} />
                : <View style={{ width: 10, height: 10, borderLeftWidth: 2.5, borderTopWidth: 2.5, borderColor: theme.accentInk, transform: [{ rotate: '45deg' }], marginTop: 4 }} />}
            </IconButton>
          )}
        </View>
      </View>
      {voiceOpen && (
        <VoiceMode
          ask={(q, io) => send(q, io)}
          stop={stopAll}
          bind={(api) => { voiceApi.current = api; }}
          onClose={() => setVoiceOpen(false)}
          onKeyboard={() => setTimeout(() => input.current?.focus(), 250)}
          onSettings={() => go('assistant', 'voz')}
          firstQuery={startVoice && typeof (route.params as any)?.q === 'string' ? String((route.params as any).q) : undefined}
        />
      )}
    </Screen>
  );
}

/** Modo de voz aberto logo à entrada: ligação nothingapp://m/assistant/voice (assistente do telefone, Definições rápidas, atalho). */
function VoiceScreen() { return <AssistantHome startVoice />; }

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? tLauncher('assistente.bom_dia') : h < 19 ? tLauncher('assistente.boa_tarde') : tLauncher('assistente.boa_noite');
}

/** Três pontos que acendem em sequência enquanto o modelo pensa. */
function Thinking() {
  const { theme } = useTheme();
  const vals = useRef([0, 1, 2].map(() => new Animated.Value(0.25))).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.stagger(140, vals.map((v) => Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.25, duration: 220, useNativeDriver: true }),
    ]))));
    loop.start();
    return () => loop.stop();
  }, [vals]);
  return (
    <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 8 }} accessibilityLabel={tLauncher('assistente.pensar')}>
      {vals.map((v, i) => <Animated.View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.ink, opacity: v }} />)}
    </View>
  );
}

/** Passos de uma tarefa no telefone, em lista, com Parar enquanto corre. */
function StepsView({ title, steps, running, onStop }: { title: string; steps: Step[]; running: boolean; onStop: () => void }) {
  const { theme } = useTheme();
  const mark = (st: Step['status']) => (st === 'ok' ? theme.ink : st === 'run' || st === 'wait' ? theme.accent : st === 'fail' ? theme.accent : theme.muted);
  const word = (st: Step['status']) => (st === 'ok' ? 'feito' : st === 'run' ? tLauncher('assistente.fazer_2') : st === 'wait' ? tLauncher('assistente.espera_sua_confirmacao') : st === 'fail' ? 'falhou' : 'parado');
  return (
    <View style={{ borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card, paddingHorizontal: 16, paddingVertical: 12, gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 36 }}>
        <T weight="700" style={{ flex: 1 }} numberOfLines={2}>{title}</T>
        {running && <Button kind="ghost" label={tLauncher('assistente.parar')} onPress={onStop} />}
      </View>
      {steps.length === 0 && running && <Thinking />}
      {steps.map((st) => (
        <View key={st.n} accessible accessibilityLabel={tLauncher('assistente.passo', { n: st.n, text: st.text, v: word(st.status) })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: mark(st.status), opacity: st.status === 'stop' ? 0.5 : 1 }} />
          <T size={14} style={{ flex: 1 }}>{st.text}</T>
          <T size={12} muted>{word(st.status)}</T>
        </View>
      ))}
      {!running && steps.length > 0 && <T size={12} muted style={{ paddingTop: 4 }}>{tLauncher('assistente.passos_feitos', { length: steps.filter((x) => x.status === 'ok').length, stepsLength: steps.length })}</T>}
    </View>
  );
}

/** Cartão do modelo no chat: diz o estado e leva ao ecrã Modelos, que só oferece modelos compatíveis. Nada se descarrega daqui. */
function ModelCard({ state }: { state: LlmState }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const mgr = useModelManager();
  if (state.status === 'ready') {
    const m = MODELS.find((x) => x.id === state.id);
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
        <T size={12} muted style={{ flex: 1 }}>{tLauncher('assistente.modelo_telefone_nada_sai', { v: m?.label ?? '' })}</T>
        <Chip label={tLauncher('assistente.modelos')} onPress={() => go('assistant', 'models')} />
      </View>
    );
  }
  const dl = state.status === 'downloading' ? state : null;
  const dlModel = dl ? MODELS.find((x) => x.id === dl.id) : null;
  return (
    <Card>
      <Dot size={20}>{tLauncher('assistente.modelo_telefone')}</Dot>
      <T muted size={13} style={{ marginTop: 8 }}>{mgr.installed.length
        ? tLauncher('assistente.modelos_telefone_nao_cabem')
        : tLauncher('assistente.fdaie_conversa_modelo_linguagem')}</T>
      {dl ? (
        <View style={{ marginTop: 16, gap: 12 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.line, overflow: 'hidden' }}>
            <View style={{ width: `${Math.round(dl.progress * 100)}%`, height: 6, backgroundColor: theme.accent }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T size={13} style={{ flex: 1 }}>{tLauncher('assistente.descarregado', { v: dlModel?.label ?? tLauncher('assistente.modelo'), Math: Math.round(dl.progress * 100) })}</T>
            <Chip label={tLauncher('assistente.cancelar')} onPress={cancelDownload} />
          </View>
        </View>
      ) : (
        <View style={{ marginTop: 12, gap: 8 }}>
          {state.status === 'error' && <T size={13} style={{ color: theme.accent }}>{state.message}</T>}
          <Button kind="accent" label={tLauncher('assistente.escolher_modelo')} onPress={() => go('assistant', 'models')} />
        </View>
      )}
    </Card>
  );
}

function AssistantCard() {
  const { go } = useNav();
  const { theme } = useTheme();
  const [open, setOpen] = useState<Task[]>([]);
  useEffect(() => { const f = () => loadTasks().then((t) => setOpen(t.filter((x) => !x.done))); f(); const i = setInterval(f, 15000); return () => clearInterval(i); }, []);
  return (
    <Card onPress={() => go('assistant')} tone="accent">
      <T size={12} tone="accentInk" style={{ opacity: 0.85 }} weight="600">FDAIE</T>
      <Dot size={24} color={theme.accentInk} style={{ marginTop: 4 }}>{open.length ? tLauncher('assistente.tarefas_fazer', { openLength: open.length }) : tLauncher('assistente.posso_ajudar')}</Dot>
    </Card>
  );
}

registerModule({
  id: 'assistant',
  en: { title: "FDAIE", tagline: "NOTHING's assistant: apps, music, tasks and your day" },
  title: 'FDAIE',
  glyph: 'F',
  tagline: 'O assistente do NOTHING: apps, música, tarefas e o seu dia',
  order: 0,
  screens: { index: AssistantHome, control: ControlScreen, voice: VoiceScreen, voz: VoiceSettings, models: ModelsScreen, aprendeu: LearnedScreen },
  HomeCard: AssistantCard,
  search: async (q) => [{ id: 'ask', moduleId: 'assistant', title: tLauncher('assistente.perguntar_ao_fdaie', { q }), subtitle: 'FDAIE', screen: 'index', params: { q } }],
  sources: [{ name: 'llama.rn (llama.cpp) com modelos GGUF do Hugging Face, no telefone', url: 'https://github.com/mybigday/llama.rn', licence: 'MIT (llama.rn, llama.cpp); cada modelo mostra a sua licença no ecrã Modelos' }],
});
