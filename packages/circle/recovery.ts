// FDAIE Circle: recovery without an account (docs/ecosystem/RECOVERY.md).
//
// A recovery kit has two parts that are only useful together:
//   1. a file (the export): the circle log, the epoch keys held so far and a recovery signing key, encrypted
//      with XChaCha20-Poly1305 under a key from Argon2id;
//   2. a phrase of 12 BIP39 words (128 bits of entropy) that the person writes down; Argon2id turns it
//      into the file key.
// The device identity keys are never in the kit: a restored phone gets new keys. The recovery key is
// registered in the log by an admin; on restore it adds the new phone as an admin, revokes the lost
// devices, and is then retired, and a new epoch is opened (key rotation after recovery).
import { canonicalBytes, fromB64u, parseCanonical, toB64u } from './bytes';
import { EpochKeyring, newEpochKey, type EpochKey } from './epoch';
import type { DeviceIdentity } from './identity';
import { appendRecord, deviceSigner, memberEntry, recoverySigner, verifyLog, type CircleRecord, type CircleState, type Role } from './log';
import {
  XNONCE_LEN, argon2id, entropyFromMnemonic, mnemonicFromEntropy, xchachaDecrypt, xchachaEncrypt,
  type Argon2idParams, type WordlistId,
} from './primitives';
import type { RandomSource } from './random';

export const RECOVERY_FORMAT = 'fdaie-circle-recovery';
export const RECOVERY_VERSION = 1;

/**
 * Argon2id parameter sets, by id. v1: 64 MiB, 3 passes, 1 lane (RFC 9106 section 4 second recommended
 * option, with one lane because JavaScript runs one thread). Measured in Node 22 at about 0.5 s on a
 * laptop; not yet measured on a phone (docs/ecosystem/RECOVERY.md). A file names its set; a reader
 * accepts only known sets, so a tampered file cannot lower the cost.
 */
export const ARGON2_SETS: Record<string, Argon2idParams> = {
  'argon2id-v1': { m: 65536, t: 3, p: 1, dkLen: 32 },
};
export const DEFAULT_ARGON2_SET = 'argon2id-v1';

export class RecoveryError extends Error {
  constructor(public readonly code: 'format' | 'version' | 'params' | 'phrase' | 'decrypt' | 'log' | 'recovery-key' | 'state', message: string) {
    super(message);
    this.name = 'RecoveryError';
  }
}

type Header = { format: string; v: number; circle: string; createdAt: number; kdf: string; salt: string; aead: 'xchacha20poly1305'; nonce: string; wordlist: WordlistId };
type ExportFile = Header & { ciphertext: string };
type Sealed = { recoverySeed: string; log: CircleRecord[]; epochKeys: { epoch: number; openedBy: string; key: string; circle: string }[] };

export type RecoveryKit = {
  /** Twelve words to write down. Shown once; never stored by the app. */
  phrase: string;
  /** JSON text to save wherever the person wants. Useless without the phrase. */
  file: string;
  /** The log record that registers the recovery key (already appended to `records`). */
  record: CircleRecord;
  records: CircleRecord[];
  state: CircleState;
};

/**
 * Creates a recovery kit on an admin device. Registers a new recovery key in the log and encrypts the
 * log (including that record) and the epoch keys. Test callers may pass a cheaper `kdfParams`.
 */
