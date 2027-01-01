// Lógica da função academia, sem dependências da plataforma: recebe o pedido já lido e as dependências (quem é a
// pessoa, a base de dados, a semente) e devolve { status, body, headers }. Testada em __tests__/academia-funcao.test.ts.
//
// O servidor é quem manda na pontuação: emite a semente de cada ronda, guarda quando a emitiu, recria a ronda com o
// mesmo código do telefone (apps/academia/logica) e recalcula os pontos a partir das respostas. Recusa rondas de
// outra pessoa, já usadas, expiradas, de outra versão dos pacotes ou terminadas depressa demais.
import { actualizar, INICIAL, type Classificacao } from '../../../../apps/academia/logica/glicko2';
import { criarRonda, duracaoMinima, JOGOS_COM_RONDA, nivelValido, pontuar, VERSAO_CONTEUDO, type JogoRanking, type Resultado } from '../../../../apps/academia/logica/ronda';

export type Req = { method: string; path: string; authorization?: string; body?: string };
export type Res = { status: number; body: unknown; headers: Record<string, string> };

export type RondaGuardada = { id: string; userId: string; jogo: JogoRanking; nivel: number; semente: string; versao: string; emitida: number; usada: boolean };
export type Db = {
  /** Cria a ronda e devolve-a, ou 'limite' se a pessoa passou o limite de rondas por hora ou por dia. */
  emitir: (userId: string, jogo: JogoRanking, nivel: number, semente: string, versao: string) => Promise<RondaGuardada | 'limite' | 'sem-perfil'>;
  ler: (userId: string, id: string) => Promise<RondaGuardada | null>;
  classificacao: (userId: string, jogo: JogoRanking) => Promise<Classificacao | null>;
  /** Marca a ronda como usada e grava o resultado numa só transacção; false se alguém a usou entretanto. */
  gravar: (userId: string, ronda: RondaGuardada, r: Resultado, c: Classificacao) => Promise<boolean>;
};
export type Deps = { db: Db; quem: (authorization: string | undefined) => Promise<string | null>; semente: () => string; agora?: () => number };

export const VALIDADE_MS = 30 * 60_000;
export const MAX_CORPO = 32 * 1024;
const BASE = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type' };
const json = (status: number, body: unknown): Res => ({ status, body, headers: BASE });
const erro = (status: number, code: string) => json(status, { error: code });

function lerCorpo(b: string | undefined): Record<string, unknown> | null {
  if (!b || b.length > MAX_CORPO) return null;
  try { const v = JSON.parse(b); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
}

export async function handle(req: Req, deps: Deps): Promise<Res> {
  const agora = deps.agora?.() ?? Date.now();
  if (req.method === 'OPTIONS') return { status: 204, body: null, headers: BASE };
  if (req.method === 'GET' && req.path === '/saude') return json(200, { ok: true, versao: VERSAO_CONTEUDO });
  if (req.method !== 'POST') return erro(405, 'method_not_allowed');
  if (req.path !== '/v1/ronda' && req.path !== '/v1/resultado') return erro(404, 'not_found');

  let userId: string | null = null;
  try { userId = await deps.quem(req.authorization); } catch { userId = null; }
  if (!userId) return erro(401, 'not_signed_in');
  const corpo = lerCorpo(req.body);
  if (!corpo) return erro(400, 'bad_body');

  if (req.path === '/v1/ronda') {
    const jogo = corpo.jogo as JogoRanking;
    if (!JOGOS_COM_RONDA.includes(jogo)) return erro(400, 'bad_game');
    if (corpo.versao !== VERSAO_CONTEUDO) return json(409, { error: 'old_content', versao: VERSAO_CONTEUDO });
    const nivel = nivelValido(corpo.nivel);
    const r = await deps.db.emitir(userId, jogo, nivel, deps.semente(), VERSAO_CONTEUDO);
    if (r === 'limite') return erro(429, 'rate_limited');
    if (r === 'sem-perfil') return erro(409, 'no_profile');
    return json(200, { id: r.id, jogo: r.jogo, nivel: r.nivel, semente: r.semente, versao: r.versao, expira: r.emitida + VALIDADE_MS });
  }

  const id = typeof corpo.ronda === 'string' && /^[0-9a-f-]{36}$/.test(corpo.ronda) ? corpo.ronda : null;
  if (!id) return erro(400, 'bad_round');
  const g = await deps.db.ler(userId, id);
  if (!g) return erro(404, 'round_not_found');
  if (g.usada) return erro(409, 'round_used');
  if (agora - g.emitida > VALIDADE_MS) return erro(410, 'round_expired');
  if (g.versao !== VERSAO_CONTEUDO) return json(409, { error: 'old_content', versao: VERSAO_CONTEUDO });
  const ronda = criarRonda(g.jogo, g.semente, g.nivel);
  if ((agora - g.emitida) / 1000 < duracaoMinima(ronda)) return erro(422, 'too_fast');
  const res = pontuar(ronda, corpo.respostas);
  const antes = (await deps.db.classificacao(userId, g.jogo)) ?? INICIAL;
  const depois = actualizar(antes, res.partidas);
  const ok = await deps.db.gravar(userId, g, res, depois);
  if (!ok) return erro(409, 'round_used');
  return json(200, { pontos: res.pontos, nota: res.nota, certas: res.certas, total: res.total, classificacao: { r: Math.round(depois.r), rd: Math.round(depois.rd) } });
}
