import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { registerModule } from '../../core/registry';
import { env } from '../../core/env';
import { getJson } from '../../core/http';
import { load, save } from '../../core/storage';
import { getCapability, isPreview } from '../../core/preview';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { Button, Card, Chip, Chips, Dot, Field, Screen, T } from '../../ui/kit';

type Msg = { role: 'user' | 'assistant'; content: string };
type Task = { id: string; text: string; done: boolean };

const SYSTEM = 'És o assistente da app NOTHING. Responde em português de Angola, de forma breve e clara, sem travessões. Ajudas a responder a perguntas, organizar tarefas e planear o dia. Usa as ferramentas para gerir a lista de tarefas quando o utilizador pedir.';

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

async function remote(history: Msg[], tasks: Task[], onTasks: (t: Task[]) => void, onText: (s: string) => void): Promise<string> {
  // 1. Produção: Edge Function do Supabase guarda a chave do modelo no servidor.
  if (env.assistantUrl) {
    const r = await getJson<{ reply: string; addTasks?: string[] }>(env.assistantUrl, {
      method: 'POST', ttlMs: 0, retries: 0, timeoutMs: 45000,
      headers: env.supabaseAnonKey ? { Authorization: `Bearer ${env.supabaseAnonKey}`, apikey: env.supabaseAnonKey } : {},
      body: { messages: history.slice(-12), tasks: tasks.filter((t) => !t.done).map((t) => t.text) },
    });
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
  const [msgs, setMsgs] = useState<Msg[]>([{ role: 'assistant', content: 'Olá. Posso responder a perguntas e organizar as suas tarefas. Experimente "adicionar comprar pão" ou "tarefas".' }]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<any>(null);
  useEffect(() => { loadTasks().then(setTasks); }, []);

  const updateTasks = (t: Task[]) => { setTasks(t); saveTasks(t); };

  const send = async (input = text) => {
    const q = input.trim();
    if (!q || busy) return;
    setText('');
    const history: Msg[] = [...msgs, { role: 'user', content: q }];
    setMsgs(history);
    const l = await local(q, tasks);
    if (l) { updateTasks(l.tasks); return setMsgs([...history, { role: 'assistant', content: l.reply }]); }
    setBusy(true);
    setMsgs([...history, { role: 'assistant', content: '...' }]);
    try {
      const reply = await remote(history.filter((m, i) => i > 0), tasks, updateTasks, (partial) => setMsgs([...history, { role: 'assistant', content: partial }]));
      setMsgs([...history, { role: 'assistant', content: reply }]);
    } catch (e: any) {
      const msg = e?.message === 'unconfigured'
        ? 'O assistente inteligente ainda não está ligado. Defina EXPO_PUBLIC_ASSISTANT_URL com a função em supabase/functions/assistant. Os comandos de tarefas já funcionam.'
        : e?.code === 'rate_limited' ? 'Muitos pedidos seguidos. Tente daqui a pouco.' : 'Não consegui responder agora. Tente de novo.';
      setMsgs([...history, { role: 'assistant', content: msg }]);
    } finally { setBusy(false); }
  };

  const open = tasks.filter((t) => !t.done);
  return (
    <Screen title="Assistente" scroll={false}>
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
        {msgs.map((m, i) => (
          <View key={i} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '86%', backgroundColor: m.role === 'user' ? theme.invert : theme.card, borderRadius: 18, padding: 12, borderWidth: m.role === 'user' ? 0 : 1, borderColor: theme.line }}>
            <T style={{ color: m.role === 'user' ? theme.onInvert : theme.ink }} selectable>{m.content}</T>
          </View>
        ))}
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingTop: 8, gap: 8, borderTopWidth: 1, borderColor: theme.line }}>
        <Chips>
          {['Planear o meu dia', 'tarefas', 'Ideia de jantar rápido', 'Explica-me a inflação'].map((s) => <Chip key={s} label={s} onPress={() => send(s)} />)}
        </Chips>
        <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 12 }}>
          <Field value={text} onChangeText={setText} placeholder="Pergunte ou peça algo" onSubmitEditing={() => send()} returnKeyType="send" style={{ flex: 1 }} />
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
      <T size={12} style={{ color: '#FFFFFF', opacity: 0.85 }} weight="600">Assistente</T>
      <Dot size={24} color="#FFFFFF" style={{ marginTop: 4 }}>{open.length ? `${open.length} tarefas por fazer` : 'Em que posso ajudar?'}</Dot>
    </Card>
  );
}

registerModule({
  id: 'assistant',
  title: 'Assistente',
  glyph: 'A',
  tagline: 'Perguntas, tarefas e o seu dia',
  order: 0,
  screens: { index: AssistantHome },
  HomeCard: AssistantCard,
  search: async (q) => [{ id: 'ask', moduleId: 'assistant', title: `Perguntar: ${q}`, subtitle: 'Assistente', screen: 'index', params: {} }],
  sources: [{ name: 'Modelo de linguagem via Edge Function', url: 'https://supabase.com/docs/guides/functions', licence: 'Chave guardada como segredo no servidor; nunca no código da app' }],
});
