// Ferramentas do FDAIE na Família. Ler só mostra o que cada pessoa aceitou partilhar; enviar chega a outras pessoas
// (risco 'external'), por isso o agente pede sempre confirmação antes.
import { foldTrim as fold } from '@nothing/core/texto';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { lugaresActivos } from '@nothing/services/familia/carga';
import { activa } from '@nothing/services/familia/consentimento';
import { activaPara, arrancar, checkin, familiaActual, lerEstado, meusConsentimentos, pedirLocalizacao } from '@nothing/services/familia/familia';
import { distanciaM, lugarAtual, textoDistancia } from '@nothing/services/familia/geo';
import { textoMinutos } from '@nothing/services/familia/tempo';
import { NOME_FUNCAO, type Membro } from '@nothing/services/familia/tipos';
import { haQuanto } from './comum';

const APP = 'family';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string, data?: unknown): ToolResult => ({ ok: false, text, ...(data !== undefined ? { data } : {}) });
const SEM = 'Ainda não pertence a nenhuma família. Abra a app Família para criar uma ou entrar com um convite.';

async function membro(nome: unknown): Promise<{ m?: Membro; erro?: string }> {
  await arrancar();
  const f = familiaActual();
  if (!f) return { erro: SEM };
  const q = fold(String(nome ?? ''));
  if (!q) return { erro: 'Diga o nome da pessoa.' };
  const outros = f.membros.filter((m) => m.activo && m.userId !== lerEstado().conta?.id);
  const exactos = outros.filter((m) => fold(m.nome) === q);
  const parciais = exactos.length ? exactos : outros.filter((m) => fold(m.nome).includes(q) || q.includes(fold(m.nome)));
  if (!parciais.length) return { erro: `Não há ninguém chamado "${nome}" na família.` };
  if (parciais.length > 1) return { erro: `Há várias pessoas com "${nome}": ${parciais.map((m) => m.nome).join(', ')}. Diga qual.` };
  return { m: parciais[0] };
}

registerTool({
  name: 'familia.localizacao.ver',
  app: APP,
  description: 'Diz onde está um membro da família, só se essa pessoa partilha a localização. Indica o lugar combinado, a distância e há quanto tempo.',
  params: { nome: { type: 'string', description: 'Nome do membro, por exemplo "Rita".', required: true } },
  risk: 'read',
  untrusted: true,
  examples: ['onde está a Rita', 'onde anda o meu filho'],
  run: async (a) => {
    const { m, erro } = await membro(a.nome);
    if (!m) return fail(erro!);
    const f = familiaActual()!;
    const st = lerEstado();
    const d = st.dados[f.id];
    const l = d?.ultimas[m.userId];
    if (!l) return ok(activaPara(f.id, m.userId, 'localizacao') ? `${m.nome} partilha a localização, mas ainda não chegou nenhuma posição.` : `${m.nome} não partilha a localização.`, { open: { module: APP, screen: 'membro', params: { id: m.userId } } });
    const g = d ? lugarAtual(l, lugaresActivos(d)) : null;
    const eu = st.conta ? d?.ultimas[st.conta.id] : undefined;
    const onde = g ? `está em ${g.nome}` : eu ? `está a ${textoDistancia(distanciaM(eu, l))} de si` : 'tem a localização partilhada';
    return ok(`${m.nome} ${onde} (actualizado ${haQuanto(l.t)}).`, { lugar: g?.nome ?? null, lat: l.lat, lon: l.lon, quando: l.t, open: { module: APP, screen: 'membro', params: { id: m.userId } } });
  },
});

