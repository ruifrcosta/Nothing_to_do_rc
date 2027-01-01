// FDAIE Circle: pairing a new device (docs/ecosystem/DEVICE-PAIRING.md).
//
// The device already in the circle (inviter, Noise responder) shows a QR code with a one-time 256-bit
// secret, its device id, the hash of its static key, a nonce and an expiry 5 minutes ahead. The new device
// (joiner, Noise initiator) reads it and runs Noise XXpsk3 with the secret as the PSK. Without a QR the
// two run plain Noise XX and the people compare the 6 digits on both screens.
// In both modes the 6 digits use a commitment (the inviter commits to a random value before it sees the
// joiner's) so a man in the middle cannot grind keys to make two sessions show the same digits.
// The result is an "add" record signed by the inviter, and the log and the current epoch key for the joiner.
// Transport-agnostic: every step takes and returns whole frames as bytes.
import { canonicalBytes, concat, fromB64u, parseCanonical, readU64be, toB64u, toHex, u64be, utf8 } from './bytes';
import { encodeEpochKey, acceptEpochKey, type EpochKey } from './epoch';
import { deriveDeviceId, fingerprintDigits, isDeviceId, staticKeyHash, verifyBinding, type DeviceIdentity } from './identity';
import { appendRecord, cleanName, deviceSigner, isActiveAdmin, verifyLog, DEFAULT_CAPABILITIES, ROLES, type Capability, type CircleRecord, type CircleState, type Role } from './log';
import { CipherState, HandshakeState, MAX_MESSAGE_LEN, NoiseError, PRODUCTION_PROTOCOLS } from './noise';
import { TAG_LEN, bytesEqual, sha256 } from './primitives';
import type { RandomSource } from './random';

export const PAIRING_VERSION = 1;
export const SUPPORTED_VERSIONS = [1];
export const QR_PREFIX = 'fdaie-circle:1:';
export const QR_TTL_MS = 5 * 60 * 1000;
/** Tolerance for the joiner's clock when it checks a QR's expiry. The inviter's clock is the one that decides. */
export const CLOCK_SKEW_MS = 60 * 1000;
export const MAX_FAILED_ATTEMPTS = 3;
/** A handshake that stalls this long may be replaced by a new hello (a half-open attempt must not block the code). */
export const HANDSHAKE_STALL_MS = 30 * 1000;

const QR_LEN = 122;
const FLAG_PSK = 1;

const F_HELLO = 0x01, F_M1 = 0x02, F_M2 = 0x03, F_M3 = 0x04, F_REVEAL = 0x05, F_CONFIRM = 0x06, F_WELCOME = 0x07;

const L_PAIR = utf8('FDAIE-Circle/pair/v1\0');
const L_COMMIT = utf8('FDAIE-Circle/v1/sas-commit\0');
const L_SAS = utf8('FDAIE-Circle/v1/sas\0');
const L_QR = utf8('FDAIE-Circle/v1/qr\0');

export type PairingErrorCode =
  | 'format' | 'version' | 'expired' | 'validity' | 'mode' | 'unknown-invitation' | 'replay' | 'busy' | 'locked'
  | 'fingerprint' | 'identity' | 'handshake' | 'commitment' | 'state' | 'not-admin' | 'already-member' | 'rejected' | 'welcome' | 'length';

export class PairingError extends Error {
  constructor(public readonly code: PairingErrorCode, message: string) {
    super(message);
    this.name = 'PairingError';
  }
}

// ---------------------------------------------------------------- QR payload

export type QrPayload = {
  version: 1;
  circleId: string;
  deviceId: string;
  staticKeyHash: Uint8Array;
  secret: Uint8Array;
  nonce: Uint8Array;
  expiresAt: number;
};

