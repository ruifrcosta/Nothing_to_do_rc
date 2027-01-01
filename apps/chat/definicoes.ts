// Conversas: definições, Cofre, notificações e cópia de segurança (lógica pura, testável).
import nacl from 'tweetnacl';
import { fromBase64, toBase64, utf8Decode, utf8Encode } from './crypto';
import { hmacSha512 } from './kdf';
import { tChat } from './i18n';

// ---------------------------------------------------------------------------
// Definições
// ---------------------------------------------------------------------------

export type AutoDownload = 'sempre' | 'wifi' | 'nunca';
export type Settings = {
  privacidade: {
    /** Confirmações de leitura (recíprocas: quem as desliga também não vê as dos outros). */
    leitura: boolean;
    /** Mostrar "a escrever". */
    escrever: boolean;
    /** Registar que viu os estados dos outros. */
    vistosEstados: boolean;
  };
  notificacoes: {
    activas: boolean;
    /** Mostrar o nome de quem escreve. O texto das mensagens nunca aparece na notificação. */
    mostrarNome: boolean;
    vibrar: boolean;
    /** Receber em segundo plano (serviço em primeiro plano com notificação fixa; gasta mais bateria). */
    segundoPlano: boolean;
  };
  armazenamento: { foto: AutoDownload; video: AutoDownload; voz: AutoDownload; ficheiro: AutoDownload; qualidade: 'optimizada' | 'original' };
  aparencia: { tema: string | null; letraConversa: 'normal' | 'grande' };
  /** Introdução sobre a cifra já vista. */
  introVista: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  privacidade: { leitura: true, escrever: true, vistosEstados: true },
  notificacoes: { activas: true, mostrarNome: false, vibrar: true, segundoPlano: false },
  armazenamento: { foto: 'wifi', video: 'nunca', voz: 'sempre', ficheiro: 'nunca', qualidade: 'optimizada' },
  aparencia: { tema: null, letraConversa: 'normal' },
  introVista: false,
};

const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const auto = (v: unknown, d: AutoDownload): AutoDownload => (v === 'sempre' || v === 'wifi' || v === 'nunca' ? v : d);

export function cleanSettings(v: unknown): Settings {
  const o = (v ?? {}) as any;
  const d = DEFAULT_SETTINGS;
  return {
    privacidade: { leitura: bool(o.privacidade?.leitura, d.privacidade.leitura), escrever: bool(o.privacidade?.escrever, d.privacidade.escrever), vistosEstados: bool(o.privacidade?.vistosEstados, d.privacidade.vistosEstados) },
    notificacoes: {
      activas: bool(o.notificacoes?.activas, d.notificacoes.activas), mostrarNome: bool(o.notificacoes?.mostrarNome, d.notificacoes.mostrarNome),
      vibrar: bool(o.notificacoes?.vibrar, d.notificacoes.vibrar), segundoPlano: bool(o.notificacoes?.segundoPlano, d.notificacoes.segundoPlano),
    },
    armazenamento: {
      foto: auto(o.armazenamento?.foto, d.armazenamento.foto), video: auto(o.armazenamento?.video, d.armazenamento.video),
      voz: auto(o.armazenamento?.voz, d.armazenamento.voz), ficheiro: auto(o.armazenamento?.ficheiro, d.armazenamento.ficheiro),
      qualidade: o.armazenamento?.qualidade === 'original' ? 'original' : 'optimizada',
    },
    aparencia: { tema: typeof o.aparencia?.tema === 'string' ? o.aparencia.tema.slice(0, 60) : null, letraConversa: o.aparencia?.letraConversa === 'grande' ? 'grande' : 'normal' },
    introVista: bool(o.introVista, false),
  };
}

/** Definições de cada conversa. */
export type ChatPrefs = {
  /** Esconde a conversa da lista: só aparece no Cofre. */
  cofre: boolean;
  /** Bloqueia capturas de ecrã e esconde o conteúdo nas apps recentes (FLAG_SECURE). */
  ecraProtegido: boolean;
  /** Pede ao teclado que não aprenda o que se escreve (IME_FLAG_NO_PERSONALIZED_LEARNING). */
  tecladoIncognito: boolean;
  silenciadaAte: number | null;
  tema: string | null;
  fixada: boolean;
  arquivada: boolean;
};
export const DEFAULT_CHAT: ChatPrefs = { cofre: false, ecraProtegido: false, tecladoIncognito: false, silenciadaAte: null, tema: null, fixada: false, arquivada: false };

