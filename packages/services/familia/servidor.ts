// Família: pedidos ao Neon (Data API com o JWT da conta das Conversas; esquema em db/neon/012_familia.sql).
// O servidor só recebe envelopes cifrados, o tipo de cada um e os estados de consentimento.
import { env } from '@nothing/core/env';
import { ChatError, accessToken } from '../neon';
import { limparLista } from './consentimento';
import type { Kind } from './carga';
import { FUNCOES, type Consentimento, type EstadoConsentimento, type Funcao, type Membro, type Papel } from './tipos';

const enc = encodeURIComponent;
const CHAVE = /^[A-Za-z0-9+/]{43}=$/;
/** Erros do PostgREST e do Postgres quando a migração ainda não foi aplicada. */
const EM_FALTA = new Set(['42P01', '42703', '42883', 'PGRST200', 'PGRST202', 'PGRST204', 'PGRST205']);

export class FamiliaErro extends Error {
  constructor(message: string, public tipo: 'sem-migracao' | 'offline' | 'sessao' | 'servidor' | 'entrada' = 'servidor', public codigo?: string) { super(message); }
}

const MENSAGENS: Record<string, string> = {
  invite_invalid: 'Este convite já foi usado, expirou ou não é desta família. Peça um novo.',
  family_full: 'Esta família já tem 12 pessoas.',
  too_many_families: 'Já organiza 3 famílias, o máximo.',
  too_many_invites: 'Há demasiados convites por usar. Espere que expirem ou use um deles.',
  no_profile: 'Escolha primeiro o seu nome.',
  no_consent: 'Esta partilha não está aceite neste telefone.',
  not_allowed: 'O seu papel na família não permite isto.',
  not_member: 'Já não pertence a esta família.',
  feature_not_for_adults: 'Esta função é só para crianças.',
  pause_too_long: 'A pausa pode durar no máximo 7 dias.',
  rate_limited: 'Demasiados envios seguidos. A app tenta de novo daqui a pouco.',
};

/** Converte os erros da camada de rede em mensagens da Família. */
export function traduzir(e: unknown): FamiliaErro {
  if (e instanceof FamiliaErro) return e;
  if (e instanceof ChatError) {
    if (e.kind === 'offline') return new FamiliaErro('Sem ligação à internet. A Família tenta de novo quando a ligação voltar.', 'offline');
    if (e.kind === 'auth') return new FamiliaErro('A sessão terminou. Entre de novo.', 'sessao');
    if (e.code && EM_FALTA.has(e.code)) return new FamiliaErro('O servidor ainda não tem a Família. Falta aplicar a migração 012.', 'sem-migracao', e.code);
    const m = MENSAGENS[e.code ?? ''] ?? Object.entries(MENSAGENS).find(([k]) => e.message.includes(k))?.[1];
    if (m) return new FamiliaErro(m, 'entrada', e.code);
    return new FamiliaErro(e.message || 'O servidor não respondeu como esperado. Tente de novo.', 'servidor', e.code);
  }
  return new FamiliaErro('Algo correu mal. Tente de novo.', 'servidor');
}

async function chamar<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) { throw traduzir(e); }
}

const API = env.neonDataApiUrl.replace(/\/+$/, '');

/**
 * Pedido ao Data API com o JWT da conta. Próprio da Família (e não o api() das Conversas) para ler o nome do erro
 * levantado pelas funções da migração 012 (por exemplo invite_invalid) e mostrar uma frase clara.
 */
async function api<T = any>(path: string, init: { method?: string; body?: unknown; prefer?: string } = {}): Promise<T> {
  const correr = async (forcar: boolean) => {
    const headers: Record<string, string> = { Authorization: `Bearer ${await accessToken(forcar)}`, Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (init.prefer) headers.Prefer = init.prefer;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      return await fetch(`${API}${path}`, { method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body), signal: ctrl.signal });
    } catch { throw new FamiliaErro('Sem ligação à internet. A Família tenta de novo quando a ligação voltar.', 'offline'); }
    finally { clearTimeout(timer); }
  };
  let res = await correr(false);
  if (res.status === 401) res = await correr(true);
  if (!res.ok) {
    let body: any = null;
    try { body = await res.json(); } catch {}
    const msg = String(body?.message ?? '');
    const code = String(body?.code ?? '');
    if (EM_FALTA.has(code)) throw new FamiliaErro('O servidor ainda não tem a Família. Falta aplicar a migração 012.', 'sem-migracao', code);
    if (MENSAGENS[msg]) throw new FamiliaErro(MENSAGENS[msg], 'entrada', msg);
    if (res.status === 401) throw new FamiliaErro('A sessão terminou. Entre de novo.', 'sessao', code);
    if (code === '42501' || res.status === 403) throw new FamiliaErro('Não tem acesso a esta família.', 'entrada', code);
    throw new FamiliaErro('O servidor da Família não respondeu como esperado. Tente de novo dentro de momentos.', 'servidor', code);
  }
  if (res.status === 204) return null as T;
  const text = await res.text();
  if (!text) return null as T;
  try { return JSON.parse(text) as T; } catch { return null as T; }
}

