// FDAIE Circle: Noise Protocol Framework state machine (revision 34, 2018-07-11).
//
// Scope: DH 25519, cipher ChaChaPoly, hash SHA256; patterns NN, XX, KK and their psk variants that have
// published test vectors. Production code uses only XXpsk3, XX and KK (see PRODUCTION_PROTOCOLS).
// Each section below follows one section of the specification; primitives come from primitives.ts.
// Validated against the cacophony and snow vectors in vectors/noise-vectors.json (__tests__/circle-noise.test.ts).
import { concat } from './bytes';
import {
  DH_LEN, HASH_LEN, TAG_LEN, chachaPolyDecrypt, chachaPolyEncrypt, chachaPolyRekey, hkdfSha256, sha256,
  x25519KeyPair, x25519Shared, type DhKeyPair,
} from './primitives';
import type { RandomSource } from './random';

/** Spec 3: every Noise message is at most 65535 bytes. */
export const MAX_MESSAGE_LEN = 65535;
/**
 * Spec 5.1 reserves nonce 2^64-1. JavaScript numbers are exact only up to 2^53-1, so this implementation
 * stops there: a session must end or rekey long before (2^53 messages is not reachable in practice).
 */
const MAX_NONCE = Number.MAX_SAFE_INTEGER;

export class NoiseError extends Error {
  constructor(public readonly code: 'decrypt' | 'state' | 'length' | 'nonce' | 'pattern' | 'key', message: string) {
    super(message);
    this.name = 'NoiseError';
  }
}

// ---------------------------------------------------------------- 5.1 CipherState

export class CipherState {
  private k: Uint8Array | null = null;
  private n = 0;

  initializeKey(key: Uint8Array | null) {
    if (key && key.length !== 32) throw new NoiseError('key', 'cipher key must be 32 bytes');
    this.k = key ? key.slice() : null;
    this.n = 0;
  }

  hasKey() { return this.k !== null; }

  setNonce(n: number) {
    if (!Number.isSafeInteger(n) || n < 0) throw new NoiseError('nonce', 'invalid nonce');
    this.n = n;
  }

  /** Current nonce, exposed for tests that check nonces never repeat. */
  nonce() { return this.n; }

  encryptWithAd(ad: Uint8Array, plaintext: Uint8Array): Uint8Array {
    if (!this.k) return plaintext.slice();
    if (this.n >= MAX_NONCE) throw new NoiseError('nonce', 'nonce exhausted');
    const out = chachaPolyEncrypt(this.k, this.n, ad, plaintext);
    this.n++;
    return out;
  }

  /** On failure the nonce is not advanced (spec 5.1), so a forged message cannot desynchronise the session. */
  decryptWithAd(ad: Uint8Array, ciphertext: Uint8Array): Uint8Array {
    if (!this.k) return ciphertext.slice();
    if (this.n >= MAX_NONCE) throw new NoiseError('nonce', 'nonce exhausted');
    let out: Uint8Array;
    try { out = chachaPolyDecrypt(this.k, this.n, ad, ciphertext); } catch { throw new NoiseError('decrypt', 'message failed authentication'); }
    this.n++;
    return out;
  }

  /** Spec 11.3 Rekey(): k = REKEY(k); the nonce is unchanged. */
  rekey() {
    if (!this.k) throw new NoiseError('state', 'no key to rekey');
    this.k = chachaPolyRekey(this.k);
  }
}

// ---------------------------------------------------------------- 5.2 SymmetricState

/** Spec 4.3 HKDF with num_outputs 2 or 3: RFC 5869 with salt = chaining key and empty info. */
function noiseHkdf(ck: Uint8Array, ikm: Uint8Array, outputs: 2 | 3): Uint8Array[] {
  const okm = hkdfSha256(ikm, ck, new Uint8Array(0), HASH_LEN * outputs);
  const out: Uint8Array[] = [];
  for (let i = 0; i < outputs; i++) out.push(okm.slice(i * HASH_LEN, (i + 1) * HASH_LEN));
  return out;
}

export class SymmetricState {
  readonly cipher = new CipherState();
  private ck: Uint8Array;
  private h: Uint8Array;

