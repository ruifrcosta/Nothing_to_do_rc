// Ligação das Conversas ao Neon, sem SDK: Neon Auth (Better Auth gerido) por HTTP e Data API
// (compatível com PostgREST) com o JWT da pessoa. Nenhuma palavra-passe da base de dados chega ao
// telefone: o Data API só aceita pedidos com o JWT e as políticas de RLS decidem o que cada um vê.
//
// Sessão: o Neon Auth devolve um cookie de sessão. Em Android o fetch do React Native guarda e
// reenvia esse cookie no armazenamento de cookies do sistema. Se o servidor devolver também um
// token de portador (cabeçalho set-auth-token), guardamo-lo e enviamo-lo em Authorization.
// O JWT dura 15 minutos: vem no cabeçalho set-auth-jwt de GET /get-session, ou de GET /token.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { env } from '@nothing/core/env';

const AUTH = env.neonAuthUrl.replace(/\/+$/, '');
const API = env.neonDataApiUrl.replace(/\/+$/, '');
// O Neon Auth aceita pedidos de origens de confiança; localhost está aprovado por omissão.
const ORIGIN = 'https://localhost';
const BEARER_KEY = 'nothing:chat:bearer';
const TIMEOUT = 15000;

export type AuthUser = { id: string; email: string; name: string };

export class ChatError extends Error {
  constructor(message: string, public kind: 'offline' | 'auth' | 'server' | 'input' = 'server', public code?: string) {
    super(message);
  }
}

export const OFFLINE_TEXT = 'Sem ligação à internet. As mensagens ficam guardadas e pode tentar de novo quando a ligação voltar.';

let bearer: string | null | undefined;
let jwt: { token: string; exp: number } | null = null;
let user: AuthUser | null = null;

async function getBearer() {
  if (bearer === undefined) {
    try { bearer = await AsyncStorage.getItem(BEARER_KEY); } catch { bearer = null; }
  }
  return bearer;
}
async function setBearer(v: string | null) {
  bearer = v;
  try { if (v) await AsyncStorage.setItem(BEARER_KEY, v); else await AsyncStorage.removeItem(BEARER_KEY); } catch {}
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, credentials: 'include' });
  } catch {
    throw new ChatError(OFFLINE_TEXT, 'offline');
  } finally {
    clearTimeout(timer);
  }
}

async function authHeaders(json = true): Promise<Record<string, string>> {
  const h: Record<string, string> = { Origin: ORIGIN, Accept: 'application/json' };
  if (json) h['Content-Type'] = 'application/json';
  const b = await getBearer();
  if (b) h.Authorization = `Bearer ${b}`;
  return h;
}

const AUTH_ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'Email ou palavra-passe errados. Confirme e tente de novo.',
  INVALID_EMAIL: 'Esse email não parece válido. Confirme e tente de novo.',
  INVALID_PASSWORD: 'Email ou palavra-passe errados. Confirme e tente de novo.',
  USER_ALREADY_EXISTS: 'Já existe uma conta com esse email. Entre com a palavra-passe ou com um código por email.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Já existe uma conta com esse email. Entre com a palavra-passe ou com um código por email.',
  PASSWORD_TOO_SHORT: 'A palavra-passe é curta demais. Use pelo menos 8 caracteres.',
  PASSWORD_TOO_LONG: 'A palavra-passe é longa demais. Use no máximo 128 caracteres.',
  EMAIL_NOT_VERIFIED: 'O email ainda não foi confirmado. Entre com um código por email.',
  INVALID_OTP: 'O código não está certo. Confirme o código do email e tente de novo.',
  OTP_EXPIRED: 'O código expirou. Peça um código novo.',
  TOO_MANY_ATTEMPTS: 'Demasiadas tentativas. Peça um código novo.',
};

async function authFail(res: Response): Promise<never> {
  let body: any = null;
  try { body = await res.json(); } catch {}
  const code = String(body?.code ?? '');
  if (AUTH_ERRORS[code]) throw new ChatError(AUTH_ERRORS[code], 'input', code);
  if (res.status === 429) throw new ChatError('Demasiados pedidos seguidos. Espere um minuto e tente de novo.', 'server', 'rate');
  if (res.status === 401) throw new ChatError('Email ou palavra-passe errados. Confirme e tente de novo.', 'input', code);
  if (res.status === 403) throw new ChatError('O servidor recusou o pedido desta app. Tente de novo mais tarde.', 'server', code);
  throw new ChatError('O serviço de contas não respondeu como esperado. Tente de novo dentro de momentos.', 'server', code);
}

const toUser = (u: any): AuthUser | null => (u?.id ? { id: String(u.id), email: String(u.email ?? ''), name: String(u.name ?? '') } : null);

/** Guarda o que o Neon Auth devolve depois de entrar ou criar conta. */
async function adopt(res: Response): Promise<AuthUser> {
  const b = res.headers.get('set-auth-token');
  if (b) await setBearer(b);
  const j = res.headers.get('set-auth-jwt');
  if (j) jwt = { token: j, exp: expOf(j) };
  let body: any = null;
  try { body = await res.json(); } catch {}
  const u = toUser(body?.user);
  if (u) user = u;
  // Confirma que a sessão ficou activa e obtém o JWT para o Data API.
  const s = await refreshSession();
  if (!s) throw new ChatError('Entrou, mas a sessão não ficou guardada neste telefone. Tente de novo.', 'auth');
  return s;
}

export async function signUp(name: string, email: string, password: string) {
  const res = await request(`${AUTH}/sign-up/email`, { method: 'POST', headers: await authHeaders(), body: JSON.stringify({ name, email: email.trim().toLowerCase(), password }) });
  if (!res.ok) await authFail(res);
  return adopt(res);
}

