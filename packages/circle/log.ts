// FDAIE Circle: the circle log (docs/ecosystem/DEVICE-IDENTITY.md, section "Circle log").
//
// An append-only list of signed records, each naming the hash of the one before. Every member holds a
// copy and verifies it from the genesis record it pinned when it joined. Records add, update, rotate the
// keys of, and revoke devices; manage recovery keys; and open new epochs. Admin devices (the Anchor and
// any device with the "admin" capability) sign changes; a device signs its own key rotation; a recovery
// key can add a replacement admin and revoke devices (recovery.ts).
//
// Phase 1 keeps the log linear: a second record at the same position is a fork and is rejected.
import { canonicalBytes, concat, fromB64u, toB64u, toHex, utf8 } from './bytes';
import { deriveDeviceId, isDeviceId, verifyBinding, type DeviceIdentity } from './identity';
import { ED_PUBLIC_LEN, ed25519PublicKey, ed25519Sign, ed25519Verify, sha256 } from './primitives';
import type { RandomSource } from './random';

export const ROLES = ['anchor', 'personal', 'compute', 'companion', 'storage'] as const;
export type Role = (typeof ROLES)[number];
export const CAPABILITIES = ['admin', 'sync', 'inference', 'storage', 'relay'] as const;
export type Capability = (typeof CAPABILITIES)[number];
export const REVOKE_REASONS = ['lost', 'retired', 'compromised', 'recovery'] as const;
export type RevokeReason = (typeof REVOKE_REASONS)[number];

/** Capabilities a new device gets by default for each role. */
export const DEFAULT_CAPABILITIES: Record<Role, Capability[]> = {
  anchor: ['admin', 'sync'],
  personal: ['sync'],
  compute: ['inference', 'sync'],
  companion: [],
  storage: ['storage', 'sync'],
};

export type MemberEntry = {
  deviceId: string;
  name: string;
  role: Role;
  /** Sorted, no duplicates. */
  capabilities: Capability[];
  /** Base64url Ed25519 public key. */
  signingKey: string;
  /** Base64url X25519 public key. */
  staticKey: string;
  /** Base64url signature by signingKey over (deviceId, signingKey, staticKey). */
  binding: string;
};

export type RecordBody =
  | { type: 'genesis'; member: MemberEntry }
  | { type: 'add'; member: MemberEntry }
  | { type: 'update'; deviceId: string; name?: string; role?: Role; capabilities?: Capability[] }
  | { type: 'rotate-keys'; deviceId: string; signingKey: string; staticKey: string; binding: string }
  | { type: 'revoke'; deviceId: string; reason: RevokeReason }
  | { type: 'epoch'; reason: 'scheduled' | 'manual' }
  | { type: 'recovery-key'; keyId: string; signingKey: string }
  | { type: 'recovery-key-revoke'; keyId: string };

export type AuthorKind = 'device' | 'recovery';

export type CircleRecord = {
  v: 1;
  circle: string;
  seq: number;
  prev: string | null;
  /** Epoch in force after this record. */
  epoch: number;
  /** Author's clock, milliseconds. Informative only: order comes from the hash chain. */
  at: number;
  author: string;
  authorKind: AuthorKind;
  body: RecordBody;
  sig: string;
};

export type MemberState = MemberEntry & {
  active: boolean;
  addedBy: string;
  addedSeq: number;
  addedAt: number;
  revokedSeq?: number;
  revokedBy?: string;
  revokeReason?: RevokeReason;
  rotatedSeq?: number;
};

export type RecoveryKeyState = { keyId: string; signingKey: string; active: boolean; addedBy: string; addedSeq: number };

export type HistoryEvent = { seq: number; at: number; type: RecordBody['type']; author: string; authorKind: AuthorKind; target: string | null; epoch: number };

export type CircleState = {
  circleId: string;
  genesisHash: string;
  headHash: string;
  seq: number;
  epoch: number;
  members: Record<string, MemberState>;
  recoveryKeys: Record<string, RecoveryKeyState>;
  history: HistoryEvent[];
  /** Hash of the record that opened each epoch (genesis for epoch 1), keyed by epoch number. */
  epochOpenedBy: Record<string, { hash: string; author: string; authorKind: AuthorKind }>;
};

