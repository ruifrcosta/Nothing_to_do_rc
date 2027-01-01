/// <reference types="jest" />
// Função academia da Neon (db/neon/functions/academia/handler.ts): o servidor emite a semente, recria a ronda com o
// mesmo código do telefone e recalcula a pontuação. Base de dados e identidade falsas, em memória.
import { handle, VALIDADE_MS, type Db, type Deps, type RondaGuardada } from '../db/neon/functions/academia/handler';
import { criarRonda, pontuar, VERSAO_CONTEUDO } from '@nothing/app-academia/logica/ronda';
import type { Classificacao } from '@nothing/app-academia/logica/glicko2';
import { montagemDe } from '@nothing/app-academia/logica/arquitectura';

function montar() {
  let agora = 1_800_000_000_000;
  let n = 0;
  const rondas = new Map<string, RondaGuardada>();
  const classif = new Map<string, Classificacao>();
  const gravados: { user: string; pontos: number }[] = [];
  const perfis = new Set(['u1', 'u2']);
  let limite = false;
  const db: Db = {
    emitir: async (u, jogo, nivel, semente, versao) => {
      if (!perfis.has(u)) return 'sem-perfil';
      if (limite) return 'limite';
      const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
      const r = { id, userId: u, jogo, nivel, semente, versao, emitida: agora, usada: false };
      rondas.set(id, r);
      return r;
    },
    ler: async (u, id) => { const r = rondas.get(id); return r && r.userId === u ? { ...r } : null; },
    classificacao: async (u, j) => classif.get(`${u}:${j}`) ?? null,
    gravar: async (u, g, res, c) => {
      const r = rondas.get(g.id)!;
      if (r.usada) return false;
      r.usada = true;
      classif.set(`${u}:${g.jogo}`, c);
      gravados.push({ user: u, pontos: res.pontos });
      return true;
    },
  };
  const deps: Deps = { db, quem: async (a) => (a === 'Bearer t1' ? 'u1' : a === 'Bearer t2' ? 'u2' : a === 'Bearer t3' ? 'u3' : null), semente: () => 'a'.repeat(32), agora: () => agora };
  const post = (path: string, body: unknown, auth = 'Bearer t1') => handle({ method: 'POST', path, authorization: auth, body: JSON.stringify(body) }, deps);
  return { deps, post, avancar: (ms: number) => { agora += ms; }, gravados, classif, setLimite: (v: boolean) => { limite = v; } };
}

describe('função academia', () => {
  it('saúde e métodos', async () => {
    const m = montar();
    expect((await handle({ method: 'GET', path: '/saude' }, m.deps)).body).toEqual({ ok: true, versao: VERSAO_CONTEUDO });
    expect((await handle({ method: 'GET', path: '/v1/ronda' }, m.deps)).status).toBe(405);
    expect((await handle({ method: 'POST', path: '/outra', authorization: 'Bearer t1', body: '{}' }, m.deps)).status).toBe(404);
  });

  it('sem sessão, sem perfil, jogo errado, versão antiga e limite', async () => {
    const m = montar();
    expect((await m.post('/v1/ronda', { jogo: 'compat', nivel: 2, versao: VERSAO_CONTEUDO }, 'Bearer mau')).status).toBe(401);
    expect((await m.post('/v1/ronda', { jogo: 'compat', nivel: 2, versao: VERSAO_CONTEUDO }, 'Bearer t3')).status).toBe(409);
    expect((await m.post('/v1/ronda', { jogo: 'feynman', nivel: 2, versao: VERSAO_CONTEUDO })).status).toBe(400);
    expect((await m.post('/v1/ronda', { jogo: 'compat', nivel: 2, versao: 'velha' })).status).toBe(409);
    m.setLimite(true);
    expect((await m.post('/v1/ronda', { jogo: 'compat', nivel: 2, versao: VERSAO_CONTEUDO })).status).toBe(429);
    expect((await handle({ method: 'POST', path: '/v1/ronda', authorization: 'Bearer t1', body: 'x'.repeat(40_000) }, m.deps)).status).toBe(400);
  });

  it('a pontuação do servidor é a do telefone, com as mesmas respostas', async () => {
    const m = montar();
    const e = await m.post('/v1/ronda', { jogo: 'compat', nivel: 3, versao: VERSAO_CONTEUDO });
    expect(e.status).toBe(200);
    const { id, semente, nivel } = e.body as any;
    const local = criarRonda('compat', semente, nivel);
    if (!('perguntas' in local)) throw new Error();
    const respostas = local.perguntas.map((p, i) => (i % 3 === 0 ? 0 : p.certa));
    m.avancar(40_000);
    const r = await m.post('/v1/resultado', { ronda: id, respostas, pontos: 999999 });
    expect(r.status).toBe(200);
    expect((r.body as any).pontos).toBe(pontuar(local, respostas).pontos);
    expect(m.gravados).toHaveLength(1);
    expect(m.classif.get('u1:compat')).toBeDefined();
  });

  it('recusa ronda de outra pessoa, repetida, expirada ou rápida demais', async () => {
    const m = montar();
    const { id } = (await m.post('/v1/ronda', { jogo: 'raciocinio', nivel: 2, versao: VERSAO_CONTEUDO })).body as any;
    expect((await m.post('/v1/resultado', { ronda: id, respostas: [] })).status).toBe(422);
    m.avancar(30_000);
    expect((await m.post('/v1/resultado', { ronda: id, respostas: [] }, 'Bearer t2')).status).toBe(404);
    expect((await m.post('/v1/resultado', { ronda: id, respostas: [] })).status).toBe(200);
    expect((await m.post('/v1/resultado', { ronda: id, respostas: [] })).status).toBe(409);
    const b = (await m.post('/v1/ronda', { jogo: 'arq', nivel: 2, versao: VERSAO_CONTEUDO })).body as any;
    m.avancar(VALIDADE_MS + 1000);
    expect((await m.post('/v1/resultado', { ronda: b.id, respostas: {} })).status).toBe(410);
    expect((await m.post('/v1/resultado', { ronda: 'nao-e-uuid', respostas: {} })).status).toBe(400);
  });

  it('arquitectura: a referência dá a nota máxima também no servidor', async () => {
    const m = montar();
    const { id, semente, nivel } = (await m.post('/v1/ronda', { jogo: 'arq', nivel: 3, versao: VERSAO_CONTEUDO })).body as any;
    const local = criarRonda('arq', semente, nivel);
    if (local.jogo !== 'arq') throw new Error();
    m.avancar(60_000);
    const r = await m.post('/v1/resultado', { ronda: id, respostas: montagemDe(local.cenario.referencia) });
    expect((r.body as any).nota).toBeGreaterThanOrEqual(90);
  });
});