export async function signIn(email: string, password: string) {
  const res = await request(`${AUTH}/sign-in/email`, { method: 'POST', headers: await authHeaders(), body: JSON.stringify({ email: email.trim().toLowerCase(), password }) });
  if (!res.ok) await authFail(res);
  return adopt(res);
}

/** Pede um código de entrada por email (válido poucos minutos). */
export async function sendEmailCode(email: string) {
  const res = await request(`${AUTH}/email-otp/send-verification-otp`, { method: 'POST', headers: await authHeaders(), body: JSON.stringify({ email: email.trim().toLowerCase(), type: 'sign-in' }) });
  if (!res.ok) await authFail(res);
}

export async function signInWithCode(email: string, otp: string) {
  const res = await request(`${AUTH}/sign-in/email-otp`, { method: 'POST', headers: await authHeaders(), body: JSON.stringify({ email: email.trim().toLowerCase(), otp: otp.trim() }) });
  if (!res.ok) await authFail(res);
  return adopt(res);
}

export async function signOut() {
  try { await request(`${AUTH}/sign-out`, { method: 'POST', headers: await authHeaders(), body: '{}' }); } catch {}
  jwt = null;
  user = null;
  await setBearer(null);
}

function expOf(token: string): number {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = part + '='.repeat((4 - (part.length % 4)) % 4);
    const json = typeof atob === 'function' ? atob(pad) : '';
    const exp = Number(JSON.parse(json).exp);
    return Number.isFinite(exp) ? exp * 1000 : Date.now() + 10 * 60 * 1000;
  } catch {
    return Date.now() + 10 * 60 * 1000;
  }
}

/** Lê a sessão no servidor. Devolve null se não houver sessão. Lança ChatError offline sem rede. */
export async function refreshSession(): Promise<AuthUser | null> {
  const res = await request(`${AUTH}/get-session`, { method: 'GET', headers: await authHeaders(false) });
  if (res.status === 401) { user = null; jwt = null; return null; }
  if (!res.ok) await authFail(res);
  const b = res.headers.get('set-auth-token');
  if (b) await setBearer(b);
  let body: any = null;
  try { body = await res.json(); } catch {}
  const u = toUser(body?.user);
  if (!u) { user = null; jwt = null; return null; }
  user = u;
  const j = res.headers.get('set-auth-jwt');
  if (j) jwt = { token: j, exp: expOf(j) };
  else {
    // Sem o cabeçalho, pede o JWT ao ponto /token (plugin JWT do Better Auth).
    const t = await request(`${AUTH}/token`, { method: 'GET', headers: await authHeaders(false) });
    if (t.ok) {
      try {
        const tb = await t.json();
        if (typeof tb?.token === 'string') jwt = { token: tb.token, exp: expOf(tb.token) };
      } catch {}
    }
  }
  if (!jwt) throw new ChatError('A sessão está activa mas o servidor não devolveu o token de acesso. Saia e entre de novo.', 'auth');
  return u;
}

export const currentUser = () => user;

async function token(force = false): Promise<string> {
  if (!force && jwt && jwt.exp - Date.now() > 60 * 1000) return jwt.token;
  const u = await refreshSession();
  if (!u || !jwt) throw new ChatError('A sessão terminou. Entre de novo para continuar.', 'auth');
  return jwt.token;
}

/** JWT actual (renovado se faltar menos de um minuto), para serviços que o verificam, como o chatrt. */
export const accessToken = (force = false) => token(force);

const API_ERRORS: Record<string, string> = {
  rate_limited: 'Está a enviar mensagens depressa demais. Espere uns segundos e tente de novo.',
  blocked: 'Esta pessoa não está a receber as suas mensagens.',
  user_not_found: 'Não encontrámos essa pessoa.',
  not_signed_in: 'A sessão terminou. Entre de novo para continuar.',
  message_deleted: 'Essa mensagem já foi apagada.',
  too_many_members: 'Um grupo pode ter no máximo 50 pessoas.',
};

async function apiFail(res: Response): Promise<never> {
  let body: any = null;
  try { body = await res.json(); } catch {}
  const msg = String(body?.message ?? '');
  if (API_ERRORS[msg]) throw new ChatError(API_ERRORS[msg], msg === 'not_signed_in' ? 'auth' : 'input', msg);
  const code = String(body?.code ?? '');
  if (code === '23505') throw new ChatError('Já existe.', 'input', code);
  if (code === '23514' || code === '22001') throw new ChatError('O texto é longo demais ou está vazio.', 'input', code);
  if (code === '42501' || res.status === 403) throw new ChatError('Não tem acesso a esta conversa.', 'input', code);
  if (res.status === 401) throw new ChatError('A sessão terminou. Entre de novo para continuar.', 'auth', code);
  throw new ChatError('O servidor das Conversas não respondeu como esperado. Tente de novo dentro de momentos.', 'server', code);
}

/** Pedido ao Data API. path começa em "/" (por exemplo "/messages?select=*"). */
export async function api<T = any>(path: string, init: { method?: string; body?: unknown; prefer?: string } = {}): Promise<T> {
  const run = async (force: boolean) => {
    const headers: Record<string, string> = { Authorization: `Bearer ${await token(force)}`, Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (init.prefer) headers.Prefer = init.prefer;
    return request(`${API}${path}`, { method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  };
  let res = await run(false);
  if (res.status === 401) res = await run(true);
  if (!res.ok) await apiFail(res);
  if (res.status === 204) return null as T;
  const text = await res.text();
  if (!text) return null as T;
  try { return JSON.parse(text) as T; } catch { return null as T; }
}

export const rpc = <T = any>(name: string, args: Record<string, unknown> = {}) => api<T>(`/rpc/${name}`, { method: 'POST', body: args });