export class CircleLogError extends Error {
  constructor(public readonly code: string, public readonly seq: number, message: string) {
    super(`record ${seq}: ${message}`);
    this.name = 'CircleLogError';
  }
}

const L_SIG = utf8('FDAIE-Circle/v1/log-record\0');
const L_HASH = utf8('FDAIE-Circle/v1/record-hash\0');
const L_RECOVERY_ID = utf8('FDAIE-Circle/v1/recovery-key-id\0');

// ---------------------------------------------------------------- hashing and signing

const unsigned = (r: CircleRecord) => { const { sig: _sig, ...rest } = r; return rest; };

export const recordHash = (r: CircleRecord): string => toHex(sha256(concat(L_HASH, canonicalBytes(r))));

export const recordSigningBytes = (r: Omit<CircleRecord, 'sig'>): Uint8Array => concat(L_SIG, canonicalBytes(r));

export const recoveryKeyId = (signingKey: Uint8Array): string => toHex(sha256(concat(L_RECOVERY_ID, signingKey)).slice(0, 16));

/** Who signs a record: a device identity or a recovery key. */
export type Signer = { kind: AuthorKind; id: string; sign(message: Uint8Array): Uint8Array };

export const deviceSigner = (identity: DeviceIdentity): Signer => ({ kind: 'device', id: identity.deviceId, sign: (m) => identity.sign(m) });

/** A recovery key as a signer. The seed stays in this closure. */
export function recoverySigner(seed: Uint8Array): Signer & { signingKey: Uint8Array } {
  const secret = seed.slice();
  const signingKey = ed25519PublicKey(secret);
  return { kind: 'recovery', id: recoveryKeyId(signingKey), signingKey, sign: (m) => ed25519Sign(m, secret) };
}

export function memberEntry(identity: DeviceIdentity, name: string, role: Role, capabilities: Capability[] = DEFAULT_CAPABILITIES[role]): MemberEntry {
  return {
    deviceId: identity.deviceId, name: cleanName(name), role, capabilities: sortCaps(capabilities),
    signingKey: toB64u(identity.signingKey), staticKey: toB64u(identity.staticKey), binding: toB64u(identity.binding),
  };
}

const inList = (list: readonly string[], v: unknown): boolean => typeof v === 'string' && list.includes(v);

const sortCaps = (c: Capability[]) => [...new Set(c)].sort() as Capability[];

/** Device names: trimmed, 1 to 40 characters, no control characters. */
export function cleanName(name: string): string {
  const n = String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
  if (!n) throw new Error('device name is empty');
  return n;
}

// ---------------------------------------------------------------- creating records

const signRecord = (r: Omit<CircleRecord, 'sig'>, signer: Signer): CircleRecord => ({ ...r, sig: toB64u(signer.sign(recordSigningBytes(r))) });

export function createGenesis(identity: DeviceIdentity, name: string, random: RandomSource, now: number): CircleRecord {
  const base: Omit<CircleRecord, 'sig'> = {
    v: 1, circle: toHex(random(16)), seq: 0, prev: null, epoch: 1, at: now, author: identity.deviceId, authorKind: 'device',
    body: { type: 'genesis', member: memberEntry(identity, name, 'anchor') },
  };
  return signRecord(base, deviceSigner(identity));
}

const BUMPS_EPOCH: RecordBody['type'][] = ['revoke', 'rotate-keys', 'epoch'];

/** Builds and signs the next record. It is verified against the state before it is returned. */
export function appendRecord(state: CircleState, signer: Signer, body: RecordBody, now: number): CircleRecord {
  const base: Omit<CircleRecord, 'sig'> = {
    v: 1, circle: state.circleId, seq: state.seq + 1, prev: state.headHash,
    epoch: BUMPS_EPOCH.includes(body.type) ? state.epoch + 1 : state.epoch,
    at: now, author: signer.id, authorKind: signer.kind, body,
  };
  const r = signRecord(base, signer);
  applyRecord(state, r);
  return r;
}

// ---------------------------------------------------------------- validation of untrusted input

