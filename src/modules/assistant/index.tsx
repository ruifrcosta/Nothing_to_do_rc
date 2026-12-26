import React, { useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Pressable, ScrollView, View } from 'react-native';
import { registerModule } from '../../core/registry';
import { env } from '../../core/env';
import { getJson } from '../../core/http';
import { load, save } from '../../core/storage';
import { getCapability, isPreview } from '../../core/preview';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { getModules } from '../../core/registry';
import { usePlayer } from '../../core/player';
import { fold, openInstalled, setPrefs, useInstalledApps, type HomeStyle } from '../../core/launcher';
import { WIDGETS, addWidget, type WidgetType } from '../../home/widgets';
import type { InstalledApp } from '../../../modules/ponto';
import { Ponto } from '../../../modules/ponto';
import { searchStations, toTrack } from '../music';
import { contextAnswer, contextFor, memoryCommand, routineCommand, splitCommands, suggestions } from './agent';
import { Button, Card, Chip, Chips, Dot, Field, Screen, T } from '../../ui/kit';

type Msg = { role: 'user' | 'assistant'; content: string };
type Action = { type: string; id?: string; query?: string; on?: boolean; value?: number };
type Provider = 'auto' | 'claude' | 'chatgpt' | 'gemini';
const PROVIDERS: { id: Provider; label: string }[] = [
  { id: 'auto', label: 'Automático' }, { id: 'claude', label: 'Claude' }, { id: 'chatgpt', label: 'ChatGPT' }, { id: 'gemini', label: 'Gemini' },
];

type Device = { go: (id: string | null, screen?: string, params?: Record<string, unknown>) => void; play: (q: string) => Promise<boolean>; apps: InstalledApp[] };

/** Acções no telefone, pedidas por comando local ou pelo modelo no servidor. */
async function runAction(a: Action, d: Device): Promise<string | null> {
  if (a.type === 'torch' && Ponto) { Ponto.setTorch(a.on !== false); return a.on === false ? 'Lanterna desligada.' : 'Lanterna ligada.'; }
  if (a.type === 'open_module' && a.id) {
    const m = getModules().find((x) => x.id === a.id || fold(x.title) === fold(a.id!));
    if (m) { d.go(m.id); return `A abrir ${m.title}.`; }
    const app = d.apps.find((x) => fold(x.label) === fold(a.id!)) ?? d.apps.find((x) => fold(x.label).startsWith(fold(a.id!)));
    if (app) { openInstalled(app); return `A abrir ${app.label}.`; }
    return null;
  }
  if (a.type === 'play' && a.query) return (await d.play(a.query)) ? `A tocar ${a.query}.` : `Não encontrei ${a.query}.`;
  if (a.type === 'battery' && Ponto) { const st = Ponto.controlState(); return `Bateria a ${st.battery}%${st.charging ? ', a carregar' : ''}.`; }
  if (a.type === 'volume' && Ponto && typeof a.value === 'number') {
    const st = Ponto.controlState();
    Ponto.setVolume(Math.round((Math.max(0, Math.min(100, a.value)) / 100) * st.volumeMax));
    return `Volume a ${Math.round(a.value)}%.`;
  }
  if (a.type === 'brightness' && Ponto && typeof a.value === 'number') {
    const ok = Ponto.setBrightness(Math.round((Math.max(1, Math.min(100, a.value)) / 100) * 255));
    if (!ok) { Ponto.openWriteSettings(); return 'Para mudar o brilho, autorize o NOTHING em Modificar definições do sistema e peça de novo.'; }
    return `Brilho a ${Math.round(a.value)}%.`;
  }
  if (a.type === 'dnd' && Ponto) {
    const ok = Ponto.setDnd(a.on !== false);
    if (!ok) { Ponto.openDndAccess(); return 'Para ligar o Não incomodar, autorize o NOTHING e peça de novo.'; }
    return a.on === false ? 'Não incomodar desligado.' : 'Não incomodar ligado.';
  }
  if (a.type === 'set_style' && a.id) {
    const map: Record<string, HomeStyle> = { widgets: 'widgets', grelha: 'grelha', inteligente: 'inteligente', minimal: 'minimal', paginas: 'paginas', painel: 'painel' };
    const st = map[fold(a.id)];
    if (!st) return null;
    setPrefs({ style: st });
    return `Ecrã inicial no estilo ${a.id}.`;
  }
  if (a.type === 'add_widget' && a.id) {
    const t = (Object.keys(WIDGETS) as WidgetType[]).find((k) => k === a.id || fold(WIDGETS[k].label).includes(fold(a.id!)));
    if (!t) return `Não conheço o widget ${a.id}.`;
    addWidget(t);
    return `Juntei o widget ${WIDGETS[t].label} ao ecrã inicial.`;
  }
  if (a.type === 'open_settings') { d.go(null, 'settings', a.id ? { section: a.id } : undefined); return 'A abrir as Definições.'; }
  return null;
}