export function cleanChatPrefs(v: unknown): Record<string, ChatPrefs> {
  const out: Record<string, ChatPrefs> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, p] of Object.entries(v as Record<string, any>)) {
    if (!p || typeof p !== 'object') continue;
    out[k] = {
      cofre: p.cofre === true, ecraProtegido: p.ecraProtegido === true, tecladoIncognito: p.tecladoIncognito === true,
      silenciadaAte: Number.isFinite(p.silenciadaAte) ? p.silenciadaAte : null, tema: typeof p.tema === 'string' ? p.tema : null,
      fixada: p.fixada === true, arquivada: p.arquivada === true,
    };
  }
  return out;
}

/** Numa conversa do Cofre, o ecrã fica sempre protegido e o teclado em modo incógnito. */
export function effectivePrefs(p: ChatPrefs | undefined): ChatPrefs {
  const base = p ?? DEFAULT_CHAT;
  return base.cofre ? { ...base, ecraProtegido: true, tecladoIncognito: true } : base;
}

export const isMuted = (p: ChatPrefs | undefined, now = Date.now()) => !!p?.silenciadaAte && p.silenciadaAte > now;
export const MUTE_OPTIONS: { label: string; ms: number | null }[] = [
  { get label() { return tChat('definicoes.8_horas'); }, ms: 8 * 3600_000 }, { get label() { return tChat('definicoes.1_semana'); }, ms: 7 * 86400_000 }, { get label() { return tChat('definicoes.sempre'); }, ms: 100 * 365 * 86400_000 }, { get label() { return tChat('definicoes.nao_silenciar'); }, ms: null },
];

// ---------------------------------------------------------------------------
// Lista de conversas: filtros
// ---------------------------------------------------------------------------

export type ListFilter = 'todas' | 'porLer' | 'grupos' | 'cofre';
export const LIST_FILTERS: { id: ListFilter; nome: string }[] = [
  { id: 'todas', nome: 'Todas' }, { id: 'porLer', nome: 'Por ler' }, { id: 'grupos', nome: 'Grupos' }, { id: 'cofre', nome: 'Cofre' },
];

export type ListRow = { conversation_id: string; is_group: boolean; unread: number; last_at: string; blocked?: boolean };

/** Aplica o filtro; as fixadas vêm primeiro. O Cofre só mostra conversas quando está aberto. */
export function filterList<T extends ListRow>(rows: T[], filter: ListFilter, prefs: Record<string, ChatPrefs>, cofreAberto: boolean, hidden: string[] = []): T[] {
  const base = rows.filter((r) => !r.blocked && !hidden.includes(r.conversation_id));
  const inVault = (r: T) => prefs[r.conversation_id]?.cofre === true;
  let out: T[];
  if (filter === 'cofre') out = cofreAberto ? base.filter(inVault) : [];
  else {
    out = base.filter((r) => !inVault(r) && !prefs[r.conversation_id]?.arquivada);
    if (filter === 'porLer') out = out.filter((r) => r.unread > 0);
    if (filter === 'grupos') out = out.filter((r) => r.is_group);
  }
  return out.sort((a, b) => Number(!!prefs[b.conversation_id]?.fixada) - Number(!!prefs[a.conversation_id]?.fixada) || b.last_at.localeCompare(a.last_at));
}

/** O Cofre fecha passado este tempo sem uso, ou logo que a app vai para segundo plano. */
export const VAULT_TIMEOUT_MS = 5 * 60_000;
export const vaultStillOpen = (openedAt: number | null, now = Date.now()) => openedAt !== null && now - openedAt < VAULT_TIMEOUT_MS;

// ---------------------------------------------------------------------------
// Notificações locais (o texto das mensagens nunca aparece)
// ---------------------------------------------------------------------------

export function notificationFor(input: { settings: Settings; title: string; count: number; vault: boolean; muted: boolean; locked: boolean }): { title: string; body: string } | null {
  const { settings, count, vault, muted, locked } = input;
  if (!settings.notificacoes.activas || muted || count <= 0) return null;
  // Conversas do Cofre: aviso genérico, sem nome, mesmo desbloqueado.
  const showName = settings.notificacoes.mostrarNome && !vault && !locked;
  return { title: showName ? input.title : 'Conversas', body: count === 1 ? 'Nova mensagem' : `${count} mensagens novas` };
}