const isB64uKey = (s: unknown, len: number) => {
  if (typeof s !== 'string') return false;
  try { return fromB64u(s).length === len; } catch { return false; }
};

function checkKeys(o: Record<string, unknown>, allowed: string[], seq: number, what: string) {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) throw new CircleLogError('shape', seq, `unexpected field ${what}.${k}`);
}

function checkMember(m: unknown, seq: number): MemberEntry {
  const x = m as MemberEntry;
  if (!x || typeof x !== 'object') throw new CircleLogError('shape', seq, 'member missing');
  checkKeys(x as unknown as Record<string, unknown>, ['deviceId', 'name', 'role', 'capabilities', 'signingKey', 'staticKey', 'binding'], seq, 'member');
  if (!isDeviceId(x.deviceId)) throw new CircleLogError('shape', seq, 'bad device id');
  if (typeof x.name !== 'string' || cleanNameSafe(x.name) !== x.name) throw new CircleLogError('shape', seq, 'bad name');
  if (!inList(ROLES, x.role)) throw new CircleLogError('shape', seq, 'bad role');
  checkCaps(x.capabilities, seq);
  if (!isB64uKey(x.signingKey, ED_PUBLIC_LEN) || !isB64uKey(x.staticKey, 32) || !isB64uKey(x.binding, 64)) throw new CircleLogError('shape', seq, 'bad key');
  if (!verifyBinding(x.deviceId, fromB64u(x.signingKey), fromB64u(x.staticKey), fromB64u(x.binding))) throw new CircleLogError('binding', seq, 'key binding signature invalid');
  return x;
}

function cleanNameSafe(n: string) { try { return cleanName(n); } catch { return null; } }

function checkCaps(c: unknown, seq: number): asserts c is Capability[] {
  if (!Array.isArray(c) || !c.every((x) => inList(CAPABILITIES, x))) throw new CircleLogError('shape', seq, 'bad capabilities');
  if (sortCaps(c).join(',') !== c.join(',')) throw new CircleLogError('shape', seq, 'capabilities must be sorted and unique');
}