export async function createRecoveryKit(o: {
  identity: DeviceIdentity; records: CircleRecord[]; keyring: EpochKeyring; random: RandomSource; now: number;
  wordlist?: WordlistId; kdfSet?: string; kdfParams?: Argon2idParams;
}): Promise<RecoveryKit> {
  const wordlist = o.wordlist ?? 'english';
  const kdf = o.kdfSet ?? DEFAULT_ARGON2_SET;
  if (o.kdfParams && !kdf.startsWith('test-')) throw new RecoveryError('params', 'custom parameters need a test- set name');
  const params = kdf.startsWith('test-') ? o.kdfParams : ARGON2_SETS[kdf];
  if (!params) throw new RecoveryError('params', 'unknown Argon2id parameter set');
  const state0 = verifyLog(o.records);
  const seed = o.random(32);
  const rk = recoverySigner(seed);
  const record = appendRecord(state0, deviceSigner(o.identity), { type: 'recovery-key', keyId: rk.id, signingKey: toB64u(rk.signingKey) }, o.now);
  const records = [...o.records, record];
  const state = verifyLog(records);

  const entropy = o.random(16);
  const phrase = mnemonicFromEntropy(entropy, wordlist);
  const salt = o.random(16);
  const nonce = o.random(XNONCE_LEN);
  const header: Header = {
    format: RECOVERY_FORMAT, v: RECOVERY_VERSION, circle: state.circleId, createdAt: o.now, kdf, salt: toB64u(salt),
    aead: 'xchacha20poly1305', nonce: toB64u(nonce), wordlist,
  };
  const key = await argon2id(entropy, salt, params);
  const sealedBody: Sealed = { recoverySeed: toB64u(seed), log: records, epochKeys: o.keyring.exportForRecovery() };
  const ct = xchachaEncrypt(key, nonce, canonicalBytes(header), canonicalBytes(sealedBody));
  key.fill(0); seed.fill(0); entropy.fill(0);
  const file: ExportFile = { ...header, ciphertext: toB64u(ct) };
  return { phrase, file: JSON.stringify(file), record, records, state };
}

function parseFile(text: string): ExportFile {
  let f: ExportFile;
  try { f = JSON.parse(text) as ExportFile; } catch { throw new RecoveryError('format', 'not a recovery file'); }
  if (!f || f.format !== RECOVERY_FORMAT) throw new RecoveryError('format', 'not a recovery file');
  if (f.v !== RECOVERY_VERSION) throw new RecoveryError('version', 'recovery file from another version');
  if (f.aead !== 'xchacha20poly1305' || (f.wordlist !== 'english' && f.wordlist !== 'portuguese')) throw new RecoveryError('format', 'unsupported file');
  if (typeof f.circle !== 'string' || !Number.isSafeInteger(f.createdAt) || typeof f.salt !== 'string' || typeof f.nonce !== 'string' || typeof f.ciphertext !== 'string') throw new RecoveryError('format', 'damaged file');
  if (typeof f.kdf !== 'string' || (!ARGON2_SETS[f.kdf] && !f.kdf.startsWith('test-'))) throw new RecoveryError('params', 'unknown key derivation parameters');
  return f;
}

/** Opens a kit: checks the phrase, derives the key, decrypts and verifies the log. */
export async function openRecoveryKit(fileText: string, phrase: string, opts: { kdfParams?: Argon2idParams } = {}): Promise<{ state: CircleState; records: CircleRecord[]; keyring: EpochKeyring; recoverySeed: Uint8Array }> {
  const f = parseFile(fileText);
  // Test sets exist only for fast unit tests; the app never passes kdfParams, so it accepts only ARGON2_SETS.
  const params = f.kdf.startsWith('test-') ? opts.kdfParams : ARGON2_SETS[f.kdf];
  if (!params) throw new RecoveryError('params', 'unknown key derivation parameters');
  const entropy = entropyFromMnemonic(phrase, f.wordlist);
  if (!entropy || entropy.length !== 16) throw new RecoveryError('phrase', 'the phrase has a wrong word or a wrong order');
  const { ciphertext, ...header } = f;
  let salt: Uint8Array, nonce: Uint8Array, ct: Uint8Array;
  try { salt = fromB64u(f.salt); nonce = fromB64u(f.nonce); ct = fromB64u(ciphertext); } catch { throw new RecoveryError('format', 'damaged file'); }
  if (salt.length !== 16 || nonce.length !== XNONCE_LEN) throw new RecoveryError('format', 'damaged file');
  const key = await argon2id(entropy, salt, params);
  let pt: Uint8Array;
  try { pt = xchachaDecrypt(key, nonce, canonicalBytes(header), ct); } catch { throw new RecoveryError('decrypt', 'wrong phrase or damaged file'); }
  finally { key.fill(0); entropy.fill(0); }
  let body: Sealed;
  try { body = parseCanonical(pt) as Sealed; } catch { throw new RecoveryError('format', 'damaged content'); }
  let state: CircleState;
  try { state = verifyLog(body.log); } catch (e) { throw new RecoveryError('log', `log does not verify: ${(e as Error).message}`); }
  if (state.circleId !== f.circle) throw new RecoveryError('log', 'file header and log name different circles');
  const keyring = new EpochKeyring();
  for (const k of body.epochKeys ?? []) keyring.add({ circle: k.circle, epoch: k.epoch, openedBy: k.openedBy, key: fromB64u(k.key) });
  const recoverySeed = fromB64u(body.recoverySeed);
  if (recoverySeed.length !== 32) throw new RecoveryError('format', 'damaged recovery key');
  return { state, records: body.log, keyring, recoverySeed };
}