/** Fixed layout, 122 bytes: version, flags, circle id, device id, static key hash, secret, nonce, expiry (ms, big-endian). */
export function encodeQr(p: QrPayload): { text: string; bytes: Uint8Array } {
  const bytes = concat(
    new Uint8Array([p.version, FLAG_PSK]), hexBytes(p.circleId, 16), hexBytes(p.deviceId, 16),
    p.staticKeyHash, p.secret, p.nonce, u64be(p.expiresAt),
  );
  if (bytes.length !== QR_LEN) throw new Error('bad QR field lengths');
  return { text: QR_PREFIX + toB64u(bytes), bytes };
}

function hexBytes(h: string, len: number): Uint8Array {
  if (!new RegExp(`^[0-9a-f]{${len * 2}}$`).test(h)) throw new Error('bad hex field');
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export type ParsedQr = { qr: QrPayload; bytes: Uint8Array };

/** Parses and checks a scanned QR text. Throws PairingError with the reason. */
export function parseQr(text: string, now: number): ParsedQr {
  if (typeof text !== 'string') throw new PairingError('format', 'not a Circle code');
  const t = text.trim();
  if (!t.startsWith('fdaie-circle:')) throw new PairingError('format', 'not a Circle code');
  if (!t.startsWith(QR_PREFIX)) throw new PairingError('version', 'code from a newer or older version');
  let bytes: Uint8Array;
  try { bytes = fromB64u(t.slice(QR_PREFIX.length)); } catch { throw new PairingError('format', 'damaged code'); }
  if (bytes.length !== QR_LEN) throw new PairingError('format', 'damaged code');
  if (bytes[0] !== PAIRING_VERSION) throw new PairingError('version', 'unsupported code version');
  if (bytes[1] !== FLAG_PSK) throw new PairingError('format', 'unknown code flags');
  const qr: QrPayload = {
    version: 1,
    circleId: toHex(bytes.slice(2, 18)),
    deviceId: toHex(bytes.slice(18, 34)),
    staticKeyHash: bytes.slice(34, 66),
    secret: bytes.slice(66, 98),
    nonce: bytes.slice(98, 114),
    expiresAt: readU64be(bytes, 114),
  };
  if (now > qr.expiresAt) throw new PairingError('expired', 'code expired');
  if (qr.expiresAt - now > QR_TTL_MS + CLOCK_SKEW_MS) throw new PairingError('validity', 'code claims a validity longer than 5 minutes');
  return { qr, bytes };
}

// ---------------------------------------------------------------- replay cache

/** One-time values already used (QR nonces). Serialisable so it survives a restart of the app. */
export class ReplayCache {
  private readonly seen = new Map<string, number>();

  constructor(entries: [string, number][] = []) { for (const [k, v] of entries) this.seen.set(k, v); }

  has(id: string, now: number) { this.prune(now); return this.seen.has(id); }

  /** Remembers id until `until` (ms), at least the QR lifetime. */
  add(id: string, until: number) { this.seen.set(id, until); }

  prune(now: number) { for (const [k, v] of this.seen) if (v < now) this.seen.delete(k); }

  toJSON(): [string, number][] { return [...this.seen.entries()]; }
}

// ---------------------------------------------------------------- short authentication string

/** Six digits from the handshake hash and both revealed values, shown as "123 456". */
export function sasDigits(handshakeHash: Uint8Array, joinerNonce: Uint8Array, inviterNonce: Uint8Array): string {
  const h = sha256(concat(L_SAS, handshakeHash, joinerNonce, inviterNonce));
  const n = ((h[0] << 24) >>> 0) + (h[1] << 16) + (h[2] << 8) + h[3];
  const d = String(n % 1000000).padStart(6, '0');
  return `${d.slice(0, 3)} ${d.slice(3)}`;
}

const commitment = (nonce: Uint8Array) => sha256(concat(L_COMMIT, nonce));

// ---------------------------------------------------------------- shared pieces

export type PairingMode = 'qr' | 'sas';

type Hello = { v: number; offered: number[]; mode: PairingMode; invite: string | null; protocol: string };

const frame = (type: number, body: Uint8Array) => concat(new Uint8Array([type]), body);

function unframe(f: Uint8Array, type: number): Uint8Array {
  if (!(f instanceof Uint8Array) || f.length < 1) throw new PairingError('format', 'empty frame');
  if (f[0] !== type) throw new PairingError('state', `unexpected frame ${f[0]}`);
  if (f.length > MAX_MESSAGE_LEN + 1) throw new PairingError('length', 'frame too long');
  return f.slice(1);
}

const protocolFor = (mode: PairingMode) => (mode === 'qr' ? PRODUCTION_PROTOCOLS.pairQr : PRODUCTION_PROTOCOLS.pairSas);

/**
 * The prologue binds everything exchanged before the handshake: the versions offered and chosen, the
 * mode, the protocol name and the hash of the QR's public fields. An attacker who edits the hello (to offer an old
 * version, drop the PSK, or point at another code) makes the two prologues differ and the handshake fail.
 */
function prologue(hello: Hello, qrBytes: Uint8Array | null): Uint8Array {
  return concat(L_PAIR, canonicalBytes({
    offered: hello.offered, selected: PAIRING_VERSION, mode: hello.mode, protocol: hello.protocol,
    qr: qrBytes ? qrDigest(qrBytes) : null,
  }));
}

/** Hash of the public QR fields. The secret is zeroed first, so the prologue never depends on the PSK. */
function qrDigest(qrBytes: Uint8Array): string {
  const pub = qrBytes.slice();
  pub.fill(0, 66, 98);
  return toHex(sha256(concat(L_QR, pub)));
}

type InviterHello = { deviceId: string; circleId: string; name: string; signingKey: string; binding: string; commit: string };
type JoinerHello = { deviceId: string; name: string; role: Role; signingKey: string; binding: string; nonce: string };

function sealed(tx: CipherState, type: number, body: unknown): Uint8Array {
  const pt = canonicalBytes(body);
  if (pt.length > MAX_MESSAGE_LEN - TAG_LEN) throw new PairingError('length', 'message too long for one frame');
  return frame(type, tx.encryptWithAd(new Uint8Array([type]), pt));
}

function opened<T>(rx: CipherState, type: number, f: Uint8Array): T {
  const body = unframe(f, type);
  let pt: Uint8Array;
  try { pt = rx.decryptWithAd(new Uint8Array([type]), body); } catch { throw new PairingError('handshake', 'message failed authentication'); }
  try { return parseCanonical(pt) as T; } catch { throw new PairingError('format', 'bad message'); }
}

export type PeerSummary = { deviceId: string; name: string; fingerprint: string; role?: Role };

// ---------------------------------------------------------------- inviter

type Invitation = { mode: PairingMode; qrBytes: Uint8Array | null; psk: Uint8Array | null; nonceHex: string | null; expiresAt: number; failures: number };

type InviterPhase = 'idle' | 'handshake' | 'verify' | 'done' | 'failed';

/**
 * The device already in the circle. One invitation at a time; one pairing per invitation.
 * Call createQrInvitation() or startSasInvitation(), pass every received frame to receive(), send what it
 * returns, show sas() to the person, then call confirm() when the person says the digits match.
 */
export class PairingInviter {
  private inv: Invitation | null = null;
  private phase: InviterPhase = 'idle';
  private hs: HandshakeState | null = null;
  private hello: Hello | null = null;
  private tx: CipherState | null = null;
  private rx: CipherState | null = null;
  private h: Uint8Array | null = null;
  private myNonce: Uint8Array | null = null;
  private joiner: (JoinerHello & { staticKey: Uint8Array; nonceBytes: Uint8Array }) | null = null;
  private localOk = false;
  private remoteOk = false;
  private startedAt = 0;
  private state: CircleState;
  private records: CircleRecord[];
  private pendingEpochKey: EpochKey | null = null;
  private lastRecord: CircleRecord | null = null;

  /** records: this device's full, verified circle log. */
  constructor(private readonly o: {
    identity: DeviceIdentity; records: CircleRecord[]; name: string; random: RandomSource; now: () => number; replay: ReplayCache;
  }) {
    this.records = [...o.records];
    this.state = verifyLog(this.records);
    if (!isActiveAdmin(this.state, o.identity.deviceId)) throw new PairingError('not-admin', 'only an admin device can invite');
  }

  private reset(phase: InviterPhase = 'idle') {
    this.phase = phase; this.hs = null; this.hello = null; this.tx = null; this.rx = null; this.h = null;
    this.myNonce = null; this.joiner = null; this.localOk = false; this.remoteOk = false;
  }

  /** New QR invitation; any earlier invitation stops working. */
  createQrInvitation(): { text: string; expiresAt: number } {
    const { identity, random, now } = this.o;
    const expiresAt = now() + QR_TTL_MS;
    const { text, bytes } = encodeQr({
      version: 1, circleId: this.state.circleId, deviceId: identity.deviceId, staticKeyHash: staticKeyHash(identity.staticKey),
      secret: random(32), nonce: random(16), expiresAt,
    });
    this.reset();
    this.inv = { mode: 'qr', qrBytes: bytes, psk: bytes.slice(66, 98), nonceHex: toHex(bytes.slice(98, 114)), expiresAt, failures: 0 };
    return { text, expiresAt };
  }

  /** Pairing without a QR on the local network: plain XX, the 6 digits are the only check. */
  startSasInvitation(): { expiresAt: number } {
    const expiresAt = this.o.now() + QR_TTL_MS;
    this.reset();
    this.inv = { mode: 'sas', qrBytes: null, psk: null, nonceHex: null, expiresAt, failures: 0 };
    return { expiresAt };
  }

  cancel() { this.burn(); }

  phaseNow() { return this.phase; }

  private burn() {
    if (this.inv?.nonceHex) this.o.replay.add(this.inv.nonceHex, this.inv.expiresAt + QR_TTL_MS);
    this.inv = null;
  }

  private fail(code: PairingErrorCode, msg: string, countsAsAttempt = true): never {
    if (this.inv && countsAsAttempt) {
      this.inv.failures++;
      if (this.inv.failures >= MAX_FAILED_ATTEMPTS) this.burn();
    }
    this.reset(this.inv ? 'idle' : 'failed');
    throw new PairingError(code, msg);
  }

  private checkLive() {
    if (!this.inv) throw new PairingError('unknown-invitation', 'no open invitation');
    if (this.o.now() > this.inv.expiresAt) { this.burn(); this.reset('failed'); throw new PairingError('expired', 'invitation expired'); }
  }

  receive(f: Uint8Array): Uint8Array[] {
    if (!(f instanceof Uint8Array) || !f.length) throw new PairingError('format', 'empty frame');
    switch (f[0]) {
      case F_HELLO: return this.onHello(f);
      case F_M1: return this.onM1(f);
      case F_M3: return this.onM3(f);
      case F_CONFIRM: return this.onConfirm(f);
      default: throw new PairingError('state', 'unexpected frame');
    }
  }

  private onHello(f: Uint8Array): Uint8Array[] {
    this.checkLive();
    if (this.phase === 'handshake' && this.o.now() - this.startedAt > HANDSHAKE_STALL_MS) this.reset();
    if (this.phase !== 'idle') throw new PairingError('busy', 'a pairing is already in progress');
    let hello: Hello;
    try { hello = parseCanonical(unframe(f, F_HELLO)) as Hello; } catch { throw new PairingError('format', 'bad hello'); }
    if (!hello || !Array.isArray(hello.offered) || !hello.offered.includes(PAIRING_VERSION)) throw new PairingError('version', 'no common version');
    if (hello.v !== PAIRING_VERSION) throw new PairingError('version', 'unsupported hello version');
    const inv = this.inv!;
    if (hello.mode !== inv.mode || hello.protocol !== protocolFor(inv.mode)) this.fail('mode', 'pairing mode does not match the invitation');
    if (inv.mode === 'qr') {
      if (hello.invite !== inv.nonceHex) throw new PairingError('unknown-invitation', 'code is not the one on this screen');
      if (this.o.replay.has(inv.nonceHex!, this.o.now())) throw new PairingError('replay', 'code already used');
    } else if (hello.invite !== null) this.fail('mode', 'unexpected invitation id');
    this.hello = hello;
    this.hs = new HandshakeState({
      protocolName: protocolFor(inv.mode), initiator: false, prologue: prologue(hello, inv.qrBytes),
      s: this.o.identity.noiseStatic(), psks: inv.psk ? [inv.psk] : [], random: this.o.random,
    });
    this.phase = 'handshake';
    this.startedAt = this.o.now();
    return [];
  }

  private onM1(f: Uint8Array): Uint8Array[] {
    this.checkLive();
    if (this.phase !== 'handshake' || !this.hs) throw new PairingError('state', 'hello first');
    try { this.hs.readMessage(unframe(f, F_M1)); } catch { this.fail('handshake', 'first message rejected'); }
    this.myNonce = this.o.random(32);
    const { identity } = this.o;
    const payload: InviterHello = {
      deviceId: identity.deviceId, circleId: this.state.circleId, name: cleanName(this.o.name),
      signingKey: toB64u(identity.signingKey), binding: toB64u(identity.binding), commit: toB64u(commitment(this.myNonce)),
    };
    const m2 = this.hs.writeMessage(canonicalBytes(payload)).message;
    return [frame(F_M2, m2)];
  }

  private onM3(f: Uint8Array): Uint8Array[] {
    this.checkLive();
    if (this.phase !== 'handshake' || !this.hs) throw new PairingError('state', 'not expecting the third message');
    let out;
    try { out = this.hs.readMessage(unframe(f, F_M3)); } catch (e) {
      // Wrong PSK (someone who did not read this QR), tampering or a replayed message.
      this.fail('handshake', e instanceof NoiseError ? 'joiner failed authentication' : 'bad third message');
    }
    const result = out.result!;
    const staticKey = result.remoteStatic!;
    let j: JoinerHello;
    try { j = parseCanonical(out.payload) as JoinerHello; } catch { this.fail('format', 'bad joiner hello'); }
    let signingKey: Uint8Array, binding: Uint8Array, nonceBytes: Uint8Array;
    try { signingKey = fromB64u(j.signingKey); binding = fromB64u(j.binding); nonceBytes = fromB64u(j.nonce); } catch { this.fail('format', 'bad joiner keys'); }
    if (!isDeviceId(j.deviceId) || deriveDeviceId(signingKey) !== j.deviceId || !verifyBinding(j.deviceId, signingKey, staticKey, binding)) this.fail('identity', 'joiner identity does not verify');
    if (nonceBytes.length !== 32) this.fail('format', 'bad joiner nonce');
    if (!(ROLES as readonly string[]).includes(j.role) || j.role === 'anchor') this.fail('format', 'bad role');
    try { cleanName(j.name); } catch { this.fail('format', 'bad name'); }
    if (this.state.members[j.deviceId]) this.fail('already-member', 'this device is or was already in the circle');
    // The handshake completed with the right secret: the invitation is spent, whatever happens next.
    this.burn();
    this.tx = result.send; this.rx = result.receive; this.h = result.handshakeHash;
    this.joiner = { ...j, name: cleanName(j.name), staticKey, nonceBytes };
    this.phase = 'verify';
    return [sealed(this.tx, F_REVEAL, { nonce: toB64u(this.myNonce!) })];
  }

  /** Six digits to show next to the joiner's name; null until the handshake is done. */
  sas(): string | null {
    if (this.phase !== 'verify' || !this.h || !this.joiner || !this.myNonce) return null;
    return sasDigits(this.h, this.joiner.nonceBytes, this.myNonce);
  }

  joinerSummary(): PeerSummary | null {
    if (!this.joiner) return null;
    return { deviceId: this.joiner.deviceId, name: this.joiner.name, role: this.joiner.role, fingerprint: fingerprintDigits(fromB64u(this.joiner.signingKey), this.joiner.staticKey) };
  }

  private onConfirm(f: Uint8Array): Uint8Array[] {
    if (this.phase !== 'verify' || !this.rx) throw new PairingError('state', 'not expecting a confirmation');
    const c = opened<{ ok?: unknown }>(this.rx, F_CONFIRM, f);
    if (c.ok !== true) { this.reset('failed'); throw new PairingError('rejected', 'the new device said the digits do not match'); }
    this.remoteOk = true;
    return this.localOk ? this.welcome() : [];
  }

  /**
   * The person on this device says the digits match. When the other device has said so too, signs the
   * membership record and returns it with the welcome frame (log and current epoch key).
   */
  confirm(epochKey: EpochKey | null): { frames: Uint8Array[]; record: CircleRecord | null; state: CircleState } {
    if (this.phase !== 'verify') throw new PairingError('state', 'nothing to confirm');
    this.localOk = true;
    this.pendingEpochKey = epochKey;
    if (!this.remoteOk) return { frames: [], record: null, state: this.state };
    const frames = this.welcome();
    return { frames, record: this.lastRecord, state: this.state };
  }

  /** The person says the digits differ: the pairing ends and the invitation is already spent. */
  reject() { this.reset('failed'); }

  private welcome(): Uint8Array[] {
    if (!this.joiner || !this.tx) throw new PairingError('state', 'no joiner');
    const j = this.joiner;
    const record = appendRecord(this.state, deviceSigner(this.o.identity), {
      type: 'add',
      member: {
        deviceId: j.deviceId, name: j.name, role: j.role, capabilities: [...DEFAULT_CAPABILITIES[j.role]].sort() as Capability[],
        signingKey: j.signingKey, staticKey: toB64u(j.staticKey), binding: j.binding,
      },
    }, this.o.now());
    const records = [...this.records, record];
    this.state = verifyLog(records);
    this.records = records;
    this.lastRecord = record;
    const epochKey = this.pendingEpochKey && this.pendingEpochKey.epoch === this.state.epoch ? encodeEpochKey(this.pendingEpochKey) : null;
    const f = sealed(this.tx, F_WELCOME, { log: records, epochKey: epochKey ? toB64u(epochKey) : null });
    this.phase = 'done';
    return [f];
  }

  /** The log after the pairing (with the new add record once confirmed). */
  currentLog() { return [...this.records]; }
}

// ---------------------------------------------------------------- joiner

type JoinerPhase = 'new' | 'sent' | 'awaiting-reveal' | 'verify' | 'confirmed' | 'done' | 'failed';

export type JoinResult = { records: CircleRecord[]; state: CircleState; epochKey: EpochKey | null };

/**
 * The new device. start() returns the hello and first handshake message; pass every received frame to
 * receive(); show sas() and the inviter's summary; call confirm() when the person says the digits match.
 */
export class PairingJoiner {
  private phase: JoinerPhase = 'new';
  private hs: HandshakeState | null = null;
  private tx: CipherState | null = null;
  private rx: CipherState | null = null;
  private h: Uint8Array | null = null;
  private myNonce: Uint8Array | null = null;
  private commit: Uint8Array | null = null;
  private inviter: (InviterHello & { staticKey: Uint8Array }) | null = null;
  private digits: string | null = null;
  private readonly mode: PairingMode;
  private readonly parsed: ParsedQr | null;

  constructor(private readonly o: {
    identity: DeviceIdentity; name: string; role: Exclude<Role, 'anchor'>; random: RandomSource; now: () => number;
    /** Scanned QR text; omit for pairing by digits only. */
    qrText?: string;
  }) {
    this.parsed = o.qrText !== undefined ? parseQr(o.qrText, o.now()) : null;
    this.mode = this.parsed ? 'qr' : 'sas';
  }

  private fail(code: PairingErrorCode, msg: string): never {
    this.phase = 'failed';
    throw new PairingError(code, msg);
  }

  start(): Uint8Array[] {
    if (this.phase !== 'new') throw new PairingError('state', 'already started');
    const hello: Hello = {
      v: PAIRING_VERSION, offered: SUPPORTED_VERSIONS, mode: this.mode, protocol: protocolFor(this.mode),
      invite: this.parsed ? toHex(this.parsed.qr.nonce) : null,
    };
    this.hs = new HandshakeState({
      protocolName: protocolFor(this.mode), initiator: true, prologue: prologue(hello, this.parsed?.bytes ?? null),
      s: this.o.identity.noiseStatic(), psks: this.parsed ? [this.parsed.qr.secret] : [], random: this.o.random,
    });
    const m1 = this.hs.writeMessage(new Uint8Array(0)).message;
    this.phase = 'sent';
    return [frame(F_HELLO, canonicalBytes(hello)), frame(F_M1, m1)];
  }

  receive(f: Uint8Array): Uint8Array[] {
    if (!(f instanceof Uint8Array) || !f.length) throw new PairingError('format', 'empty frame');
    switch (f[0]) {
      case F_M2: return this.onM2(f);
      case F_REVEAL: this.onReveal(f); return [];
      case F_WELCOME: throw new PairingError('state', 'use receiveWelcome() for the welcome frame');
      default: throw new PairingError('state', 'unexpected frame');
    }
  }

  private onM2(f: Uint8Array): Uint8Array[] {
    if (this.phase !== 'sent' || !this.hs) throw new PairingError('state', 'not expecting the second message');
    let payload: Uint8Array;
    try { payload = this.hs.readMessage(unframe(f, F_M2)).payload; } catch { this.fail('handshake', 'inviter failed authentication'); }
    const rs = this.hs.remoteStatic()!;
    // QR substitution or a man in the middle: the static key must be the one the QR names.
    if (this.parsed && !bytesEqual(staticKeyHash(rs), this.parsed.qr.staticKeyHash)) this.fail('fingerprint', 'the device answering is not the one that showed the code');
    let p: InviterHello;
    try { p = parseCanonical(payload) as InviterHello; } catch { this.fail('format', 'bad inviter hello'); }
    let signingKey: Uint8Array, binding: Uint8Array, commit: Uint8Array;
    try { signingKey = fromB64u(p.signingKey); binding = fromB64u(p.binding); commit = fromB64u(p.commit); } catch { this.fail('format', 'bad inviter keys'); }
    if (!isDeviceId(p.deviceId) || !verifyBinding(p.deviceId, signingKey, rs, binding)) this.fail('identity', 'inviter identity does not verify');
    if (commit.length !== 32) this.fail('format', 'bad commitment');
    if (this.parsed && (p.deviceId !== this.parsed.qr.deviceId || p.circleId !== this.parsed.qr.circleId)) this.fail('fingerprint', 'device or circle differs from the code');
    try { cleanName(p.name); } catch { this.fail('format', 'bad inviter name'); }
    this.inviter = { ...p, staticKey: rs };
    this.commit = commit;
    this.myNonce = this.o.random(32);
    const { identity } = this.o;
    const mine: JoinerHello = {
      deviceId: identity.deviceId, name: cleanName(this.o.name), role: this.o.role,
      signingKey: toB64u(identity.signingKey), binding: toB64u(identity.binding), nonce: toB64u(this.myNonce),
    };
    const out = this.hs.writeMessage(canonicalBytes(mine));
    const r = out.result!;
    this.tx = r.send; this.rx = r.receive; this.h = r.handshakeHash;
    this.phase = 'awaiting-reveal';
    return [frame(F_M3, out.message)];
  }

  private onReveal(f: Uint8Array) {
    if (this.phase !== 'awaiting-reveal' || !this.rx) throw new PairingError('state', 'not expecting the reveal');
    const m = opened<{ nonce?: unknown }>(this.rx, F_REVEAL, f);
    let nonce: Uint8Array;
    try { nonce = fromB64u(String(m.nonce)); } catch { this.fail('format', 'bad reveal'); }
    if (nonce.length !== 32 || !bytesEqual(commitment(nonce), this.commit!)) this.fail('commitment', 'revealed value does not match the commitment');
    this.digits = sasDigits(this.h!, this.myNonce!, nonce);
    this.phase = 'verify';
  }

  sas(): string | null { return this.phase === 'verify' || this.phase === 'confirmed' ? this.digits : null; }

  inviterSummary(): PeerSummary | null {
    if (!this.inviter) return null;
    return { deviceId: this.inviter.deviceId, name: this.inviter.name, fingerprint: fingerprintDigits(fromB64u(this.inviter.signingKey), this.inviter.staticKey) };
  }

  /** The person says whether the digits on both screens are the same. */
  confirm(match: boolean): Uint8Array[] {
    if (this.phase !== 'verify' || !this.tx) throw new PairingError('state', 'nothing to confirm');
    const f = sealed(this.tx, F_CONFIRM, { ok: match });
    this.phase = match ? 'confirmed' : 'failed';
    return [f];
  }

  /** Verifies the log and the epoch key the inviter sent, and that this device was added as it asked. */
  receiveWelcome(f: Uint8Array): JoinResult {
    if (this.phase !== 'confirmed' || !this.rx || !this.inviter) throw new PairingError('state', 'not expecting the welcome');
    const w = opened<{ log?: unknown; epochKey?: unknown }>(this.rx, F_WELCOME, f);
    if (!Array.isArray(w.log)) this.fail('welcome', 'no log');
    let state: CircleState;
    try { state = verifyLog(w.log); } catch (e) { this.fail('welcome', `log does not verify: ${(e as Error).message}`); }
    const inv = this.inviter;
    if (this.parsed && state.circleId !== this.parsed.qr.circleId) this.fail('welcome', 'log of another circle');
    if (state.circleId !== inv.circleId) this.fail('welcome', 'log of another circle');
    const a = state.members[inv.deviceId];
    if (!a || !isActiveAdmin(state, inv.deviceId) || a.staticKey !== toB64u(inv.staticKey) || a.signingKey !== inv.signingKey) this.fail('welcome', 'inviter is not the admin device in the log');
    const records = w.log as CircleRecord[];
    const last = records[records.length - 1];
    const me = this.o.identity;
    const mine = state.members[me.deviceId];
    if (!last || last.body.type !== 'add' || last.author !== inv.deviceId || last.body.member.deviceId !== me.deviceId) this.fail('welcome', 'the last record does not add this device');
    if (!mine || !mine.active || mine.signingKey !== toB64u(me.signingKey) || mine.staticKey !== toB64u(me.staticKey) || mine.role !== this.o.role) this.fail('welcome', 'this device was added with other keys or role');
    let epochKey: EpochKey | null = null;
    if (w.epochKey !== null && w.epochKey !== undefined) {
      try { epochKey = acceptEpochKey(state, me.deviceId, inv.deviceId, fromB64u(String(w.epochKey))); } catch (e) { this.fail('welcome', `epoch key refused: ${(e as Error).message}`); }
    }
    this.phase = 'done';
    return { records, state, epochKey };
  }

  phaseNow() { return this.phase; }
}

/** Builds the QR payload fields that a person can check by eye next to the code. */
export const qrSummary = (p: ParsedQr) => ({ circleId: p.qr.circleId, deviceId: p.qr.deviceId, expiresAt: p.qr.expiresAt, staticKeyHashShort: toHex(p.qr.staticKeyHash.slice(0, 4)) });
