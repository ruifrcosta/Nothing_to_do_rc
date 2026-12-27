// Conversas: chaves de cifra deste telefone e chaves públicas dos contactos.
//
// * Gerador aleatório: crypto.getRandomValues quando existe (web); no Android, o SecureRandom do módulo
//   nativo PontoNearby. Sem gerador seguro a cifra fica desligada (nunca se usa Math.random).
// * Chave privada: no cofre do NOTHING (Security.kt), cifrada com uma chave AES/GCM do Android Keystore
//   que não sai do aparelho. Sem cofre (pré-visualização web ou versão antiga da app), fica no
//   armazenamento normal da app e o ecrã de segurança avisa.
// * Chaves públicas: publicadas na tabela device_keys (db/neon/006_e2e_telefone.sql), que cada pessoa
//   só lê para quem partilha uma conversa consigo. As chaves dos contactos ficam fixadas neste telefone
//   no primeiro uso; se mudarem, a app avisa antes de enviar.
import { load, save } from '@nothing/core/storage';
import { vaultAvailable, vaultDelete, vaultGet, vaultSet } from '@nothing/core/security';
import { PontoNearby } from '@nothing/native/nearby';
import { api, rpc } from '@nothing/services/neon';
import {
  cleanPins, fromBase64, generateKeyPair, hasSecureRandom, parseKeyPair, serializeKeyPair, setRandomSource, toBase64, validPublicKey,
  type KeyPair, type Pins,
} from './crypto';

let randomReady: boolean | null = null;

/** Liga o gerador aleatório seguro, uma vez. Devolve se há gerador. */
export function initRandom(): boolean {
  if (randomReady) return true;
  if (hasSecureRandom()) return (randomReady = true);
  const native = PontoNearby;
  if (native && typeof native.randomBytes === 'function') {
    setRandomSource((n) => {
      const b = fromBase64(native.randomBytes(n));
      if (!b || b.length !== n) throw new Error('gerador nativo falhou');
      return b;
    });
    randomReady = hasSecureRandom();
    return randomReady;
  }
  randomReady = false;
  return false;
}

export type Identity = { userId: string; keys: KeyPair; publicKey: string; protectedAtRest: boolean };

const vaultKey = (userId: string) => `chat_e2e:${userId}`;
const plainKey = (userId: string) => `chat:e2e:${userId}`;
const identities = new Map<string, Identity>();

/** Lê a identidade guardada (sem criar). */
export async function loadIdentity(userId: string): Promise<Identity | null> {
  const cached = identities.get(userId);
  if (cached) return cached;
  let raw: string | null = null;
  let protectedAtRest = false;
  if (vaultAvailable()) {
    raw = await vaultGet(vaultKey(userId));
    protectedAtRest = raw != null;
  }
  if (raw == null) {
    const legacy = await load<string>(plainKey(userId), '');
    if (legacy) {
      raw = legacy;
      // Havendo cofre agora, passa a chave para lá e apaga a cópia sem protecção.
      if (vaultAvailable() && (await vaultSet(vaultKey(userId), legacy))) { await save(plainKey(userId), ''); protectedAtRest = true; }
    }
  }
  if (!raw) return null;
  let parsed: unknown = null;
  try { parsed = JSON.parse(raw); } catch {}
  const keys = parseKeyPair(parsed);
  if (!keys) return null;
  const id: Identity = { userId, keys, publicKey: toBase64(keys.publicKey), protectedAtRest };
  identities.set(userId, id);
  return id;
}

async function storeIdentity(userId: string, keys: KeyPair): Promise<boolean> {
  const raw = JSON.stringify(serializeKeyPair(keys));
  if (vaultAvailable() && (await vaultSet(vaultKey(userId), raw))) return true;
  await save(plainKey(userId), raw);
  return false;
}

/** Identidade deste telefone para a conta: lê ou cria. Null se não houver gerador seguro. */
export async function ensureIdentity(userId: string): Promise<Identity | null> {
  const existing = await loadIdentity(userId);
  if (existing) return existing;
  if (!initRandom()) return null;
  const keys = generateKeyPair();
  const protectedAtRest = await storeIdentity(userId, keys);
  const id: Identity = { userId, keys, publicKey: toBase64(keys.publicKey), protectedAtRest };
  identities.set(userId, id);
  return id;
}

/** Apaga a chave privada deste telefone (ao pedir a eliminação da conta). */
export async function forgetIdentity(userId: string) {
  identities.delete(userId);
  if (vaultAvailable()) await vaultDelete(vaultKey(userId));
  await save(plainKey(userId), '');
}

// ---------------------------------------------------------------------------
// Chaves públicas no servidor
// ---------------------------------------------------------------------------

/** Publica a chave pública desta conta (só o dono a pode escrever, ver RLS). */
export async function publishKey(publicKey: string): Promise<void> {
  if (!validPublicKey(publicKey)) throw new Error('chave pública inválida');
  await rpc('publish_key', { p_public_key: publicKey });
}

export type ServerKey = { user_id: string; public_key: string; updated_at: string };

const quote = (v: string) => `"${v.replace(/["\\]/g, '')}"`;

/** Chaves públicas das pessoas dadas. Guarda uma cópia para usar sem rede. */
export async function fetchKeys(userIds: string[]): Promise<Record<string, string>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return {};
  const rows = (await api<ServerKey[]>(`/device_keys?user_id=in.(${encodeURIComponent(ids.map(quote).join(','))})&select=user_id,public_key,updated_at`)) ?? [];
  const out: Record<string, string> = {};
  for (const r of rows) if (validPublicKey(r.public_key)) out[r.user_id] = r.public_key;
  const cache = await load<Record<string, string>>('chat:keys', {});
  await save('chat:keys', { ...cache, ...out });
  return out;
}

export async function cachedKeys(userIds: string[]): Promise<Record<string, string>> {
  const cache = await load<Record<string, string>>('chat:keys', {});
  const out: Record<string, string> = {};
  for (const id of userIds) if (validPublicKey(cache[id])) out[id] = cache[id];
  return out;
}

/** Garante que a chave deste telefone está publicada e é a do servidor. */
export async function syncIdentity(id: Identity): Promise<void> {
  const server = await fetchKeys([id.userId]);
  if (server[id.userId] !== id.publicKey) await publishKey(id.publicKey);
}

// ---------------------------------------------------------------------------
// Chaves fixadas dos contactos
// ---------------------------------------------------------------------------

const pinsKey = (me: string) => `chat:pins:${me}`;
export const loadPins = async (me: string): Promise<Pins> => cleanPins(await load<unknown>(pinsKey(me), {}));
export const savePins = (me: string, pins: Pins) => save(pinsKey(me), pins);