  constructor(protocolName: string) {
    const name = new TextEncoder().encode(protocolName);
    if (name.length <= HASH_LEN) { this.h = new Uint8Array(HASH_LEN); this.h.set(name); }
    else this.h = sha256(name);
    this.ck = this.h.slice();
    this.cipher.initializeKey(null);
  }

  mixKey(ikm: Uint8Array) {
    const [ck, tempK] = noiseHkdf(this.ck, ikm, 2);
    this.ck = ck;
    this.cipher.initializeKey(tempK);
  }

  mixHash(data: Uint8Array) { this.h = sha256(concat(this.h, data)); }

  mixKeyAndHash(ikm: Uint8Array) {
    const [ck, tempH, tempK] = noiseHkdf(this.ck, ikm, 3);
    this.ck = ck;
    this.mixHash(tempH);
    this.cipher.initializeKey(tempK);
  }

  handshakeHash() { return this.h.slice(); }

  encryptAndHash(plaintext: Uint8Array): Uint8Array {
    const ct = this.cipher.encryptWithAd(this.h, plaintext);
    this.mixHash(ct);
    return ct;
  }

  decryptAndHash(ciphertext: Uint8Array): Uint8Array {
    const pt = this.cipher.decryptWithAd(this.h, ciphertext);
    this.mixHash(ciphertext);
    return pt;
  }

  split(): [CipherState, CipherState] {
    const [k1, k2] = noiseHkdf(this.ck, new Uint8Array(0), 2);
    const c1 = new CipherState(); c1.initializeKey(k1);
    const c2 = new CipherState(); c2.initializeKey(k2);
    return [c1, c2];
  }
}

// ---------------------------------------------------------------- 7 Handshake patterns

type Token = 'e' | 's' | 'ee' | 'es' | 'se' | 'ss' | 'psk';
type Pattern = { pre: { initiator: Token[]; responder: Token[] }; messages: Token[][] };

/** Spec 7.4 and 7.5, only the patterns this project needs or validates. */
const BASE_PATTERNS: Record<string, Pattern> = {
  NN: { pre: { initiator: [], responder: [] }, messages: [['e'], ['e', 'ee']] },
  XX: { pre: { initiator: [], responder: [] }, messages: [['e'], ['e', 'ee', 's', 'es'], ['s', 'se']] },
  KK: { pre: { initiator: ['s'], responder: ['s'] }, messages: [['e', 'es', 'ss'], ['e', 'ee', 'se']] },
};

const SUFFIX = '_25519_ChaChaPoly_SHA256';

/** Spec 9.2 and 10.2: pskN puts "psk" at the start of message 1 (N = 0) or at the end of message N. */
function resolvePattern(protocolName: string): { pattern: Pattern; psk: boolean } {
  const m = /^Noise_([A-Z]{2})((?:psk[0-9])(?:\+psk[0-9])*)?_25519_ChaChaPoly_SHA256$/.exec(protocolName);
  if (!m || !BASE_PATTERNS[m[1]]) throw new NoiseError('pattern', `unsupported protocol ${protocolName}`);
  const base = BASE_PATTERNS[m[1]];
  const messages = base.messages.map((x) => x.slice());
  const mods = m[2] ? m[2].split('+').map((x) => Number(x.slice(3))) : [];
  for (const n of mods) {
    if (n === 0) messages[0].unshift('psk');
    else if (n <= messages.length) messages[n - 1].push('psk');
    else throw new NoiseError('pattern', `psk${n} outside the pattern`);
  }
  return { pattern: { pre: base.pre, messages }, psk: mods.length > 0 };
}

/** The only protocol names the Circle uses outside tests. */
export const PRODUCTION_PROTOCOLS = {
  pairQr: `Noise_XXpsk3${SUFFIX}`,
  pairSas: `Noise_XX${SUFFIX}`,
  session: `Noise_KK${SUFFIX}`,
} as const;

// ---------------------------------------------------------------- 5.3 HandshakeState

