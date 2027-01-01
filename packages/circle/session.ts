// FDAIE Circle: sessions between paired devices over Noise KK (docs/ecosystem/CRYPTOGRAPHIC-PROTOCOL.md).
//
// Both sides already know each other's static X25519 key from the circle log, so KK authenticates both
// in one round trip and gives forward secrecy from the ephemeral keys. A device that is not an active
// member of the local log (revoked, unknown or rotated away) is refused before any key is used.
// Transport-agnostic: every function takes and returns whole messages as bytes.
import { canonicalBytes, concat, fromB64u, parseCanonical, utf8 } from './bytes';
import type { DeviceIdentity } from './identity';
import type { CircleState } from './log';
import { CipherState, HandshakeState, MAX_MESSAGE_LEN, NoiseError, PRODUCTION_PROTOCOLS } from './noise';
import { TAG_LEN } from './primitives';
import type { RandomSource } from './random';

export const SESSION_VERSION = 1;

const F_HELLO = 0x10, F_KK1 = 0x11, F_KK2 = 0x12, F_DATA = 0x13;
const L_SESSION = utf8('FDAIE-Circle/session/v1\0');

export class SessionError extends Error {
  constructor(public readonly code: 'frame' | 'version' | 'circle' | 'not-member' | 'self' | 'handshake' | 'state' | 'decrypt' | 'length', message: string) {
    super(message);
    this.name = 'SessionError';
  }
}

export type LogHead = { seq: number; head: string; epoch: number };

type Hello = { v: number; circle: string; from: string; to: string };

const frame = (type: number, body: Uint8Array) => concat(new Uint8Array([type]), body);

function unframe(f: Uint8Array, type: number): Uint8Array {
  if (!(f instanceof Uint8Array) || f.length < 1 || f[0] !== type) throw new SessionError('frame', 'unexpected frame');
  return f.slice(1);
}

const headOf = (s: CircleState): LogHead => ({ seq: s.seq, head: s.headHash, epoch: s.epoch });

function parseHead(b: Uint8Array): LogHead {
  const h = parseCanonical(b) as LogHead;
  if (!h || !Number.isSafeInteger(h.seq) || typeof h.head !== 'string' || !/^[0-9a-f]{64}$/.test(h.head) || !Number.isSafeInteger(h.epoch)) throw new SessionError('frame', 'bad log head');
  return h;
}

function staticKeyOf(state: CircleState, id: string): Uint8Array {
  const m = state.members[id];
  if (!m || !m.active) throw new SessionError('not-member', 'peer is not an active member of this circle');
  return fromB64u(m.staticKey);
}

/** An established session. Messages must arrive in order (a stream, or a datagram transport that orders). */
export class CircleSession {
  constructor(
    readonly peerId: string,
    readonly handshakeHash: Uint8Array,
    readonly peerHead: LogHead,
    private readonly tx: CipherState,
    private readonly rx: CipherState,
  ) {}

  send(plaintext: Uint8Array): Uint8Array {
    if (plaintext.length > MAX_MESSAGE_LEN - TAG_LEN - 1) throw new SessionError('length', 'message too long; split it');
    return frame(F_DATA, this.tx.encryptWithAd(new Uint8Array([F_DATA]), plaintext));
  }

  receive(f: Uint8Array): Uint8Array {
    const body = unframe(f, F_DATA);
    try { return this.rx.decryptWithAd(new Uint8Array([F_DATA]), body); } catch (e) {
      throw new SessionError('decrypt', e instanceof NoiseError ? e.message : 'message rejected');
    }
  }
}

/** The device that opens the session. */
export class SessionInitiator {
  private hs: HandshakeState | null = null;

  constructor(private readonly o: { identity: DeviceIdentity; state: CircleState; peerId: string; random: RandomSource }) {}

  start(): Uint8Array[] {
    const { identity, state, peerId, random } = this.o;
    if (peerId === identity.deviceId) throw new SessionError('self', 'cannot open a session with itself');
    if (!state.members[identity.deviceId]?.active) throw new SessionError('not-member', 'this device is not an active member');
    const rs = staticKeyOf(state, peerId);
    const hello: Hello = { v: SESSION_VERSION, circle: state.circleId, from: identity.deviceId, to: peerId };
    const helloBytes = canonicalBytes(hello);
    this.hs = new HandshakeState({
      protocolName: PRODUCTION_PROTOCOLS.session, initiator: true, prologue: concat(L_SESSION, helloBytes),
      s: identity.noiseStatic(), rs, random,
    });
    const m1 = this.hs.writeMessage(canonicalBytes(headOf(state))).message;
    return [frame(F_HELLO, helloBytes), frame(F_KK1, m1)];
  }

  /** Reads the responder's reply and returns the session. */
  finish(f: Uint8Array): CircleSession {
    if (!this.hs) throw new SessionError('state', 'start() first');
    let out;
    try { out = this.hs.readMessage(unframe(f, F_KK2)); } catch (e) {
      if (e instanceof SessionError) throw e;
      throw new SessionError('handshake', 'responder failed authentication');
    }
    const r = out.result!;
    return new CircleSession(this.o.peerId, r.handshakeHash, parseHead(out.payload), r.send, r.receive);
  }
}

/** The device that accepts a session: checks the hello against its own log, then runs KK. */
export class SessionResponder {
  private hs: HandshakeState | null = null;
  private peer: string | null = null;

  constructor(private readonly o: { identity: DeviceIdentity; state: CircleState; random: RandomSource }) {}

  /** Reads the hello; returns the claimed peer id so the caller can decide (rate limits, logging). */
  hello(f: Uint8Array): string {
    const { identity, state, random } = this.o;
    const helloBytes = unframe(f, F_HELLO);
    let hello: Hello;
    try { hello = parseCanonical(helloBytes) as Hello; } catch { throw new SessionError('frame', 'bad hello'); }
    if (!hello || hello.v !== SESSION_VERSION) throw new SessionError('version', 'unsupported session version');
    if (hello.circle !== state.circleId) throw new SessionError('circle', 'hello for another circle');
    if (hello.to !== identity.deviceId) throw new SessionError('frame', 'hello for another device');
    if (hello.from === identity.deviceId) throw new SessionError('self', 'hello from itself');
    if (!state.members[identity.deviceId]?.active) throw new SessionError('not-member', 'this device is not an active member');
    const rs = staticKeyOf(state, hello.from);
    this.peer = hello.from;
    this.hs = new HandshakeState({
      protocolName: PRODUCTION_PROTOCOLS.session, initiator: false, prologue: concat(L_SESSION, helloBytes),
      s: identity.noiseStatic(), rs, random,
    });
    return hello.from;
  }

  /** Reads the first KK message and returns the reply and the session. */
  accept(f: Uint8Array): { reply: Uint8Array; session: CircleSession } {
    if (!this.hs || !this.peer) throw new SessionError('state', 'hello() first');
    let payload: Uint8Array;
    try { payload = this.hs.readMessage(unframe(f, F_KK1)).payload; } catch (e) {
      if (e instanceof SessionError) throw e;
      throw new SessionError('handshake', 'initiator failed authentication');
    }
    const peerHead = parseHead(payload);
    const out = this.hs.writeMessage(canonicalBytes(headOf(this.o.state)));
    const r = out.result!;
    return { reply: frame(F_KK2, out.message), session: new CircleSession(this.peer, r.handshakeHash, peerHead, r.send, r.receive) };
  }
}
