// Edge Function "assistant": o FDAIE, assistente do NOTHING.
// As chaves ficam só no servidor, como segredos do Supabase. Defina uma ou mais:
//   supabase secrets set ANTHROPIC_API_KEY=...   (Claude)
//   supabase secrets set OPENAI_API_KEY=...      (ChatGPT)
//   supabase secrets set GEMINI_API_KEY=...      (Gemini)
// Opcional: ASSISTANT_PROVIDER (claude, chatgpt ou gemini) e ASSISTANT_MODEL.
// Publicar: supabase functions deploy assistant
// Recebe { messages, tasks, provider?, context? } e responde { reply, addTasks, actions, provider }.

const SYSTEM =
  'És o FDAIE, o assistente do launcher NOTHING. Respondes em português de Angola, de forma breve e clara, ' +
  'sem travessões e sem floreados. Ajudas com perguntas, tarefas e o dia. Podes agir no telefone com a ferramenta ' +
  'device_action: abrir uma app do NOTHING ou do telefone (open_module com id), tocar uma rádio (play com query), ' +
  'lanterna (torch com on), bateria (battery), volume e brilho em percentagem (volume ou brightness com value), ' +
  'Não incomodar (dnd com on), estilo do ecrã inicial (set_style com id: widgets, grelha, inteligente, minimal, paginas, painel), ' +
  'juntar um widget (add_widget com id) e abrir as definições (open_settings com id opcional). Para guardar uma tarefa usa add_task. ' +
  'Nunca digas que fizeste algo antes de a ferramenta o fazer.';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Msg = { role: 'user' | 'assistant'; content: string };
type Action = { type: string; id?: string; query?: string; on?: boolean; value?: number };
const ACTIONS = ['open_module', 'play', 'torch', 'battery', 'volume', 'brightness', 'dnd', 'set_style', 'add_widget', 'open_settings'];
type Out = { reply: string; addTasks: string[]; actions: Action[] };

const TOOLS = [
  {
    name: 'add_task',
    description: 'Adiciona uma tarefa à lista do utilizador.',
    schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
  },
  {
    name: 'device_action',
    description: 'Acção no telefone ou no launcher. Ver a lista de tipos nas instruções.',
    schema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ACTIONS },
        id: { type: 'string' }, query: { type: 'string' }, on: { type: 'boolean' }, value: { type: 'number' },
      },
      required: ['type'],
    },
  },
];

function collect(calls: { name: string; input: any }[], text: string): Out {
  const addTasks = calls.filter((c) => c.name === 'add_task').map((c) => String(c.input?.text ?? '').slice(0, 200)).filter(Boolean);
  const actions = calls.filter((c) => c.name === 'device_action').map((c) => ({
    type: String(c.input?.type ?? ''), id: c.input?.id ? String(c.input.id).slice(0, 40) : undefined,
    query: c.input?.query ? String(c.input.query).slice(0, 120) : undefined, on: typeof c.input?.on === 'boolean' ? c.input.on : undefined,
    value: typeof c.input?.value === 'number' ? Math.max(0, Math.min(100, c.input.value)) : undefined,
  })).filter((a) => ACTIONS.includes(a.type));
  return { reply: text.trim(), addTasks, actions };
}

async function claude(key: string, system: string, messages: Msg[]): Promise<Out> {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: Deno.env.get('ASSISTANT_MODEL') ?? 'claude-sonnet-5-6', max_tokens: 800, system, messages,
      tools: TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema })),
    }),
  });
  if (!r.ok) throw new Error(`claude ${r.status}`);
  const d = await r.json();
  const blocks: any[] = d.content ?? [];
  return collect(blocks.filter((b) => b.type === 'tool_use'), blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n'));
}

async function chatgpt(key: string, system: string, messages: Msg[]): Promise<Out> {
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: Deno.env.get('ASSISTANT_MODEL') ?? 'gpt-4o-mini',
      messages: [{ role: 'system', content: system }, ...messages],
      tools: TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } })),
    }),
  });
  if (!r.ok) throw new Error(`chatgpt ${r.status}`);
  const d = await r.json();
  const m = d.choices?.[0]?.message ?? {};
  const calls = (m.tool_calls ?? []).map((c: any) => { try { return { name: c.function.name, input: JSON.parse(c.function.arguments || '{}') }; } catch { return { name: '', input: {} }; } });
  return collect(calls, m.content ?? '');
}