function checkRecordShape(r: unknown): CircleRecord {
  const x = r as CircleRecord;
  const seq = typeof x?.seq === 'number' ? x.seq : -1;
  if (!x || typeof x !== 'object') throw new CircleLogError('shape', seq, 'not an object');
  checkKeys(x as unknown as Record<string, unknown>, ['v', 'circle', 'seq', 'prev', 'epoch', 'at', 'author', 'authorKind', 'body', 'sig'], seq, 'record');
  if (x.v !== 1) throw new CircleLogError('version', seq, 'unsupported record version');
  if (typeof x.circle !== 'string' || !/^[0-9a-f]{32}$/.test(x.circle)) throw new CircleLogError('shape', seq, 'bad circle id');
  if (!Number.isSafeInteger(x.seq) || x.seq < 0) throw new CircleLogError('shape', seq, 'bad seq');
  if (!(x.prev === null || (typeof x.prev === 'string' && /^[0-9a-f]{64}$/.test(x.prev)))) throw new CircleLogError('shape', seq, 'bad prev');
  if (!Number.isSafeInteger(x.epoch) || x.epoch < 1) throw new CircleLogError('shape', seq, 'bad epoch');
  if (!Number.isSafeInteger(x.at) || x.at <= 0) throw new CircleLogError('shape', seq, 'bad time');
  if (x.authorKind !== 'device' && x.authorKind !== 'recovery') throw new CircleLogError('shape', seq, 'bad author kind');
  if (typeof x.author !== 'string' || !/^[0-9a-f]{32}$/.test(x.author)) throw new CircleLogError('shape', seq, 'bad author');
  if (!isB64uKey(x.sig, 64)) throw new CircleLogError('shape', seq, 'bad signature encoding');
  const b = x.body as RecordBody & Record<string, unknown>;
  if (!b || typeof b !== 'object') throw new CircleLogError('shape', seq, 'body missing');
  switch (b.type) {
    case 'genesis': case 'add':
      checkKeys(b, ['type', 'member'], seq, 'body'); checkMember(b.member, seq); break;
    case 'update':
      checkKeys(b, ['type', 'deviceId', 'name', 'role', 'capabilities'], seq, 'body');
      if (!isDeviceId(b.deviceId)) throw new CircleLogError('shape', seq, 'bad device id');
      if (b.name !== undefined && (typeof b.name !== 'string' || cleanNameSafe(b.name) !== b.name)) throw new CircleLogError('shape', seq, 'bad name');
      if (b.role !== undefined && !inList(ROLES, b.role)) throw new CircleLogError('shape', seq, 'bad role');
      if (b.capabilities !== undefined) checkCaps(b.capabilities, seq);
      if (b.name === undefined && b.role === undefined && b.capabilities === undefined) throw new CircleLogError('shape', seq, 'empty update');
      break;
    case 'rotate-keys':
      checkKeys(b, ['type', 'deviceId', 'signingKey', 'staticKey', 'binding'], seq, 'body');
      if (!isDeviceId(b.deviceId) || !isB64uKey(b.signingKey, 32) || !isB64uKey(b.staticKey, 32) || !isB64uKey(b.binding, 64)) throw new CircleLogError('shape', seq, 'bad rotation');
      break;
    case 'revoke':
      checkKeys(b, ['type', 'deviceId', 'reason'], seq, 'body');
      if (!isDeviceId(b.deviceId) || !inList(REVOKE_REASONS, b.reason)) throw new CircleLogError('shape', seq, 'bad revocation');
      break;
    case 'epoch':
      checkKeys(b, ['type', 'reason'], seq, 'body');
      if (b.reason !== 'scheduled' && b.reason !== 'manual') throw new CircleLogError('shape', seq, 'bad epoch reason');
      break;
    case 'recovery-key':
      checkKeys(b, ['type', 'keyId', 'signingKey'], seq, 'body');
      if (!/^[0-9a-f]{32}$/.test(String(b.keyId)) || !isB64uKey(b.signingKey, 32)) throw new CircleLogError('shape', seq, 'bad recovery key');
      break;
    case 'recovery-key-revoke':
      checkKeys(b, ['type', 'keyId'], seq, 'body');
      if (!/^[0-9a-f]{32}$/.test(String(b.keyId))) throw new CircleLogError('shape', seq, 'bad recovery key id');
      break;
    default:
      throw new CircleLogError('shape', seq, 'unknown record type');
  }
  return x;
}

// ---------------------------------------------------------------- applying records

const activeAdmins = (s: CircleState) => Object.values(s.members).filter((m) => m.active && m.capabilities.includes('admin'));
const activeAnchor = (s: CircleState) => Object.values(s.members).find((m) => m.active && m.role === 'anchor');
export const isActiveAdmin = (s: CircleState, id: string) => !!s.members[id]?.active && s.members[id].capabilities.includes('admin');
export const activeMembers = (s: CircleState) => Object.values(s.members).filter((m) => m.active);

function clone(s: CircleState): CircleState {
  const members: Record<string, MemberState> = {};
  for (const [k, m] of Object.entries(s.members)) members[k] = { ...m, capabilities: [...m.capabilities] };
  const recoveryKeys: Record<string, RecoveryKeyState> = {};
  for (const [k, r] of Object.entries(s.recoveryKeys)) recoveryKeys[k] = { ...r };
  return { ...s, members, recoveryKeys, history: [...s.history], epochOpenedBy: { ...s.epochOpenedBy } };
}

/**
 * Checks one record against the state and returns the new state. The input state is not changed.
 * Throws CircleLogError with the reason when the record is not acceptable.
 */