// ---------------------------------------------------------------------------
// Cópia de segurança cifrada com uma frase-passe (PBKDF2-HMAC-SHA-512 e XSalsa20-Poly1305)
// ---------------------------------------------------------------------------

export const BACKUP_ITERATIONS = 120_000;
export const PASSPHRASE_MIN = 12;

export function pbkdf2Sha512(password: Uint8Array, salt: Uint8Array, iterations: number, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let o = 0;
  for (let block = 1; o < length; block++) {
    const s = new Uint8Array(salt.length + 4);
    s.set(salt);
    s[salt.length] = (block >>> 24) & 255; s[salt.length + 1] = (block >>> 16) & 255; s[salt.length + 2] = (block >>> 8) & 255; s[salt.length + 3] = block & 255;
    let u = hmacSha512(password, s);
    const t = u.slice();
    for (let i = 1; i < iterations; i++) {
      u = hmacSha512(password, u);
      for (let j = 0; j < t.length; j++) t[j] ^= u[j];
    }
    const take = Math.min(t.length, length - o);
    out.set(t.subarray(0, take), o);
    o += take;
  }
  return out;
}

/** Avalia a frase-passe: comprimento mínimo e variedade. */
export function passphraseProblem(p: string): string | null {
  if (p.length < PASSPHRASE_MIN) return `Use pelo menos ${PASSPHRASE_MIN} caracteres. Uma frase com várias palavras é fácil de lembrar e difícil de adivinhar.`;
  if (new Set(p).size < 6) return 'A frase-passe repete demasiado os mesmos caracteres.';
  return null;
}

export type BackupFile = { v: 1; app: 'nothing-conversas'; kdf: 'pbkdf2-sha512'; it: number; sal: string; n: string; c: string; criado: number };

export function sealBackup(data: unknown, passphrase: string, iterations = BACKUP_ITERATIONS, now = Date.now()): string {
  const sal = nacl.randomBytes(16);
  const key = pbkdf2Sha512(utf8Encode(passphrase.normalize('NFC')), sal, iterations, 32);
  const n = nacl.randomBytes(24);
  const c = nacl.secretbox(utf8Encode(JSON.stringify(data)), n, key);
  key.fill(0);
  const f: BackupFile = { v: 1, app: 'nothing-conversas', kdf: 'pbkdf2-sha512', it: iterations, sal: toBase64(sal), n: toBase64(n), c: toBase64(c), criado: now };
  return JSON.stringify(f);
}

export function openBackup(raw: string, passphrase: string): { ok: true; data: unknown; criado: number } | { ok: false; reason: 'formato' | 'frase' } {
  let f: BackupFile;
  try { f = JSON.parse(raw); } catch { return { ok: false, reason: 'formato' }; }
  if (!f || f.v !== 1 || f.app !== 'nothing-conversas' || f.kdf !== 'pbkdf2-sha512' || !Number.isInteger(f.it) || f.it < 1 || f.it > 10_000_000) return { ok: false, reason: 'formato' };
  const sal = fromBase64(f.sal); const n = fromBase64(f.n); const c = fromBase64(f.c);
  if (!sal || !n || n.length !== 24 || !c) return { ok: false, reason: 'formato' };
  const key = pbkdf2Sha512(utf8Encode(passphrase.normalize('NFC')), sal, f.it, 32);
  const p = nacl.secretbox.open(c, n, key);
  key.fill(0);
  if (!p) return { ok: false, reason: 'frase' };
  try { return { ok: true, data: JSON.parse(utf8Decode(p) ?? ''), criado: f.criado }; } catch { return { ok: false, reason: 'formato' }; }
}

// ---------------------------------------------------------------------------
// Uso do armazenamento
// ---------------------------------------------------------------------------

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  return `${(n / 1024 ** 3).toFixed(2).replace('.', ',')} GB`;
}

/** Deve transferir já este anexo? */
export function shouldAutoDownload(s: Settings, kind: 'foto' | 'video' | 'voz' | 'ficheiro', wifi: boolean): boolean {
  const v = s.armazenamento[kind];
  return v === 'sempre' || (v === 'wifi' && wifi);
}
