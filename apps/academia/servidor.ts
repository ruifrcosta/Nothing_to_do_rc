// Academia: conta, perfil, rankings e rondas oficiais no Neon. Conta do Neon Auth (a mesma das Conversas e da Família);
// perfil e rankings pelo Data API (db/neon/013_academia.sql); rondas validadas pela função academia
// (db/neon/functions/academia). Sem conta ou sem rede, tudo funciona no telefone e as rondas ficam como treino.
import { env } from '@nothing/core/env';
import { ChatError, accessToken, currentUser, refreshSession, type AuthUser } from '@nothing/services/neon';
import { VERSAO_CONTEUDO, type JogoRanking } from './logica/ronda';

export type Perfil = { alcunha: string; publico: boolean; codigo: string };
export type LinhaRanking = { posicao: number; alcunha: string; valor: number; eu: boolean };
export type TipoRanking = 'semana' | 'global' | 'jogo' | 'competencia';
export type RondaOficial = { id: string; semente: string; nivel: number; versao: string; expira: number };

export class AcademiaErro extends Error {
  constructor(message: string, public tipo: 'sem-servidor' | 'offline' | 'sessao' | 'entrada' | 'servidor' | 'versao' = 'servidor') { super(message); }
}

const MENSAGENS: Record<string, string> = {
  bad_nickname: 'A alcunha tem de ter 3 a 20 letras, algarismos, espaços, pontos ou traços baixos.',
  nickname_taken: 'Essa alcunha já está a ser usada. Escolha outra.',
  friend_not_found: 'Não encontrámos ninguém com esse código.',
  too_many_friends: 'Já tem 100 amigos, o máximo.',
  no_profile: 'Escolha primeiro uma alcunha.',
  rate_limited: 'Muitas rondas seguidas. Espere um pouco; pode continuar a treinar sem contar para o ranking.',
  round_used: 'Esta ronda já foi enviada.',
  round_expired: 'A ronda expirou (30 minutos). Ficou guardada como treino.',
  too_fast: 'A ronda terminou depressa demais para contar. Ficou guardada como treino.',
  not_signed_in: 'A sessão terminou. Entre de novo.',
};
/** Códigos do PostgREST quando a migração 013 ainda não foi aplicada. */
const EM_FALTA = new Set(['42P01', '42883', '3F000', 'PGRST202', 'PGRST205']);

const API = env.neonDataApiUrl.replace(/\/+$/, '');
const FUNCAO = env.neonAcademiaUrl.replace(/\/+$/, '');
export const temRankings = () => !!FUNCAO;

function traduzir(e: unknown): AcademiaErro {
  if (e instanceof AcademiaErro) return e;
  if (e instanceof ChatError) {
    if (e.kind === 'offline') return new AcademiaErro('Sem ligação à internet. A Academia continua a funcionar no telefone.', 'offline');
    if (e.kind === 'auth') return new AcademiaErro('A sessão terminou. Entre de novo.', 'sessao');
    return new AcademiaErro(e.message, 'servidor');
  }
  return new AcademiaErro('O servidor não respondeu como esperado. Tente de novo.', 'servidor');
}

async function pedido(url: string, init: { method?: string; body?: unknown }, comToken = true): Promise<any> {
  const correr = async (forcar: boolean) => {
    const h: Record<string, string> = { Accept: 'application/json' };
    if (comToken) h.Authorization = `Bearer ${await accessToken(forcar)}`;
    if (init.body !== undefined) h['Content-Type'] = 'application/json';
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    try { return await fetch(url, { method: init.method ?? 'GET', headers: h, body: init.body === undefined ? undefined : JSON.stringify(init.body), signal: ctrl.signal }); }
    catch { throw new AcademiaErro('Sem ligação à internet. A Academia continua a funcionar no telefone.', 'offline'); }
    finally { clearTimeout(t); }
  };
  try {
    let res = await correr(false);
    if (res.status === 401 && comToken) res = await correr(true);
    let body: any = null;
    try { body = await res.json(); } catch {}
    if (res.ok) return body;
    const codigo = String(body?.error ?? body?.code ?? '');
    const msg = String(body?.message ?? '');
    if (EM_FALTA.has(codigo)) throw new AcademiaErro('O servidor ainda não tem a Academia. Falta aplicar a migração 013.', 'sem-servidor');
    if (codigo === 'old_content') throw new AcademiaErro('Há uma versão nova das perguntas. Actualize a app para a ronda contar para o ranking.', 'versao');
    const chave = MENSAGENS[codigo] ? codigo : Object.keys(MENSAGENS).find((k) => msg.includes(k));
    if (chave) throw new AcademiaErro(MENSAGENS[chave], chave === 'not_signed_in' ? 'sessao' : 'entrada');
    if (res.status === 401) throw new AcademiaErro(MENSAGENS.not_signed_in, 'sessao');
    throw new AcademiaErro('O servidor não respondeu como esperado. Tente de novo.', 'servidor');
  } catch (e) { throw traduzir(e); }
}