export type RestoreResult = { records: CircleRecord[]; state: CircleState; keyring: EpochKeyring; newEpochKey: EpochKey; revoked: string[] };

/**
 * Restores the circle on a new phone with a fresh identity:
 *   1. the recovery key adds the new phone as an admin;
 *   2. the recovery key revokes the devices to revoke (all others by default: lost with the phone);
 *   3. the new phone becomes the Anchor if no Anchor is left;
 *   4. the new phone retires the used recovery key (its phrase has just been typed on a device);
 *   5. the new phone opens a new epoch and issues its key.
 * Only for when no other device of the circle is still in use; otherwise pair from that device instead.
 */
export async function restoreFromKit(o: {
  file: string; phrase: string; identity: DeviceIdentity; name: string; random: RandomSource; now: number;
  revoke?: 'all' | string[]; kdfParams?: Argon2idParams;
}): Promise<RestoreResult> {
  const opened = await openRecoveryKit(o.file, o.phrase, { kdfParams: o.kdfParams });
  const rk = recoverySigner(opened.recoverySeed);
  opened.recoverySeed.fill(0);
  const reg = opened.state.recoveryKeys[rk.id];
  if (!reg || !reg.active) throw new RecoveryError('recovery-key', 'this kit has been retired or replaced; use a newer kit');
  let records = [...opened.records];
  let state = opened.state;
  const push = (r: CircleRecord) => { records = [...records, r]; state = verifyLog(records); };

  const role: Role = 'personal';
  push(appendRecord(state, rk, { type: 'add', member: memberEntry(o.identity, o.name, role, ['admin', 'sync']) }, o.now));
  const toRevoke = (o.revoke === undefined || o.revoke === 'all')
    ? Object.values(state.members).filter((m) => m.active && m.deviceId !== o.identity.deviceId).map((m) => m.deviceId)
    : o.revoke.filter((id) => state.members[id]?.active && id !== o.identity.deviceId);
  for (const id of toRevoke) push(appendRecord(state, rk, { type: 'revoke', deviceId: id, reason: 'recovery' }, o.now));
  const me = deviceSigner(o.identity);
  if (!Object.values(state.members).some((m) => m.active && m.role === 'anchor')) {
    push(appendRecord(state, me, { type: 'update', deviceId: o.identity.deviceId, role: 'anchor' }, o.now));
  }
  push(appendRecord(state, me, { type: 'recovery-key-revoke', keyId: rk.id }, o.now));
  push(appendRecord(state, me, { type: 'epoch', reason: 'manual' }, o.now));
  const k = newEpochKey(state, o.random);
  opened.keyring.add(k);
  return { records, state, keyring: opened.keyring, newEpochKey: k, revoked: toRevoke };
}

/** Normalises a phrase typed by a person for display checks (lower case, single spaces). */
export const normalisePhrase = (p: string) => p.normalize('NFKD').trim().toLowerCase().split(/\s+/).join(' ');

export const phraseWordCount = (p: string) => (normalisePhrase(p) ? normalisePhrase(p).split(' ').length : 0);