/** Comandos que o FDAIE entende no próprio telefone, sem rede nem modelo. */
async function device(input: string, d: Device): Promise<string | null> {
  const t = fold(input.trim()).replace(/[.!?]+$/, '');
  if (/^(que horas sao|horas)$/.test(t)) return `São ${new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}.`;
  const torch = t.match(/^(ligar|ligue|liga|acender|acende|desligar|desligue|desliga|apagar|apaga) (a )?lanterna$/);
  if (torch) return Ponto ? runAction({ type: 'torch', on: !/^(des|apag)/.test(torch[1]) }, d) : 'A lanterna só funciona na app instalada no Android.';
  const play = t.match(/^(?:tocar|toca|toque|ouvir|por|poe) (?:a )?(?:radio )?(.+)$/);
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
  if (/^(mudar|trocar|escolher) (?:o )?fundo$/.test(t)) { d.go(null, 'settings', { section: 'fundo' }); return 'A abrir o fundo e os widgets.'; }
  if (/^(definicoes|abrir definicoes|abre as definicoes)$/.test(t)) return runAction({ type: 'open_settings' }, d);
  const open = t.match(/^(?:abrir|abre|abra|iniciar) (?:o |a )?(.+)$/);
  if (open) return (await runAction({ type: 'open_module', id: open[1] }, d)) ?? `Não encontrei ${open[1]} no telefone.`;
  return null;
}
type Task = { id: string; text: string; done: boolean };

const SYSTEM = 'És o FDAIE, o assistente do launcher NOTHING. Responde em português de Angola, de forma breve e clara, sem travessões. Ajudas a responder a perguntas, organizar tarefas e planear o dia. Usa as ferramentas para gerir a lista de tarefas quando o utilizador pedir.';

async function loadTasks() { return load<Task[]>('assistant:tasks', []); }
async function saveTasks(t: Task[]) { await save('assistant:tasks', t); }

/** Comandos que funcionam sempre, sem rede: gerir a lista de tarefas. */
async function local(input: string, tasks: Task[]): Promise<{ reply: string; tasks: Task[] } | null> {
  const t = input.trim();
  const add = t.match(/^(?:adicionar|adiciona|nova tarefa|lembrar(?: de)?|tarefa)[:\s]+(.+)$/i);
  if (add) {
    const next = [...tasks, { id: String(Date.now()), text: add[1], done: false }];
    return { reply: `Adicionei "${add[1]}" às suas tarefas.`, tasks: next };
  }
  if (/^(tarefas|lista|o que tenho)\??$/i.test(t)) {
    const open = tasks.filter((x) => !x.done);
    return { reply: open.length ? `Tem ${open.length} tarefas: ${open.map((x, i) => `${i + 1}. ${x.text}`).join('; ')}.` : 'Não tem tarefas pendentes.', tasks };
  }
  const done = t.match(/^(?:concluir|feito|feita)\s+(\d+)$/i);
  if (done) {
    const open = tasks.filter((x) => !x.done);
    const target = open[Number(done[1]) - 1];
    if (!target) return { reply: 'Não encontrei essa tarefa.', tasks };
    return { reply: `Marquei "${target.text}" como feita.`, tasks: tasks.map((x) => (x.id === target.id ? { ...x, done: true } : x)) };
  }
  return null;
}