export function applyRecord(state: CircleState | null, input: unknown): CircleState {
  const r = checkRecordShape(input);
  const seq = r.seq;
  const fail = (code: string, msg: string): never => { throw new CircleLogError(code, seq, msg); };

  if (!state) {
    if (r.body.type !== 'genesis') fail('genesis', 'first record must be genesis');
    const g = r.body as Extract<RecordBody, { type: 'genesis' }>;
    if (r.seq !== 0 || r.prev !== null || r.epoch !== 1) fail('genesis', 'genesis must have seq 0, no prev and epoch 1');
    if (r.authorKind !== 'device' || r.author !== g.member.deviceId) fail('genesis', 'genesis must be signed by its own device');
    if (g.member.role !== 'anchor' || !g.member.capabilities.includes('admin')) fail('genesis', 'genesis device must be the admin Anchor');
    if (deriveDeviceId(fromB64u(g.member.signingKey)) !== g.member.deviceId) fail('genesis', 'device id does not match the key');
    if (!ed25519Verify(fromB64u(r.sig), recordSigningBytes(unsigned(r)), fromB64u(g.member.signingKey))) fail('signature', 'bad signature');
    const h = recordHash(r);
    return {
      circleId: r.circle, genesisHash: h, headHash: h, seq: 0, epoch: 1,
      members: { [g.member.deviceId]: { ...g.member, capabilities: [...g.member.capabilities], active: true, addedBy: r.author, addedSeq: 0, addedAt: r.at } },
      recoveryKeys: {},
      epochOpenedBy: { '1': { hash: h, author: r.author, authorKind: 'device' } },
      history: [{ seq: 0, at: r.at, type: 'genesis', author: r.author, authorKind: 'device', target: g.member.deviceId, epoch: 1 }],
    };
  }

  if (r.body.type === 'genesis') fail('genesis', 'second genesis');
  if (r.circle !== state.circleId) fail('circle', 'record from another circle');
  if (r.seq !== state.seq + 1) fail('order', `expected seq ${state.seq + 1}`);
  if (r.prev !== state.headHash) fail('chain', 'prev does not match the previous record (fork or tampering)');
  const expectedEpoch = BUMPS_EPOCH.includes(r.body.type) ? state.epoch + 1 : state.epoch;
  if (r.epoch !== expectedEpoch) fail('epoch', `expected epoch ${expectedEpoch}`);

  // Author and signature.
  let authorKey: string;
  let authorIsAdmin = false;
  if (r.authorKind === 'device') {
    const a = state.members[r.author];
    if (!a || !a.active) fail('author', 'author is not an active member');
    authorKey = a.signingKey;
    authorIsAdmin = a.capabilities.includes('admin');
  } else {
    const k = state.recoveryKeys[r.author];
    if (!k || !k.active) fail('author', 'author is not an active recovery key');
    authorKey = k.signingKey;
  }
  if (!ed25519Verify(fromB64u(r.sig), recordSigningBytes(unsigned(r)), fromB64u(authorKey))) fail('signature', 'bad signature');

  const s = clone(state);
  const byRecovery = r.authorKind === 'recovery';
  const needAdmin = () => { if (!authorIsAdmin) fail('authority', 'only an admin device may do this'); };
  let target: string | null = null;
  const b = r.body;
  switch (b.type) {
    case 'add': {
      if (!byRecovery) needAdmin();
      const m = b.member;
      target = m.deviceId;
      if (s.members[m.deviceId]) fail('duplicate', 'device id already used in this circle');
      if (deriveDeviceId(fromB64u(m.signingKey)) !== m.deviceId) fail('binding', 'device id does not match the key');
      if (Object.values(s.members).some((x) => x.signingKey === m.signingKey || x.staticKey === m.staticKey)) fail('duplicate', 'key already used in this circle');
      if (m.role === 'anchor' && activeAnchor(s)) fail('anchor', 'there is already an active Anchor');
      if (m.role === 'anchor' && !m.capabilities.includes('admin')) fail('anchor', 'the Anchor must be an admin');
      if (byRecovery && !m.capabilities.includes('admin')) fail('authority', 'a recovery key may only add an admin device');
      s.members[m.deviceId] = { ...m, capabilities: [...m.capabilities], active: true, addedBy: r.author, addedSeq: r.seq, addedAt: r.at };
      break;
    }
    case 'update': {
      needAdmin();
      target = b.deviceId;
      const m = s.members[b.deviceId];
      if (!m || !m.active) fail('target', 'no such active device');
      if (b.role === 'anchor' && m.role !== 'anchor' && activeAnchor(s)) fail('anchor', 'there is already an active Anchor');
      if (b.name !== undefined) m.name = b.name;
      if (b.role !== undefined) m.role = b.role;
      if (b.capabilities !== undefined) m.capabilities = [...b.capabilities];
      if (m.role === 'anchor' && !m.capabilities.includes('admin')) fail('anchor', 'the Anchor must be an admin');
      if (!activeAdmins(s).length) fail('admin', 'the circle would have no admin');
      break;
    }
    case 'rotate-keys': {
      target = b.deviceId;
      if (byRecovery || r.author !== b.deviceId) fail('authority', 'only the device itself rotates its keys');
      const m = s.members[b.deviceId];
      if (b.signingKey === m.signingKey || b.staticKey === m.staticKey) fail('rotation', 'new keys must differ from the current ones');
      if (Object.values(s.members).some((x) => x.signingKey === b.signingKey || x.staticKey === b.staticKey)) fail('duplicate', 'key already used in this circle');
      if (!verifyBinding(b.deviceId, fromB64u(b.signingKey), fromB64u(b.staticKey), fromB64u(b.binding))) fail('binding', 'new key binding invalid');
      m.signingKey = b.signingKey; m.staticKey = b.staticKey; m.binding = b.binding; m.rotatedSeq = r.seq;
      break;
    }
    case 'revoke': {
      target = b.deviceId;
      const m = s.members[b.deviceId];
      if (!m || !m.active) fail('target', 'no such active device');
      if (!byRecovery && !authorIsAdmin && r.author !== b.deviceId) fail('authority', 'only an admin, a recovery key or the device itself may revoke');
      m.active = false; m.revokedSeq = r.seq; m.revokedBy = r.author; m.revokeReason = b.reason;
      if (!activeAdmins(s).length) fail('admin', 'the circle would have no admin');
      break;
    }
    case 'epoch':
      needAdmin();
      break;
    case 'recovery-key': {
      needAdmin();
      target = b.keyId;
      if (recoveryKeyId(fromB64u(b.signingKey)) !== b.keyId) fail('recovery', 'key id does not match the key');
      if (s.recoveryKeys[b.keyId]) fail('duplicate', 'recovery key already registered');
      s.recoveryKeys[b.keyId] = { keyId: b.keyId, signingKey: b.signingKey, active: true, addedBy: r.author, addedSeq: r.seq };
      break;
    }
    case 'recovery-key-revoke': {
      target = b.keyId;
      const k = s.recoveryKeys[b.keyId];
      if (!k || !k.active) fail('target', 'no such active recovery key');
      if (!(authorIsAdmin || (byRecovery && r.author === b.keyId))) fail('authority', 'only an admin or the key itself');
      k.active = false;
      break;
    }
  }
  s.seq = r.seq;
  s.epoch = r.epoch;
  s.headHash = recordHash(r);
  if (r.epoch !== state.epoch) s.epochOpenedBy[String(r.epoch)] = { hash: s.headHash, author: r.author, authorKind: r.authorKind };
  s.history.push({ seq: r.seq, at: r.at, type: b.type, author: r.author, authorKind: r.authorKind, target, epoch: r.epoch });
  return s;
}

