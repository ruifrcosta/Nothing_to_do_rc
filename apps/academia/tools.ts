// Ferramentas do FDAIE na Academia: começar um treino, ver o progresso e ver o plano de hoje. Só lêem o estado no
// telefone ou abrem um ecrã; nenhuma envia nada.
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { foldTrim } from '@nothing/core/texto';
import { lerEstado } from './estado';
import { JOGOS, nomeCompetencia, nomeJogo, nomeNivel, type Jogo } from './logica/tipos';
import { diasSeguidos, nivelDoXp, nivelRecomendado, nomeMestria } from './logica/progresso';
import { plano, resumo } from './logica/treinador';
import { COMPETENCIAS } from './logica/tipos';

const APP = 'academy';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });

const PALAVRAS: [RegExp, Jogo][] = [
  [/compat|vers(ao|oes)|actualiz|upgrade/, 'compat'], [/arquitect|sistema/, 'arq'], [/agente/, 'agentes'], [/explic|feynman/, 'feynman'],
  [/diagnos|bug|erro|gargalo/, 'diag'], [/raciocin|logica|padr|sequenc|matriz|qi/, 'raciocinio'], [/n.?back|memoria/, 'nback'], [/rev(er|isao)/, 'revisao'],
];
const ecraDe = (j: Jogo) => (j === 'arq' || j === 'agentes' || j === 'nback' || j === 'feynman' ? { screen: j, params: {} } : { screen: 'jogar', params: { jogo: j } });

registerTool({
  name: 'academia.treino.comecar',
  app: APP,
  description: 'Abre um jogo da Academia FDAIE no nível certo: compatibilidades, arquitectura, agentes, explicar, diagnóstico, raciocínio, memória ou revisão.',
  params: { jogo: { type: 'string', description: 'Jogo a abrir; sem jogo, o primeiro passo do plano de hoje.', enum: JOGOS.map((j) => j.id) } },
  risk: 'read',
  final: true,
  examples: ['treinar arquitectura', 'quero jogar compatibilidades', 'começar a revisão da academia'],
  match: (t) => {
    const f = foldTrim(t);
    if (!/academia|treinar|treino de|jogar/.test(f)) return null;
    const j = PALAVRAS.find(([re]) => re.test(f))?.[1];
    return j ? { jogo: j } : null;
  },
  run: async (a) => {
    const e = await lerEstado();
    const pedido = JOGOS.find((j) => j.id === a.jogo)?.id;
    const jogo = pedido ?? plano(e, Date.now())[0]?.jogo ?? 'compat';
    const { screen, params } = ecraDe(jogo);
    const nivel = JOGOS.find((j) => j.id === jogo)?.ranking ? nivelRecomendado(e, jogo) : 0;
    return ok(`A abrir ${nomeJogo(jogo)}${nivel ? `, nível ${nomeNivel(nivel)}` : ''}.`, { jogo, nivel, open: { module: APP, screen, params: nivel ? { ...params, nivel } : params } });
  },
});

registerTool({
  name: 'academia.progresso.ver',
  app: APP,
  description: 'Diz o nível, a experiência, os dias seguidos, a mestria por competência e o que está para rever na Academia FDAIE.',
  params: {},
  risk: 'read',
  examples: ['como vou na academia', 'qual é o meu nível na academia'],
  run: async () => {
    const e = await lerEstado();
    const agora = Date.now();
    const n = nivelDoXp(e.xp);
    const s = diasSeguidos(e.dias, agora);
    const mestria = COMPETENCIAS.filter((c) => (e.mestria[c.id]?.n ?? 0) >= 5).map((c) => ({ competencia: c.id, nome: c.nome, nivel: nomeMestria(e.mestria[c.id]), taxa: Math.round(e.mestria[c.id]!.ema * 100) }));
    const txt = `Nível ${n.nivel}: ${resumo(e, agora)}${mestria.length ? ` ${mestria.map((m) => `${m.nome}: ${m.nivel}`).join(', ')}.` : ' Ainda sem competências avaliadas.'}`;
    return ok(txt, { nivel: n.nivel, xp: e.xp, dias: s.dias, mestria, open: { module: APP, screen: 'progresso', params: {} } });
  },
});

registerTool({
  name: 'academia.plano.ver',
  app: APP,
  description: 'Plano de treino de hoje do Treinador FDAIE: revisões em atraso e as competências mais fracas, com o porquê.',
  params: {},
  risk: 'read',
  examples: ['o que devo treinar hoje', 'plano da academia'],
  run: async () => {
    const e = await lerEstado();
    const p = plano(e, Date.now());
    const txt = p.map((x, i) => `${i + 1}. ${nomeJogo(x.jogo)}${x.competencia ? ` (${nomeCompetencia(x.competencia)})` : ''}: ${x.porque}`).join(' ');
    return ok(txt, { passos: p, open: { module: APP, screen: 'index', params: {} } });
  },
});
