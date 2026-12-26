import { useEffect, useState } from 'react';
import { Ponto, type AuthResult, type PinChange, type PinCheck, type SecurityInfo } from '../../modules/ponto';
import { load, save } from './storage';

/**
 * Segurança do NOTHING (lado JavaScript). O PIN nunca passa pelo armazenamento do JavaScript:
 * é conferido e guardado em Kotlin (Security.kt) como hash PBKDF2. Aqui ficam a política de bloqueio,
 * o estado da sessão (bloqueado ou desbloqueado) e o acesso ao cofre de segredos.
 */

// ---------------------------------------------------------------- nativo (com protecção para versões antigas)

type Native = NonNullable<typeof Ponto>;
const fn = <K extends keyof Native>(k: K): Native[K] | null => {
  const f = Ponto?.[k];
  return typeof f === 'function' ? (f as Native[K]) : null;
};

/** true quando a app instalada já tem as funções de segurança. */
export const securityAvailable = () => !!fn('securityInfo') && !!fn('pinCheck');

export function securityInfo(): SecurityInfo | null {
  try { return fn('securityInfo')?.call(Ponto) ?? null; } catch { return null; }
}

export async function authenticate(title = 'Desbloquear o NOTHING', subtitle = ''): Promise<AuthResult> {
  const f = fn('authenticate');
  if (!f) return { result: 'none', message: 'Esta versão do NOTHING não tem desbloqueio por impressão digital. Actualize a app.' };
  // A janela do Android pode pôr o NOTHING em pausa: enquanto está aberta, isso não conta como sair da app.
  setSession({ authBusy: true });
  try { return await f.call(Ponto, title, subtitle); } catch { return { result: 'error', message: 'A verificação falhou. Tente de novo ou use o PIN.' }; }
  finally { setSession({ authBusy: false, bgAt: null }); }
}

export async function pinCheck(pin: string): Promise<PinCheck> {
  const f = fn('pinCheck');
  if (!f) return { ok: false, set: false, waitMs: 0, fails: 0, left: 0 };
  try { return await f.call(Ponto, pin); } catch { return { ok: false, set: true, waitMs: 0, fails: 0, left: 0 }; }
}

export async function pinSet(pin: string, old: string | null = null): Promise<PinChange> {
  const f = fn('pinSet');
  if (!f) return 'invalid';
  try { return await f.call(Ponto, pin, old); } catch { return 'invalid'; }
}

export async function pinRemove(old: string | null = null): Promise<PinChange> {
  const f = fn('pinRemove');
  if (!f) return 'invalid';
  try { return await f.call(Ponto, old); } catch { return 'invalid'; }
}

let secureNow: boolean | null = null;
/** FLAG_SECURE na janela: só chama o Android quando o valor muda. */
export function setSecure(on: boolean) {
  if (secureNow === on) return;
  secureNow = on;
  try { fn('setSecure')?.call(Ponto, on); } catch {}
}

let recentsNow: boolean | null = null;
export function setRecentsHidden(on: boolean) {
  if (recentsNow === on) return;
  recentsNow = on;
  try { fn('setRecentsHidden')?.call(Ponto, on); } catch {}
}

export const PIN_MIN = 4;
export const PIN_MAX = 8;
export const validPin = (pin: string) => /^[0-9]{4,8}$/.test(pin);

