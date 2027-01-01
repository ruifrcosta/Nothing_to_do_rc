/**
 * FDAIE Circle, Noise state machine (packages/circle/noise.ts) against the published cacophony and snow
 * vectors (packages/circle/vectors/noise-vectors.json), plus failure behaviour the vectors do not cover.
 */
import { describeCircle } from './circleDeps';
import vectorFile from '../packages/circle/vectors/noise-vectors.json';

type NoiseModule = typeof import('../packages/circle/noise');
type PrimModule = typeof import('../packages/circle/primitives');
type Vector = {
  source: string; protocol_name: string;
  init_prologue: string; init_psks?: string[]; init_static?: string; init_ephemeral: string; init_remote_static?: string;
  resp_prologue: string; resp_psks?: string[]; resp_static?: string; resp_ephemeral: string; resp_remote_static?: string;
  handshake_hash?: string; messages: { payload: string; ciphertext: string }[];
};

const hex = (s: string) => Uint8Array.from(Buffer.from(s, 'hex'));
const toHex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const noRandom = () => { throw new Error('vectors must not draw randomness'); };
let counter = 0;
const testRandom = (n: number) => { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = (counter * 31 + i * 7 + 1) & 255; counter++; return b; };

describeCircle('circle noise', () => {
  let noise: NoiseModule;
  let prim: PrimModule;
  beforeAll(() => {
    noise = require('../packages/circle/noise');
    prim = require('../packages/circle/primitives');
  });

  const vectors = (vectorFile as { vectors: Vector[] }).vectors;

  it('bundles the vectors of both sources for every suite the Circle uses', () => {
    const names = new Set(vectors.map((v) => `${v.source}:${v.protocol_name}`));
    for (const p of ['Noise_XXpsk3_25519_ChaChaPoly_SHA256', 'Noise_XX_25519_ChaChaPoly_SHA256', 'Noise_KK_25519_ChaChaPoly_SHA256']) {
      expect(names.has(`cacophony:${p}`)).toBe(true);
    }
    expect(names.has('snow:Noise_XX_25519_ChaChaPoly_SHA256')).toBe(true);
    expect(names.has('snow:Noise_KK_25519_ChaChaPoly_SHA256')).toBe(true);
  });

  it.each(vectors.map((v) => [`${v.source} ${v.protocol_name}`, v] as const))('%s', (_name, v) => {
    const kp = (h?: string) => (h ? prim.x25519KeyPair(hex(h)) : undefined);
    const init = new noise.HandshakeState({
      protocolName: v.protocol_name, initiator: true, prologue: hex(v.init_prologue), s: kp(v.init_static),
      rs: v.init_remote_static ? hex(v.init_remote_static) : undefined, psks: (v.init_psks ?? []).map(hex),
      testEphemeral: kp(v.init_ephemeral), random: noRandom,
    });
    const resp = new noise.HandshakeState({
      protocolName: v.protocol_name, initiator: false, prologue: hex(v.resp_prologue), s: kp(v.resp_static),
      rs: v.resp_remote_static ? hex(v.resp_remote_static) : undefined, psks: (v.resp_psks ?? []).map(hex),
      testEphemeral: kp(v.resp_ephemeral), random: noRandom,
    });
    let iRes: import('../packages/circle/noise').HandshakeResult | null = null;
    let rRes: import('../packages/circle/noise').HandshakeResult | null = null;
    v.messages.forEach((m, i) => {
      const fromInit = i % 2 === 0;
      if (!iRes || !rRes) {
        const [w, r] = fromInit ? [init, resp] : [resp, init];
        const out = w.writeMessage(hex(m.payload));
        expect(toHex(out.message)).toBe(m.ciphertext);
        const got = r.readMessage(out.message);
        expect(toHex(got.payload)).toBe(m.payload);
        if (out.result) { if (fromInit) { iRes = out.result; rRes = got.result; } else { rRes = out.result; iRes = got.result; } }
      } else {
        const [w, r] = fromInit ? [iRes, rRes] : [rRes, iRes];
        const ct = w.send.encryptWithAd(new Uint8Array(0), hex(m.payload));
        expect(toHex(ct)).toBe(m.ciphertext);
        expect(toHex(r.receive.decryptWithAd(new Uint8Array(0), ct))).toBe(m.payload);
      }
    });
    expect(iRes).not.toBeNull();
    if (v.handshake_hash) {
      expect(toHex(iRes!.handshakeHash)).toBe(v.handshake_hash);
      expect(toHex(rRes!.handshakeHash)).toBe(v.handshake_hash);
    }
  });

  const pair = (protocolName: string, psk?: Uint8Array) => {
    const si = prim.x25519KeyPair(testRandom(32));
    const sr = prim.x25519KeyPair(testRandom(32));
    const kk = protocolName.includes('_KK');
    const mk = (initiator: boolean, p?: Uint8Array) => new noise.HandshakeState({
      protocolName, initiator, prologue: new Uint8Array([1, 2, 3]), s: initiator ? si : sr,
      rs: kk ? (initiator ? sr.publicKey : si.publicKey) : undefined, psks: p ? [p] : [], random: testRandom,
    });
    return { mk, si, sr };
  };

  it('completes XXpsk3 with fresh ephemerals and gives both sides the same hash and keys', () => {
    const psk = testRandom(32);
    const { mk } = pair(noise.PRODUCTION_PROTOCOLS.pairQr, psk);
    const i = mk(true, psk), r = mk(false, psk);
    r.readMessage(i.writeMessage(new Uint8Array(0)).message);
    i.readMessage(r.writeMessage(new Uint8Array(0)).message);
    const last = i.writeMessage(new Uint8Array([9]));
    const got = r.readMessage(last.message);
    expect(toHex(last.result!.handshakeHash)).toBe(toHex(got.result!.handshakeHash));
    const ct = last.result!.send.encryptWithAd(new Uint8Array(0), new Uint8Array([1, 2]));
    expect(Array.from(got.result!.receive.decryptWithAd(new Uint8Array(0), ct))).toEqual([1, 2]);
  });

  it('fails XXpsk3 on a wrong psk at the third message and poisons the state', () => {
    const { mk } = pair(noise.PRODUCTION_PROTOCOLS.pairQr);
    const i = mk(true, testRandom(32)), r = mk(false, testRandom(32));
    r.readMessage(i.writeMessage(new Uint8Array(0)).message);
    i.readMessage(r.writeMessage(new Uint8Array(0)).message);
    const m3 = i.writeMessage(new Uint8Array(0)).message;
    expect(() => r.readMessage(m3)).toThrow(noise.NoiseError);
    expect(() => r.readMessage(m3)).toThrow(/failed earlier/);
  });

  it('rejects a handshake message with one flipped bit', () => {
    const { mk } = pair(noise.PRODUCTION_PROTOCOLS.pairSas);
    const i = mk(true), r = mk(false);
    r.readMessage(i.writeMessage(new Uint8Array(0)).message);
    const m2 = r.writeMessage(new Uint8Array([7])).message;
    m2[40] ^= 1;
    expect(() => i.readMessage(m2)).toThrow(noise.NoiseError);
  });

  it('rejects a different prologue (downgrade of the negotiated version)', () => {
    const si = prim.x25519KeyPair(testRandom(32)), sr = prim.x25519KeyPair(testRandom(32));
    const i = new noise.HandshakeState({ protocolName: noise.PRODUCTION_PROTOCOLS.pairSas, initiator: true, prologue: new Uint8Array([1]), s: si, random: testRandom });
    const r = new noise.HandshakeState({ protocolName: noise.PRODUCTION_PROTOCOLS.pairSas, initiator: false, prologue: new Uint8Array([2]), s: sr, random: testRandom });
    r.readMessage(i.writeMessage(new Uint8Array(0)).message);
    expect(() => i.readMessage(r.writeMessage(new Uint8Array(0)).message)).toThrow(noise.NoiseError);
  });

  it('rejects mixing XX and XXpsk3 (downgrade of the pattern)', () => {
    const psk = testRandom(32);
    const si = prim.x25519KeyPair(testRandom(32)), sr = prim.x25519KeyPair(testRandom(32));
    const i = new noise.HandshakeState({ protocolName: noise.PRODUCTION_PROTOCOLS.pairSas, initiator: true, prologue: new Uint8Array(0), s: si, random: testRandom });
    const r = new noise.HandshakeState({ protocolName: noise.PRODUCTION_PROTOCOLS.pairQr, initiator: false, prologue: new Uint8Array(0), s: sr, psks: [psk], random: testRandom });
    expect(() => r.readMessage(i.writeMessage(new Uint8Array(0)).message)).toThrow(noise.NoiseError);
  });

  it('transport: nonces advance, never repeat, and a replayed or reordered message fails without advancing', () => {
    const { mk } = pair(noise.PRODUCTION_PROTOCOLS.session);
    const i = mk(true), r = mk(false);
    r.readMessage(i.writeMessage(new Uint8Array(0)).message);
    const m2 = r.writeMessage(new Uint8Array(0));
    const ir = i.readMessage(m2.message).result!;
    const rr = m2.result!;
    const seen = new Set<string>();
    const cts: Uint8Array[] = [];
    for (let k = 0; k < 50; k++) {
      expect(ir.send.nonce()).toBe(k);
      const ct = ir.send.encryptWithAd(new Uint8Array(0), new Uint8Array([1, 2, 3]));
      expect(seen.has(toHex(ct))).toBe(false);
      seen.add(toHex(ct));
      cts.push(ct);
    }
    expect(Array.from(rr.receive.decryptWithAd(new Uint8Array(0), cts[0]))).toEqual([1, 2, 3]);
    expect(() => rr.receive.decryptWithAd(new Uint8Array(0), cts[0])).toThrow(noise.NoiseError);
    expect(() => rr.receive.decryptWithAd(new Uint8Array(0), cts[2])).toThrow(noise.NoiseError);
    expect(rr.receive.nonce()).toBe(1);
    expect(Array.from(rr.receive.decryptWithAd(new Uint8Array(0), cts[1]))).toEqual([1, 2, 3]);
  });

  it('two handshakes with the same static keys use different ephemerals and different keys', () => {
    const { mk } = pair(noise.PRODUCTION_PROTOCOLS.session);
    const run = () => {
      const i = mk(true), r = mk(false);
      const m1 = i.writeMessage(new Uint8Array(0)).message;
      r.readMessage(m1);
      const m2 = r.writeMessage(new Uint8Array(0));
      i.readMessage(m2.message);
      return { e: toHex(m1.slice(0, 32)), h: toHex(m2.result!.handshakeHash) };
    };
    const a = run(), b = run();
    expect(a.e).not.toBe(b.e);
    expect(a.h).not.toBe(b.h);
  });

  it('refuses unsupported protocol names, wrong psk counts and a low-order peer key', () => {
    expect(() => new noise.HandshakeState({ protocolName: 'Noise_IK_25519_ChaChaPoly_SHA256', initiator: true, prologue: new Uint8Array(0), random: testRandom })).toThrow(/unsupported/);
    expect(() => new noise.HandshakeState({ protocolName: 'Noise_XX_25519_AESGCM_SHA256', initiator: true, prologue: new Uint8Array(0), random: testRandom })).toThrow(/unsupported/);
    const s = prim.x25519KeyPair(testRandom(32));
    expect(() => new noise.HandshakeState({ protocolName: noise.PRODUCTION_PROTOCOLS.pairQr, initiator: true, prologue: new Uint8Array(0), s, random: testRandom })).toThrow(/psk/);
    expect(() => prim.x25519Shared(testRandom(32), new Uint8Array(32))).toThrow();
  });

  it('enforces turn taking and the 65535-byte limit', () => {
    const { mk } = pair(noise.PRODUCTION_PROTOCOLS.pairSas);
    const i = mk(true), r = mk(false);
    expect(() => r.writeMessage(new Uint8Array(0))).toThrow(/turn/);
    expect(() => i.writeMessage(new Uint8Array(70000))).toThrow(/too long/);
  });
});