async function remote(history: Msg[], tasks: Task[], onTasks: (t: Task[]) => void, onText: (s: string) => void, provider: Provider, onActions: (a: Action[]) => void): Promise<string> {
  // 1. Produção: Edge Function do Supabase guarda a chave do modelo no servidor.
  if (env.assistantUrl) {
    const r = await getJson<{ reply: string; addTasks?: string[]; actions?: Action[] }>(env.assistantUrl, {
      method: 'POST', ttlMs: 0, retries: 0, timeoutMs: 45000,
      headers: env.supabaseAnonKey ? { Authorization: `Bearer ${env.supabaseAnonKey}`, apikey: env.supabaseAnonKey } : {},
      body: {
        messages: history.slice(-12), tasks: tasks.filter((t) => !t.done).map((t) => t.text),
        provider: provider === 'auto' ? undefined : provider,
        context: { time: new Date().toLocaleString('pt-PT'), modules: getModules().map((m) => `${m.id}: ${m.title}`), ...(await contextFor()) },
      },
    });
    if (r.actions?.length) onActions(r.actions);
    if (r.addTasks?.length) onTasks([...tasks, ...r.addTasks.map((text, i) => ({ id: `${Date.now()}${i}`, text, done: false }))]);
    return r.reply;
  }
  // 2. Pré-visualização na página de demonstração: usa a capacidade "sample".
  if (isPreview()) {
    const sample = await getCapability('sample');
    if (sample) {
      let current = tasks;
      const intro = `${SYSTEM}\nTarefas actuais: ${current.filter((t) => !t.done).map((t) => t.text).join('; ') || 'nenhuma'}.`;
      const msgs = history.slice(-12).map((m, i) => (i === 0 && m.role === 'user' ? { ...m, content: `${intro}\n\n${m.content}` } : m));
      if (msgs[0]?.role !== 'user') msgs.unshift({ role: 'user', content: intro });
      const res = await sample(msgs, {
        cache: false,
        onText: ({ text }: { text: string }) => onText(text),
        tools: [{
          name: 'add_task', description: 'Adiciona uma tarefa à lista do utilizador.',
          inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
          execute: async ({ text }: { text: string }) => { current = [...current, { id: String(Date.now()), text: String(text).slice(0, 200), done: false }]; onTasks(current); return { ok: true }; },
        }],
      });
      return res.text;
    }
  }
  throw new Error('unconfigured');
}

function AssistantHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const player = usePlayer();
  const { apps } = useInstalledApps();
  const [provider, setProviderState] = useState<Provider>('auto');
  useEffect(() => { load<Provider>('assistant:provider', 'auto').then(setProviderState); }, []);
  const setProvider = (p: Provider) => { setProviderState(p); save('assistant:provider', p); };
  const dev: Device = {
    go, apps,
    play: async (q) => {
      try {
        const list = await searchStations({ name: q }, 5);
        if (!list.length) return false;
        player.play(toTrack(list[0]));
        return true;
      } catch { return false; }
    },
  };
  const WELCOME: Msg = { role: 'assistant', content: 'Olá, sou o FDAIE. Abro apps, toco rádio, controlo volume, brilho, lanterna e Não incomodar, leio o tempo, a agenda e a bateria, mudo o ecrã inicial e junto widgets. Guardo o que me pedir ("lembra-te que...") e corro rotinas ("bom dia", "boa noite", "modo foco"). Pode pedir várias coisas: "volume 30 e depois tocar rádio nacional". Toque no microfone para falar.' };
  const [msgs, setMsgsState] = useState<Msg[]>([WELCOME]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceOut, setVoiceOut] = useState(false);
  const scroll = useRef<any>(null);
  useEffect(() => {
    loadTasks().then(setTasks);
    load<Msg[]>('fdaie:history', []).then((h) => { if (h.length) setMsgsState([WELCOME, ...h]); });
    load<boolean>('fdaie:voice', false).then(setVoiceOut);
  }, []);
  // Histórico guardado no telefone (últimas 40 mensagens).
  const setMsgs = (m: Msg[]) => { setMsgsState(m); save('fdaie:history', m.filter((x) => x !== WELCOME && x.content !== '...').slice(-40)); };
  const say = (reply: string) => { if (voiceOut && Ponto) try { Ponto.speak(reply, 'pt-PT'); } catch {} };

  const updateTasks = (t: Task[]) => { setTasks(t); saveTasks(t); };

  /** Resolve um pedido no telefone: memória, rotinas, contexto, tarefas e acções. */
  const handleLocal = async (q: string, depth = 0): Promise<string | null> => {
    const mem = await memoryCommand(q);
    if (mem) return mem;
    const rt = await routineCommand(q);
    if (rt?.reply) return rt.reply;
    if (rt?.run && depth < 2) {
      const out: string[] = [];
      for (const step of rt.run.steps) out.push((await handleLocal(step, depth + 1)) ?? `Não consegui: ${step}.`);
      return `Rotina ${rt.run.name}. ${out.join(' ')}`;
    }
    const ctx = await contextAnswer(q);
    if (ctx) return ctx;
    const n = fold(q).replace(/[.!?]+$/, '');
    if (/^(parar|pausa|pausar|continuar|retomar)( a)?( musica| radio)?$/.test(n) && player.track) { player.toggle(); return player.playing ? 'Pausa.' : 'A continuar.'; }
    if (/^(proxima|seguinte|proxima musica)$/.test(n) && player.track) { player.next(); return 'Seguinte.'; }
    if (/^(o que esta a tocar|que musica e esta)$/.test(n)) return player.track ? `${player.track.title}, ${player.track.subtitle}.` : 'Nada a tocar no NOTHING.';
    const l = await local(q, tasks);
    if (l) { updateTasks(l.tasks); return l.reply; }
    return device(q, dev);
  };

  const listen = async () => {
    if (!Ponto || listening) return;
    if (!Ponto.voiceAvailable()) return setMsgs([...msgs, { role: 'assistant', content: 'Este telefone não tem reconhecimento de fala. Nos Huawei sem serviços Google, instale um teclado ou serviço de voz e tente de novo.' }]);
    const perm = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (perm !== PermissionsAndroid.RESULTS.GRANTED) return setMsgs([...msgs, { role: 'assistant', content: 'Sem acesso ao microfone não consigo ouvir. Pode autorizar nas definições do Android.' }]);
    setListening(true);
    try {
      const heard = await Ponto.listen('pt-PT');
      setListening(false);
      send(heard);
    } catch (e: any) {
      setListening(false);
      setMsgs([...msgs, { role: 'assistant', content: e?.code === 'empty' ? 'Não ouvi nada. Toque no microfone e fale.' : e?.code === 'network' ? 'O reconhecimento de fala precisa de internet neste telefone.' : 'Não consegui ouvir agora.' }]);
    }
  };

  const send = async (input = text) => {
    const q = input.trim();
    if (!q || busy) return;
    setText('');
    const history: Msg[] = [...msgs, { role: 'user', content: q }];
    setMsgs(history);
    // Vários pedidos numa frase: cada um é resolvido no telefone; se algum não for, vai tudo ao modelo.
    const parts = splitCommands(q);
    const answers: string[] = [];
    for (const part of parts) {
      const a = await handleLocal(part);
      if (a === null) { answers.length = 0; break; }
      answers.push(a);
    }
    if (answers.length === parts.length && answers.length) {
      const reply = answers.join(' ');
      setMsgs([...history, { role: 'assistant', content: reply }]);
      return say(reply);
    }
    setBusy(true);
    setMsgs([...history, { role: 'assistant', content: '...' }]);
    try {
      const reply = await remote(history.filter((m, i) => i > 0), tasks, updateTasks, (partial) => setMsgs([...history, { role: 'assistant', content: partial }]), provider,
        (actions) => { actions.forEach((a) => { runAction(a, dev); }); });
      setMsgs([...history, { role: 'assistant', content: reply }]);
      say(reply);
    } catch (e: any) {
      const msg = e?.message === 'unconfigured'
        ? 'Para conversar livremente, o FDAIE precisa de ser ligado a um modelo (Claude, ChatGPT ou Gemini) no servidor do NOTHING. Os comandos no telefone já funcionam: abrir apps, tocar rádio, lanterna, horas e tarefas.'
        : e?.code === 'rate_limited' ? 'Muitos pedidos seguidos. Tente daqui a pouco.' : 'Não consegui responder agora. Tente de novo.';
      setMsgs([...history, { role: 'assistant', content: msg }]);
    } finally { setBusy(false); }
  };

  const open = tasks.filter((t) => !t.done);
  return (
    <Screen title="FDAIE" scroll={false} right={<Pressable onPress={() => { const v = !voiceOut; setVoiceOut(v); save('fdaie:voice', v); if (!v) try { Ponto?.silence(); } catch {} }} accessibilityRole="switch" accessibilityState={{ checked: voiceOut }} accessibilityLabel="Respostas em voz" hitSlop={8} style={{ paddingHorizontal: 12, height: 36, borderRadius: 18, justifyContent: 'center', backgroundColor: voiceOut ? theme.accent : theme.card, borderWidth: 1, borderColor: theme.line }}><T size={12} weight="700" style={{ color: voiceOut ? '#FFFFFF' : theme.ink }}>{voiceOut ? 'Voz ligada' : 'Voz'}</T></Pressable>}>
      <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 20, gap: 10 }} keyboardShouldPersistTaps="handled">
        {open.length > 0 && (
          <Card>
            <T size={12} muted weight="600">Tarefas</T>
            {open.map((t, i) => (
              <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
                <Chip label="Feita" onPress={() => updateTasks(tasks.map((x) => (x.id === t.id ? { ...x, done: true } : x)))} />
                <T style={{ flex: 1 }}>{i + 1}. {t.text}</T>
              </View>
            ))}
          </Card>
        )}
        <Chips>{PROVIDERS.map((p) => <Chip key={p.id} label={p.label} active={provider === p.id} onPress={() => setProvider(p.id)} />)}</Chips>
        {msgs.map((m, i) => (
          <View key={i} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '86%', backgroundColor: m.role === 'user' ? theme.invert : theme.card, borderRadius: 18, padding: 12, borderWidth: m.role === 'user' ? 0 : 1, borderColor: theme.line }}>
            <T style={{ color: m.role === 'user' ? theme.onInvert : theme.ink }} selectable>{m.content}</T>
          </View>
        ))}
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingTop: 8, gap: 8, borderTopWidth: 1, borderColor: theme.line }}>
        <Chips>
          {suggestions().map((s) => <Chip key={s} label={s} onPress={() => send(s)} />)}
        </Chips>
        <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 12 }}>
          {!!Ponto && (
            <Pressable onPress={listen} accessibilityRole="button" accessibilityLabel={listening ? 'A ouvir' : 'Falar com o FDAIE'} style={({ pressed }) => ({ width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: listening ? theme.accent : theme.invert, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
              <View style={{ width: 12, height: 18, borderRadius: 6, backgroundColor: listening ? '#FFFFFF' : theme.onInvert }} />
            </Pressable>
          )}
          <Field value={text} onChangeText={setText} placeholder={listening ? 'A ouvir' : 'Pergunte ou peça algo'} onSubmitEditing={() => send()} returnKeyType="send" style={{ flex: 1 }} />
          <Button label={busy ? '...' : 'Enviar'} onPress={() => send()} disabled={busy || !text.trim()} />
        </View>
      </View>
    </Screen>
  );
}

function AssistantCard() {
  const { go } = useNav();
  const [open, setOpen] = useState<Task[]>([]);
  useEffect(() => { loadTasks().then((t) => setOpen(t.filter((x) => !x.done))); }, []);
  return (
    <Card onPress={() => go('assistant')} tone="accent">
      <T size={12} style={{ color: '#FFFFFF', opacity: 0.85 }} weight="600">FDAIE</T>
      <Dot size={24} color="#FFFFFF" style={{ marginTop: 4 }}>{open.length ? `${open.length} tarefas por fazer` : 'Em que posso ajudar?'}</Dot>
    </Card>
  );
}

registerModule({
  id: 'assistant',
  title: 'FDAIE',
  glyph: 'F',
  tagline: 'O assistente do NOTHING: apps, música, tarefas e o seu dia',
  order: 0,
  screens: { index: AssistantHome },
  HomeCard: AssistantCard,
  search: async (q) => [{ id: 'ask', moduleId: 'assistant', title: `Perguntar ao FDAIE: ${q}`, subtitle: 'FDAIE', screen: 'index', params: {} }],
  sources: [{ name: 'Claude, ChatGPT ou Gemini via função no servidor', url: 'https://supabase.com/docs/guides/functions', licence: 'Chaves guardadas como segredos no servidor; nunca no código da app' }],
});