export type HandshakeOptions = {
  protocolName: string;
  initiator: boolean;
  prologue: Uint8Array;
  /** Local static key pair (required by XX and KK). */
  s?: DhKeyPair;
  /** Remote static public key known in advance (KK). */
  rs?: Uint8Array;
  /** Pre-shared keys in the order they are used, 32 bytes each. */
  psks?: Uint8Array[];
  random: RandomSource;
  /** Fixed ephemeral key pair, for published test vectors only. */
  testEphemeral?: DhKeyPair;
};

export type HandshakeResult = {
  /** CipherState for messages this side sends. */
  send: CipherState;
  /** CipherState for messages this side receives. */
  receive: CipherState;
  handshakeHash: Uint8Array;
  remoteStatic: Uint8Array | null;
};

export class HandshakeState {
  private readonly ss: SymmetricState;
  private readonly pattern: Pattern;
  private readonly pskMode: boolean;
  private readonly initiator: boolean;
  private readonly random: RandomSource;
  private s: DhKeyPair | null;
  private e: DhKeyPair | null = null;
  private rs: Uint8Array | null;
  private re: Uint8Array | null = null;
  private psks: Uint8Array[];
  private testEphemeral: DhKeyPair | null;
  private index = 0;
  private failed = false;
  private result: HandshakeResult | null = null;

  constructor(o: HandshakeOptions) {
    const { pattern, psk } = resolvePattern(o.protocolName);
    this.pattern = pattern;
    this.pskMode = psk;
    this.initiator = o.initiator;
    this.random = o.random;
    this.s = o.s ?? null;
    this.rs = o.rs ?? null;
    this.psks = (o.psks ?? []).map((k) => {
      if (k.length !== 32) throw new NoiseError('key', 'psk must be 32 bytes');
      return k.slice();
    });
    const needed = pattern.messages.flat().filter((t) => t === 'psk').length;
    if (this.psks.length !== needed) throw new NoiseError('key', `protocol needs ${needed} psk`);
    this.testEphemeral = o.testEphemeral ?? null;

    this.ss = new SymmetricState(o.protocolName);
    this.ss.mixHash(o.prologue);
    // Pre-messages: initiator's first, then responder's (spec 5.3 Initialize).
    for (const [side, tokens] of [['initiator', pattern.pre.initiator], ['responder', pattern.pre.responder]] as const) {
      const mine = (side === 'initiator') === this.initiator;
      for (const t of tokens) {
        if (t !== 's') throw new NoiseError('pattern', 'only static pre-messages are supported');
        const key = mine ? this.s?.publicKey : this.rs;
        if (!key) throw new NoiseError('key', `pre-message needs the ${mine ? 'local' : 'remote'} static key`);
        this.ss.mixHash(key);
      }
    }
    if (pattern.messages.flat().includes('s') && !this.s) throw new NoiseError('key', 'pattern needs a local static key');
  }

  /** True when it is this side's turn to write. */
  isMyTurn() { return !this.failed && !this.result && (this.index % 2 === 0) === this.initiator; }
  isComplete() { return this.result !== null; }
  handshakeHash() { return this.ss.handshakeHash(); }
  remoteStatic() { return this.rs ? this.rs.slice() : null; }

  private dh(token: 'ee' | 'es' | 'se' | 'ss'): Uint8Array {
    const need = (k: Uint8Array | DhKeyPair | null, what: string) => { if (!k) throw new NoiseError('state', `missing ${what}`); return k; };
    switch (token) {
      case 'ee': return x25519Shared((need(this.e, 'e') as DhKeyPair).secretKey, need(this.re, 're') as Uint8Array);
      case 'es': return this.initiator
        ? x25519Shared((need(this.e, 'e') as DhKeyPair).secretKey, need(this.rs, 'rs') as Uint8Array)
        : x25519Shared((need(this.s, 's') as DhKeyPair).secretKey, need(this.re, 're') as Uint8Array);
      case 'se': return this.initiator
        ? x25519Shared((need(this.s, 's') as DhKeyPair).secretKey, need(this.re, 're') as Uint8Array)
        : x25519Shared((need(this.e, 'e') as DhKeyPair).secretKey, need(this.rs, 'rs') as Uint8Array);
      case 'ss': return x25519Shared((need(this.s, 's') as DhKeyPair).secretKey, need(this.rs, 'rs') as Uint8Array);
    }
  }

