// Edge Function "assistant": recebe a conversa da app e responde com um modelo de linguagem.
// A chave fica no servidor:  supabase secrets set ANTHROPIC_API_KEY=...
// Opcional:                   supabase secrets set ASSISTANT_MODEL=...
// Publicar:                   supabase functions deploy assistant
// Responde { reply, addTasks } para a app actualizar a lista de tarefas.

const SYSTEM =
  'És o assistente da app NOTHING. Responde em português de Angola, de forma breve e clara, sem travessões. ' +
  'Ajudas a responder a perguntas, organizar tarefas e planear o dia. Quando o utilizador pedir para guardar ' +
  'uma tarefa, usa a ferramenta add_task.';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Msg = { role: 'user' | 'assistant'; content: string };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors });

  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) return Response.json({ reply: 'O assistente não está configurado no servidor.' }, { status: 500, headers: cors });

  let body: { messages?: Msg[]; tasks?: string[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ reply: 'Pedido inválido.' }, { status: 400, headers: cors });
  }

  const messages = (body.messages ?? [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (!messages.length) return Response.json({ reply: 'Diga-me em que posso ajudar.' }, { headers: cors });

  const tasks = (body.tasks ?? []).slice(0, 50).map((t) => String(t).slice(0, 200));

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: Deno.env.get('ASSISTANT_MODEL') ?? 'claude-sonnet-5-6',
      max_tokens: 800,
      system: `${SYSTEM}\nTarefas pendentes: ${tasks.join('; ') || 'nenhuma'}.`,
      tools: [{
        name: 'add_task',
        description: 'Adiciona uma tarefa à lista do utilizador.',
        input_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
      }],
      messages,
    }),
  });

  if (!res.ok) return Response.json({ reply: 'Não consegui responder agora. Tente de novo.' }, { status: 502, headers: cors });
  const data = await res.json();
  const blocks: any[] = data.content ?? [];
  const reply = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  const addTasks = blocks.filter((b) => b.type === 'tool_use' && b.name === 'add_task').map((b) => String(b.input?.text ?? '').slice(0, 200)).filter(Boolean);
  return Response.json({ reply: reply || (addTasks.length ? `Adicionei: ${addTasks.join(', ')}.` : 'Sem resposta.'), addTasks }, { headers: cors });
});