/** Texto da espera depois de muitos erros, em segundos ou minutos. */
export function waitText(ms: number) {
  const s = Math.max(1, Math.ceil(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.ceil(s / 60);
  return m === 1 ? '1 minuto' : `${m} minutos`;
}

// ---------------------------------------------------------------- cofre de segredos

export const vaultAvailable = () => {
  try { return !!fn('vaultAvailable')?.call(Ponto) && !!fn('vaultGet'); } catch { return false; }
};

const vaultName = (key: string) => key.replace(/[^A-Za-z0-9:._-]/g, '_').slice(0, 80);

export async function vaultSet(key: string, value: string): Promise<boolean> {
  const f = fn('vaultSet');
  if (!f || !vaultAvailable()) return false;
  try { return await f.call(Ponto, vaultName(key), value); } catch { return false; }
}

export async function vaultGet(key: string): Promise<string | null> {
  const f = fn('vaultGet');
  if (!f || !vaultAvailable()) return null;
  try { return await f.call(Ponto, vaultName(key)); } catch { return null; }
}

export async function vaultDelete(key: string): Promise<boolean> {
  const f = fn('vaultDelete');
  if (!f || !vaultAvailable()) return false;
  try { return await f.call(Ponto, vaultName(key)); } catch { return false; }
}

/**
 * Lê um segredo pequeno escrito pela pessoa (chave de API, token). Com cofre, lê do cofre e muda para lá
 * o valor antigo que estivesse no armazenamento normal, apagando-o de lá. Sem cofre (web, versão antiga), usa load.
 */
export async function secretLoad(key: string): Promise<string> {
  if (!vaultAvailable()) return load<string>(key, '');
  const v = await vaultGet(key);
  if (v != null) return v;
  const legacy = await load<string>(key, '');
  if (legacy && (await vaultSet(key, legacy))) await save(key, '');
  return legacy;
}

/** Grava um segredo pequeno: no cofre quando existe (e limpa a cópia antiga), senão com save. */
export async function secretSave(key: string, value: string): Promise<void> {
  if (vaultAvailable()) {
    const ok = value ? await vaultSet(key, value) : await vaultDelete(key).then(() => true);
    if (ok) { await save(key, ''); return; }
  }
  await save(key, value);
}

// ---------------------------------------------------------------- política

export type LockTimeout = 0 | 1 | 5 | 15;
export type LockPolicy = {
  /** Bloqueio ligado. */
  enabled: boolean;
  /** Definições do NOTHING (ecrã inicial, temas, segurança). */
  settings: boolean;
  /** Apps do NOTHING bloqueadas, por id do módulo. */
  apps: string[];
  /** Minutos em segundo plano até voltar a pedir; 0 pede sempre que sai da app bloqueada. */
  timeout: LockTimeout;
  /** FLAG_SECURE nas apps bloqueadas: sem capturas nem imagem nas recentes. */
  secure: boolean;
  /** Tapa o ecrã das apps bloqueadas quando o NOTHING vai para segundo plano. */
  hidePreview: boolean;
  /** Aceitar a impressão digital ou o bloqueio do telefone, além do PIN. */
  biometric: boolean;
};

/** Sugestões: Carteira, Diário (Bem-estar), Correio, Notas e Conversas; as Definições têm opção própria. */
export const SUGGESTED_APPS = ['wallet', 'wellbeing', 'mail', 'notes', 'chat'];
export const TIMEOUTS: { value: LockTimeout; label: string }[] = [
  { value: 0, label: 'Imediatamente' },
  { value: 1, label: '1 min' },
  { value: 5, label: '5 min' },
  { value: 15, label: '15 min' },
];

export const DEFAULT_POLICY: LockPolicy = { enabled: false, settings: true, apps: SUGGESTED_APPS, timeout: 1, secure: true, hidePreview: true, biometric: true };
const POLICY_KEY = 'security:policy';

export function cleanPolicy(v: unknown): LockPolicy {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<LockPolicy>;
  const timeout = ([0, 1, 5, 15] as const).includes(o.timeout as LockTimeout) ? (o.timeout as LockTimeout) : DEFAULT_POLICY.timeout;
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : DEFAULT_POLICY.enabled,
    settings: typeof o.settings === 'boolean' ? o.settings : DEFAULT_POLICY.settings,
    apps: Array.isArray(o.apps) ? o.apps.filter((x): x is string => typeof x === 'string').slice(0, 60) : DEFAULT_POLICY.apps,
    timeout,
    secure: typeof o.secure === 'boolean' ? o.secure : DEFAULT_POLICY.secure,
    hidePreview: typeof o.hidePreview === 'boolean' ? o.hidePreview : DEFAULT_POLICY.hidePreview,
    biometric: typeof o.biometric === 'boolean' ? o.biometric : DEFAULT_POLICY.biometric,
  };
}

let policy: LockPolicy = DEFAULT_POLICY;
let policyReady = false;
const policySubs = new Set<(p: LockPolicy) => void>();
let policyLoading: Promise<LockPolicy> | null = null;

export function loadPolicy(): Promise<LockPolicy> {
  policyLoading ??= load<unknown>(POLICY_KEY, null).then((v) => {
    policy = cleanPolicy(v);
    policyReady = true;
    policySubs.forEach((f) => f(policy));
    return policy;
  });
  return policyLoading;
}

export const getPolicy = () => policy;
export const isPolicyReady = () => policyReady;

export function setPolicy(patch: Partial<LockPolicy>) {
  policy = cleanPolicy({ ...policy, ...patch });
  save(POLICY_KEY, policy);
  policySubs.forEach((f) => f(policy));
}

export function usePolicy(): [LockPolicy, boolean] {
  const [p, setP] = useState(policy);
  const [ready, setReady] = useState(policyReady);
  useEffect(() => {
    const f = (x: LockPolicy) => { setP(x); setReady(true); };
    policySubs.add(f);
    loadPolicy().then(f).catch(() => setReady(true));
    return () => { policySubs.delete(f); };
  }, []);
  return [p, ready];
}

/** Há forma de desbloquear: PIN da app, ou bloqueio do telefone com a biometria permitida. */
export function hasUnlockMethod(info: SecurityInfo | null, p: LockPolicy): boolean {
  if (!info) return false;
  return info.pinSet || (p.biometric && (info.deviceSecure || info.biometric === 'available'));
}

type RouteLike = { moduleId: string | null; screen: string; params?: Record<string, unknown> };

/** Que zona protegida é esta rota: o id da app, 'settings', ou null se não está protegida pela política. */
export function protectedScope(route: RouteLike, p: LockPolicy): string | null {
  if (!p.enabled) return null;
  if (route.moduleId === null) {
    if (route.screen !== 'settings') return null;
    // A secção Privacidade fica sempre protegida com o bloqueio ligado, para ninguém o desligar sem o PIN.
    if (p.settings || (route.params as { section?: string } | undefined)?.section === 'privacidade') return 'settings';
    return null;
  }
  return p.apps.includes(route.moduleId) ? route.moduleId : null;
}

// ---------------------------------------------------------------- sessão

type Session = { unlocked: boolean; bgAt: number | null; background: boolean; authBusy: boolean };
let session: Session = { unlocked: false, bgAt: null, background: false, authBusy: false };
const sessionSubs = new Set<(s: Session) => void>();
const setSession = (patch: Partial<Session>) => { session = { ...session, ...patch }; sessionSubs.forEach((f) => f(session)); };

export const isUnlocked = () => session.unlocked;
export function markUnlocked() { setSession({ unlocked: true }); }
/** Bloqueia já: a próxima app protegida volta a pedir PIN ou impressão digital. */
export function lockNow() { manualLock = true; setSession({ unlocked: false }); }
let manualLock = false;
/** true uma vez depois de "Bloquear agora": o ecrã de bloqueio não abre a impressão digital sozinho. */
export function takeManualLock() { const m = manualLock; manualLock = false; return m; }

/** Chamado quando o NOTHING vai para segundo plano ou volta. Devolve o novo estado de desbloqueio. */
export function onAppState(state: string, now = Date.now(), p: LockPolicy = policy): boolean {
  if (session.authBusy) return session.unlocked;
  if (state === 'background' || state === 'inactive') {
    const patch: Partial<Session> = { background: true };
    if (state === 'background' && session.bgAt == null) patch.bgAt = now;
    if (state === 'background' && p.timeout === 0) patch.unlocked = false;
    setSession(patch);
  } else if (state === 'active') {
    const away = session.bgAt == null ? 0 : now - session.bgAt;
    const expired = session.bgAt != null && (p.timeout === 0 || away >= p.timeout * 60000);
    setSession({ background: false, bgAt: null, ...(expired ? { unlocked: false } : {}) });
  }
  return session.unlocked;
}

/** Com "Imediatamente", sair de uma app protegida para fora da zona protegida volta a bloquear. */
export function onLeaveProtected(p: LockPolicy = policy) {
  if (p.timeout === 0 && session.unlocked) setSession({ unlocked: false });
}

export function useSession(): Session {
  const [s, setS] = useState(session);
  useEffect(() => {
    sessionSubs.add(setS);
    setS(session);
    return () => { sessionSubs.delete(setS); };
  }, []);
  return s;
}

/** Só para testes. */
export function _resetSession() { session = { unlocked: false, bgAt: null, background: false, authBusy: false }; }