const rpc = (nome: string, args: Record<string, unknown> = {}) => pedido(`${API}/rpc/${nome}`, { method: 'POST', body: args });

/** Conta actual do Neon Auth, se houver sessão (sem rede, devolve a que estava em memória). */
export async function conta(): Promise<AuthUser | null> {
  try { return await refreshSession(); } catch { return currentUser(); }
}

export async function lerPerfil(): Promise<Perfil | null> {
  const r = await rpc('academia_perfil');
  const p = Array.isArray(r) ? r[0] : r;
  return p?.alcunha ? { alcunha: String(p.alcunha), publico: p.publico !== false, codigo: String(p.codigo ?? '') } : null;
}

export async function guardarPerfil(alcunha: string, publico: boolean): Promise<Perfil> {
  const a = alcunha.trim();
  if (!/^[A-Za-zÀ-ÿ0-9_. -]{3,20}$/.test(a)) throw new AcademiaErro(MENSAGENS.bad_nickname, 'entrada');
  const r = await rpc('academia_perfil_guardar', { p_alcunha: a, p_publico: publico });
  const p = Array.isArray(r) ? r[0] : r;
  return { alcunha: String(p.alcunha), publico: p.publico !== false, codigo: String(p.codigo ?? '') };
}

export const apagarPerfil = () => rpc('academia_perfil_apagar');
export async function juntarAmigo(codigo: string): Promise<string> {
  const c = codigo.trim().toUpperCase();
  if (!/^[0-9A-F]{8}$/.test(c)) throw new AcademiaErro('O código tem 8 caracteres, letras de A a F e algarismos.', 'entrada');
  return String(await rpc('academia_amigo_juntar', { p_codigo: c }));
}
export const retirarAmigo = (alcunha: string) => rpc('academia_amigo_retirar', { p_alcunha: alcunha });

export async function ranking(tipo: TipoRanking, chave: string | null, amigos: boolean): Promise<LinhaRanking[]> {
  const r = await rpc('academia_ranking', { p_tipo: tipo, p_chave: chave, p_amigos: amigos, p_limite: 50 });
  return (Array.isArray(r) ? r : []).map((x: any) => ({ posicao: Number(x.posicao), alcunha: String(x.alcunha), valor: Number(x.valor), eu: x.eu === true }));
}

export async function pedirRonda(jogo: JogoRanking, nivel: number): Promise<RondaOficial> {
  if (!FUNCAO) throw new AcademiaErro('Os rankings ainda não estão ligados nesta versão.', 'sem-servidor');
  const r = await pedido(`${FUNCAO}/v1/ronda`, { method: 'POST', body: { jogo, nivel, versao: VERSAO_CONTEUDO } });
  if (typeof r?.semente !== 'string' || typeof r?.id !== 'string') throw new AcademiaErro('O servidor não respondeu como esperado. Tente de novo.');
  return { id: r.id, semente: r.semente, nivel: Number(r.nivel), versao: String(r.versao), expira: Number(r.expira) };
}

export type Validado = { pontos: number; nota: number; certas: number; total: number; classificacao: { r: number; rd: number } };
export async function enviarResultado(ronda: string, respostas: unknown): Promise<Validado> {
  return pedido(`${FUNCAO}/v1/resultado`, { method: 'POST', body: { ronda, respostas } });
}