registerTool({
  name: 'familia.tempo.ver',
  app: APP,
  description: 'Tempo de ecrã de hoje de uma criança da família, por app, só se ela partilha o tempo de ecrã.',
  params: { nome: { type: 'string', description: 'Nome da criança.', required: true } },
  risk: 'read',
  examples: ['quanto tempo de ecrã teve o Tomás hoje'],
  run: async (a) => {
    const { m, erro } = await membro(a.nome);
    if (!m) return fail(erro!);
    if (m.papel !== 'crianca') return fail('O tempo de ecrã só existe para crianças da família.');
    const f = familiaActual()!;
    const u = lerEstado().dados[f.id]?.uso[m.userId];
    if (!u) return ok(activaPara(f.id, m.userId, 'uso') ? `${m.nome} partilha o tempo de ecrã, mas ainda não chegou o resumo de hoje.` : `${m.nome} não partilha o tempo de ecrã.`);
    const total = u.apps.reduce((n, x) => n + x.min, 0);
    return ok(`${m.nome}: ${textoMinutos(total * 60_000)} hoje. ${u.apps.slice(0, 3).map((x) => `${x.nome} ${textoMinutos(x.min * 60_000)}`).join(', ')}.`, { total, apps: u.apps.slice(0, 10), open: { module: APP, screen: 'membro', params: { id: m.userId } } });
  },
});

registerTool({
  name: 'familia.resumo.ver',
  app: APP,
  description: 'Resumo da família: quem está, o que eu partilho e pedidos à espera.',
  params: {},
  risk: 'read',
  examples: ['como está a família', 'o que estou a partilhar com a família'],
  run: async () => {
    await arrancar();
    const f = familiaActual();
    if (!f) return fail(SEM);
    const st = lerEstado();
    const meus = meusConsentimentos(f.id).filter((c) => activa([c], c.funcao));
    const pedidos = (st.dados[f.id]?.pedidos ?? []).filter((p) => p.aprovado === null && p.de !== st.conta?.id).length;
    const nomes = f.membros.filter((m) => m.activo).map((m) => m.nome);
    return ok(`${st.dados[f.id]?.nome ?? 'Família'}: ${nomes.join(', ')}. Partilho: ${meus.length ? meus.map((c) => NOME_FUNCAO[c.funcao].toLowerCase()).join(', ') : 'nada'}.${pedidos ? ` ${pedidos} pedidos à espera.` : ''}`, { membros: nomes, partilho: meus.map((c) => c.funcao), pedidos, open: { module: APP, screen: 'index' } });
  },
});

registerTool({
  name: 'familia.checkin.enviar',
  app: APP,
  description: 'Envia um "cheguei bem" à família, com uma mensagem curta opcional. Chega a outras pessoas: pede confirmação antes.',
  params: { mensagem: { type: 'string', description: 'Mensagem curta, por exemplo "Cheguei à escola".' } },
  risk: 'external',
  examples: ['diz à família que cheguei bem'],
  confirmText: (a) => `Enviar à família: "${String(a.mensagem ?? '').trim() || 'Cheguei bem'}"`,
  run: async (a) => {
    await arrancar();
    const f = familiaActual();
    if (!f) return fail(SEM);
    try {
      await checkin(f.id, String(a.mensagem ?? ''), false);
      return ok('Enviado à família.');
    } catch (e) { return fail(`${e instanceof Error ? e.message : 'Não foi enviado.'} Nada foi enviado.`); }
  },
});

registerTool({
  name: 'familia.pedido.enviar',
  app: APP,
  description: 'Pede a um membro a localização actual. Só funciona se essa pessoa partilha a localização; o telefone dela responde sozinho. Pede confirmação antes.',
  params: { nome: { type: 'string', description: 'Nome do membro.', required: true } },
  risk: 'external',
  confirmText: (a) => `Pedir a localização actual a ${String(a.nome ?? '')}`,
  run: async (a) => {
    const { m, erro } = await membro(a.nome);
    if (!m) return fail(erro!);
    const f = familiaActual()!;
    if (!activaPara(f.id, m.userId, 'localizacao')) return fail(`${m.nome} não partilha a localização. Pode pedir-lhe na app Família; a pessoa decide.`);
    try {
      await pedirLocalizacao(f.id, m.userId);
      return ok(`Pedido enviado a ${m.nome}. A posição aparece quando o telefone desse membro responder.`, { open: { module: APP, screen: 'membro', params: { id: m.userId } } });
    } catch (e) { return fail(`${e instanceof Error ? e.message : 'Não foi enviado.'} Nada foi enviado.`); }
  },
});