  private finishIfLast(): HandshakeResult | null {
    if (this.index < this.pattern.messages.length) return null;
    const [c1, c2] = this.ss.split();
    this.result = {
      send: this.initiator ? c1 : c2,
      receive: this.initiator ? c2 : c1,
      handshakeHash: this.ss.handshakeHash(),
      remoteStatic: this.rs ? this.rs.slice() : null,
    };
    // The handshake keys are no longer needed (spec 5.3: delete the HandshakeState).
    this.e = null;
    return this.result;
  }

  /** Spec 5.3 WriteMessage. Returns the message bytes and, after the last message, the split result. */
  writeMessage(payload: Uint8Array): { message: Uint8Array; result: HandshakeResult | null } {
    if (this.failed) throw new NoiseError('state', 'handshake failed earlier');
    if (!this.isMyTurn()) throw new NoiseError('state', 'not this side\'s turn');
    const parts: Uint8Array[] = [];
    try {
      for (const t of this.pattern.messages[this.index]) {
        if (t === 'e') {
          if (this.e) throw new NoiseError('state', 'ephemeral already set');
          this.e = this.testEphemeral ?? x25519KeyPair(this.random(DH_LEN));
          this.testEphemeral = null;
          parts.push(this.e.publicKey);
          this.ss.mixHash(this.e.publicKey);
          if (this.pskMode) this.ss.mixKey(this.e.publicKey);
        } else if (t === 's') {
          parts.push(this.ss.encryptAndHash((this.s as DhKeyPair).publicKey));
        } else if (t === 'psk') {
          this.ss.mixKeyAndHash(this.psks.shift() as Uint8Array);
        } else {
          this.ss.mixKey(this.dh(t));
        }
      }
      parts.push(this.ss.encryptAndHash(payload));
    } catch (e) {
      this.failed = true;
      throw e;
    }
    const message = concat(...parts);
    if (message.length > MAX_MESSAGE_LEN) { this.failed = true; throw new NoiseError('length', 'message too long'); }
    this.index++;
    return { message, result: this.finishIfLast() };
  }

  /** Spec 5.3 ReadMessage. Any failure poisons the state: a handshake is never retried in place. */
  readMessage(message: Uint8Array): { payload: Uint8Array; result: HandshakeResult | null } {
    if (this.failed) throw new NoiseError('state', 'handshake failed earlier');
    if (this.result || this.isMyTurn()) throw new NoiseError('state', 'not expecting a message');
    if (message.length > MAX_MESSAGE_LEN) { this.failed = true; throw new NoiseError('length', 'message too long'); }
    let off = 0;
    const take = (n: number) => {
      if (off + n > message.length) throw new NoiseError('length', 'message truncated');
      const out = message.slice(off, off + n);
      off += n;
      return out;
    };
    let payload: Uint8Array;
    try {
      for (const t of this.pattern.messages[this.index]) {
        if (t === 'e') {
          if (this.re) throw new NoiseError('state', 'remote ephemeral already set');
          this.re = take(DH_LEN);
          this.ss.mixHash(this.re);
          if (this.pskMode) this.ss.mixKey(this.re);
        } else if (t === 's') {
          if (this.rs) throw new NoiseError('state', 'remote static already set');
          const temp = take(this.ss.cipher.hasKey() ? DH_LEN + TAG_LEN : DH_LEN);
          this.rs = this.ss.decryptAndHash(temp);
        } else if (t === 'psk') {
          this.ss.mixKeyAndHash(this.psks.shift() as Uint8Array);
        } else {
          this.ss.mixKey(this.dh(t));
        }
      }
      const rest = message.slice(off);
      if (this.ss.cipher.hasKey() && rest.length < TAG_LEN) throw new NoiseError('length', 'message truncated');
      payload = this.ss.decryptAndHash(rest);
    } catch (e) {
      this.failed = true;
      throw e instanceof NoiseError ? e : new NoiseError('decrypt', 'handshake message rejected');
    }
    this.index++;
    return { payload, result: this.finishIfLast() };
  }
}