const rpc = <T = any>(nome: string, args: Record<string, unknown> = {}) => api<T>(`/rpc/${nome}`, { method: 'POST', body: args });

// ---------------------------------------------------------------- famílias e membros

export type FamiliaServidor = { id: string; papel: Papel; entrouEm: number; retencao: number };

/** Famílias em que estou activo. */
export const minhasFamilias = (userId: string) => chamar(async () => {
  const rows = (await api<any[]>(`/family_members?user_id=eq.${enc(userId)}&status=eq.activo&select=family_id,role,joined_at,families(retention_days)`)) ?? [];
  return rows.map((r): FamiliaServidor => ({ id: r.family_id, papel: r.role, entrouEm: Date.parse(r.joined_at) || 0, retencao: Number(r.families?.retention_days) || 7 }));
});

export const membros = (fid: string) => chamar(async () => {
  const rows = (await api<any[]>(`/family_members?family_id=eq.${enc(fid)}&select=user_id,role,status,joined_at,public_key,profiles(display_name)`)) ?? [];
  return rows.map((r): Membro => ({
    userId: r.user_id, nome: String(r.profiles?.display_name ?? 'Sem nome'), papel: r.role, activo: r.status === 'activo', entrouEm: Date.parse(r.joined_at) || 0,
    chave: typeof r.public_key === 'string' && CHAVE.test(r.public_key) ? r.public_key : null,
  }));
});

export const criarFamilia = () => chamar(async () => {
  const id = await rpc<string>('family_create');
  if (typeof id !== 'string') throw new FamiliaErro('O servidor não criou a família. Tente de novo.');
  return id;
});

export const guardarConvite = (fid: string, resumo: string, papel: 'adulto' | 'crianca', minutos: number) =>
  chamar(() => rpc<string>('family_invite_create', { p_family: fid, p_token_hash: resumo, p_role: papel, p_minutes: Math.round(minutos) }));

export const entrar = (fid: string, segredo: string) => chamar(async () => {
  const papel = await rpc<string>('family_join', { p_family: fid, p_token: segredo });
  return (papel === 'adulto' || papel === 'crianca' || papel === 'organizador' ? papel : 'adulto') as Papel;
});

export const sair = (fid: string) => chamar(() => rpc('family_leave', { p_family: fid }));
export const retirarMembro = (fid: string, userId: string) => chamar(() => rpc('family_remove_member', { p_family: fid, p_user: userId }));
export const definirRetencao = (fid: string, dias: number) => chamar(() => rpc('family_set_retention', { p_family: fid, p_days: Math.round(dias) }));

/** Garante o perfil (o mesmo das Conversas). */
export const garantirPerfil = (nome: string) => chamar(() => rpc<{ id: string; display_name: string }>('ensure_profile', { p_display_name: nome.trim().slice(0, 40), p_colour: null }));
export const lerPerfil = (userId: string) => chamar(async () => ((await api<any[]>(`/profiles?id=eq.${enc(userId)}&select=id,display_name`)) ?? [])[0] ?? null);

// ---------------------------------------------------------------- consentimentos

/** Consentimentos de todos os membros, por conta. */
export const consentimentos = (fid: string) => chamar(async () => {
  const rows = (await api<any[]>(`/family_consents?family_id=eq.${enc(fid)}&select=user_id,feature,state,paused_until,updated_at`)) ?? [];
  const por: Record<string, Consentimento[]> = {};
  for (const r of rows) {
    if (!FUNCOES.includes(r.feature)) continue;
    (por[r.user_id] ??= []).push({ funcao: r.feature as Funcao, estado: r.state as EstadoConsentimento, em: Date.parse(r.updated_at) || 0, ate: r.paused_until ? Date.parse(r.paused_until) : null });
  }
  for (const k of Object.keys(por)) por[k] = limparLista(por[k]);
  return por;
});

export const definirConsentimento = (fid: string, funcao: Funcao, estado: Exclude<EstadoConsentimento, 'pedido' | 'terminado'>, ate: number | null) =>
  chamar(() => rpc('family_set_consent', { p_family: fid, p_feature: funcao, p_state: estado, p_until: estado === 'pausado' && ate ? new Date(ate).toISOString() : null }));

// ---------------------------------------------------------------- chaves e envelopes


/** Publica a chave pública da Família desta conta em todas as famílias onde está activa. */
export const publicarChave = (chave: string) => chamar(() => rpc('family_publish_key', { p_key: chave }));

export type Item = { id: number; sender_id: string; kind: Kind; ct: string; created_at: string };

export const enviarItem = (fid: string, kind: Kind, ct: string) => chamar(() => api('/family_items', { method: 'POST', body: { family_id: fid, kind, ct }, prefer: 'return=minimal' }));

/** Envelopes depois do cursor, por ordem. */
export const itens = (fid: string, depois: number, limite = 200) => chamar(async () =>
  ((await api<Item[]>(`/family_items?family_id=eq.${enc(fid)}&id=gt.${Math.max(0, Math.floor(depois))}&order=id.asc&limit=${limite}&select=id,sender_id,kind,ct,created_at`)) ?? []));
