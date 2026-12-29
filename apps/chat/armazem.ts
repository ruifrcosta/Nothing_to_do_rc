// Conversas: armazenamento local cifrado.
//
// Com a catraca dupla, cada mensagem só pode ser decifrada uma vez (as chaves são apagadas logo a seguir).
// Por isso o texto decifrado, as sessões e as pré-chaves privadas ficam guardados no telefone, cifrados com
// uma chave local de 32 bytes (XSalsa20 e Poly1305). Essa chave vive no cofre do NOTHING (Android Keystore,
// packages/core/security.ts) e nunca sai do aparelho.
// Sem cofre (pré-visualização web ou versão antiga da app), os dados ficam no armazenamento normal da app e o
// ecrã de segurança avisa (localProtected() devolve false).
import nacl from 'tweetnacl';
import { load, save } from '@nothing/core/storage';
import { vaultAvailable, vaultGet, vaultSet, vaultDelete } from '@nothing/core/security';
import { fromBase64, toBase64, utf8Decode, utf8Encode } from './crypto';
import { initRandom } from './keys';

const keys = new Map<string, Uint8Array | null>();
const vaultName = (uid: string) => `chat_local:${uid}`;
const storeName = (uid: string, key: string) => `chat:sealed:${uid}:${key}`;

async function localKey(uid: string): Promise<Uint8Array | null> {
  if (keys.has(uid)) return keys.get(uid) ?? null;
  if (!vaultAvailable()) { keys.set(uid, null); return null; }
  const raw = await vaultGet(vaultName(uid));
  let k = raw ? fromBase64(raw) : null;
  if (!k || k.length !== 32) {
    if (!initRandom()) { keys.set(uid, null); return null; }
    k = nacl.randomBytes(32);
    if (!(await vaultSet(vaultName(uid), toBase64(k)))) { keys.set(uid, null); return null; }
  }
  keys.set(uid, k);
  return k;
}

/** Verdadeiro quando os dados locais das Conversas estão cifrados com a chave do cofre. */
export async function localProtected(uid: string): Promise<boolean> {
  return !!(await localKey(uid));
}

type Box = { n: string; c: string };

export async function sealedLoad<T>(uid: string, key: string, fallback: T): Promise<T> {
  const k = await localKey(uid);
  const raw = await load<Box | T | null>(storeName(uid, key), null);
  if (raw == null) return fallback;
  if (!k) return (raw as T) ?? fallback;
  const box = raw as Box;
  if (!box || typeof box !== 'object' || typeof (box as Box).n !== 'string' || typeof (box as Box).c !== 'string') return fallback;
  const n = fromBase64(box.n); const c = fromBase64(box.c);
  if (!n || !c) return fallback;
  const p = nacl.secretbox.open(c, n, k);
  if (!p) return fallback;
  try { return JSON.parse(utf8Decode(p) ?? '') as T; } catch { return fallback; }
}

export async function sealedSave<T>(uid: string, key: string, value: T): Promise<void> {
  const k = await localKey(uid);
  if (!k) { await save(storeName(uid, key), value); return; }
  const n = nacl.randomBytes(24);
  await save(storeName(uid, key), { n: toBase64(n), c: toBase64(nacl.secretbox(utf8Encode(JSON.stringify(value)), n, k)) } satisfies Box);
}

/** Apaga a chave local (ao sair ou eliminar a conta): o que ficou gravado deixa de poder ser lido. */
export async function forgetLocal(uid: string) {
  keys.delete(uid);
  if (vaultAvailable()) await vaultDelete(vaultName(uid));
}

// ---------------------------------------------------------------------------
// Fila de escrita por chave (as sessões da catraca não podem ser gravadas fora de ordem)
// ---------------------------------------------------------------------------

const locks = new Map<string, Promise<unknown>>();

export function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(name) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.then(() => undefined, () => undefined);
  locks.set(name, tail);
  tail.then(() => { if (locks.get(name) === tail) locks.delete(name); });
  return run;
}