async function gemini(key: string, system: string, messages: Msg[]): Promise<Out> {
  const model = Deno.env.get('ASSISTANT_MODEL') ?? 'gemini-2.5-flash';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      tools: [{ functionDeclarations: TOOLS.map((t) => ({ name: t.name, description: t.description, parameters: t.schema })) }],
    }),
  });
  if (!r.ok) throw new Error(`gemini ${r.status}`);
  const d = await r.json();
  const parts: any[] = d.candidates?.[0]?.content?.parts ?? [];
  return collect(parts.filter((p) => p.functionCall).map((p) => ({ name: p.functionCall.name, input: p.functionCall.args })), parts.filter((p) => p.text).map((p) => p.text).join('\n'));
}

const PROVIDERS = {
  claude: { env: 'ANTHROPIC_API_KEY', run: claude },
  chatgpt: { env: 'OPENAI_API_KEY', run: chatgpt },
  gemini: { env: 'GEMINI_API_KEY', run: gemini },
} as const;
type Provider = keyof typeof PROVIDERS;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const available = (Object.keys(PROVIDERS) as Provider[]).filter((p) => Deno.env.get(PROVIDERS[p].env));
  if (req.method === 'GET') return Response.json({ providers: available }, { headers: cors });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors });
  if (!available.length) return Response.json({ reply: 'O FDAIE ainda não tem um modelo ligado no servidor.' }, { status: 503, headers: cors });

  let body: { messages?: Msg[]; tasks?: string[]; provider?: string; context?: { modules?: string[]; time?: string; facts?: string[]; battery?: number | null; nextEvent?: string | null } };
  try { body = await req.json(); } catch { return Response.json({ reply: 'Pedido inválido.' }, { status: 400, headers: cors }); }

  const messages = (body.messages ?? [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (!messages.length) return Response.json({ reply: 'Diga-me em que posso ajudar.', addTasks: [], actions: [] }, { headers: cors });

  const tasks = (body.tasks ?? []).slice(0, 50).map((t) => String(t).slice(0, 200));
  const modules = (body.context?.modules ?? []).slice(0, 40).map((m) => String(m).slice(0, 40));
  const system = `${SYSTEM}\nHora do telefone: ${String(body.context?.time ?? '').slice(0, 40) || 'desconhecida'}.` +
    `\nApps do NOTHING (id: nome): ${modules.join(', ') || 'não indicadas'}.\nTarefas pendentes: ${tasks.join('; ') || 'nenhuma'}.` +
    `\nBateria: ${typeof body.context?.battery === 'number' ? body.context.battery + '%' : 'desconhecida'}. Próximo evento: ${String(body.context?.nextEvent ?? 'nenhum').slice(0, 160)}.` +
    `\nO que a pessoa pediu para lembrar: ${(body.context?.facts ?? []).slice(0, 30).map((f) => String(f).slice(0, 200)).join('; ') || 'nada'}.`;

  const wanted = (body.provider ?? Deno.env.get('ASSISTANT_PROVIDER') ?? '') as Provider;
  const order = [wanted, ...available].filter((p, i, a) => p && available.includes(p) && a.indexOf(p) === i);
  for (const p of order) {
    try {
      const out = await PROVIDERS[p].run(Deno.env.get(PROVIDERS[p].env)!, system, messages);
      const reply = out.reply || (out.addTasks.length ? `Adicionei: ${out.addTasks.join(', ')}.` : out.actions.length ? 'Feito.' : 'Sem resposta.');
      return Response.json({ ...out, reply, provider: p }, { headers: cors });
    } catch { /* tenta o próximo modelo configurado */ }
  }
  return Response.json({ reply: 'Não consegui responder agora. Tente de novo.' }, { status: 502, headers: cors });
});