/**
 * Verifies a whole log from its genesis. With expectedGenesis (the hash this device pinned when it joined),
 * a log that starts anywhere else is refused.
 */
export function verifyLog(records: unknown[], opts: { expectedGenesis?: string } = {}): CircleState {
  if (!Array.isArray(records) || !records.length) throw new CircleLogError('empty', -1, 'empty log');
  let state: CircleState | null = null;
  for (const r of records) state = applyRecord(state, r);
  const s = state as CircleState;
  if (opts.expectedGenesis && s.genesisHash !== opts.expectedGenesis) throw new CircleLogError('genesis', 0, 'log does not start at the pinned genesis');
  return s;
}

/** Checks that `next` extends `current` (same prefix) and returns the new state; refuses forks and rollbacks. */
export function extendLog(current: CircleRecord[], next: unknown[], opts: { expectedGenesis?: string } = {}): CircleState {
  if (!Array.isArray(next) || next.length < current.length) throw new CircleLogError('rollback', next?.length ?? -1, 'received log is shorter than ours');
  for (let i = 0; i < current.length; i++) {
    if (recordHash(current[i]) !== recordHash(checkRecordShape(next[i]))) throw new CircleLogError('fork', i, 'received log differs from ours');
  }
  return verifyLog(next, opts);
}
