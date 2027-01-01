/**
 * FDAIE Circle: pairing (packages/circle/pairing.ts). Success by QR (Noise XXpsk3) and by digits (Noise XX
 * with a commitment), and the attacks the design must stop: QR substitution, replay, expiry, tampered
 * messages, downgrade, a wrong PSK and a man in the middle who tries to match the digits.
 */
import { describeCircle } from './circleDeps';

type P = typeof import('../packages/circle/pairing');
type Log = typeof import('../packages/circle/log');
type Idm = typeof import('../packages/circle/identity');
type Ep = typeof import('../packages/circle/epoch');

const rnd = (n: number) => Uint8Array.from(require('crypto').randomBytes(n));

describeCircle('circle pairing', () => {
  let p: P, log: Log, idm: Idm, ep: Ep;
  beforeAll(() => {
    p = require('../packages/circle/pairing');
    log = require('../packages/circle/log');
    idm = require('../packages/circle/identity');
    ep = require('../packages/circle/epoch');
  });

  let clock = 1_800_000_000_000;
  const now = () => clock;
  const device = () => new idm.DeviceIdentity(rnd(64));

  const circle = () => {
    const anchor = device();
    const records = [log.createGenesis(anchor, 'Telefone', rnd, now())];
    const state = log.verifyLog(records);
    const epochKey = ep.newEpochKey(state, rnd);
    return { anchor, records, state, epochKey };
  };

  const inviterFor = (c: ReturnType<typeof circle>, replay = new p.ReplayCache()) =>
    new p.PairingInviter({ identity: c.anchor, records: c.records, name: 'Telefone', random: rnd, now, replay });

  /** Delivers frames from one side to the other and returns everything sent back. */
  const deliver = (to: { receive(f: Uint8Array): Uint8Array[] }, frames: Uint8Array[]) => frames.flatMap((f) => to.receive(f));

  function runQr(c = circle(), joinerIdentity = device()) {
    const inviter = inviterFor(c);
    const { text } = inviter.createQrInvitation();
    const joiner = new p.PairingJoiner({ identity: joinerIdentity, name: 'Tablet', role: 'personal', random: rnd, now, qrText: text });
    const m2 = deliver(inviter, joiner.start());
    const m3 = deliver(joiner, m2);
    const reveal = deliver(inviter, m3);
    deliver(joiner, reveal);
    return { c, inviter, joiner, joinerIdentity, text };
  }

  it('pairs by QR: same digits on both screens, a signed add record, the log and the epoch key', () => {
    const { c, inviter, joiner, joinerIdentity } = runQr();
    expect(joiner.sas()).toMatch(/^\d{3} \d{3}$/);
    expect(inviter.sas()).toBe(joiner.sas());
    expect(joiner.inviterSummary()!.fingerprint).toBe(c.anchor.fingerprint());
    expect(inviter.joinerSummary()!.fingerprint).toBe(joinerIdentity.fingerprint());
    const confirmFrames = joiner.confirm(true);
    expect(deliver(inviter, confirmFrames)).toEqual([]);
    const { frames, record, state } = inviter.confirm(c.epochKey);
    expect(record!.body.type).toBe('add');
    expect(record!.author).toBe(c.anchor.deviceId);
    expect(state.members[joinerIdentity.deviceId].active).toBe(true);
    expect(state.members[joinerIdentity.deviceId].capabilities).toEqual(['sync']);
    const result = joiner.receiveWelcome(frames[0]);
    expect(result.state.headHash).toBe(state.headHash);
    expect(Array.from(result.epochKey!.key)).toEqual(Array.from(c.epochKey.key));
    expect(log.verifyLog(inviter.currentLog()).headHash).toBe(state.headHash);
  });

  it('pairs without a QR by digits, with the inviter committing before it sees the joiner value', () => {
    const c = circle();
    const inviter = inviterFor(c);
    inviter.startSasInvitation();
    const joiner = new p.PairingJoiner({ identity: device(), name: 'Portátil', role: 'compute', random: rnd, now });
    deliver(joiner, deliver(inviter, deliver(joiner, deliver(inviter, joiner.start()))));
    expect(joiner.sas()).toBe(inviter.sas());
    deliver(inviter, joiner.confirm(true));
    const { frames, state } = inviter.confirm(null);
    expect(joiner.receiveWelcome(frames[0]).state.headHash).toBe(state.headHash);
  });

  it('QR substitution: a code naming one device answered by another is refused before the joiner reveals itself', () => {
    const real = circle();
    const realInviter = inviterFor(real);
    const { text } = realInviter.createQrInvitation();
    // The attacker knows the code (photographed) but not the real device's static key.
    const attacker = device();
    const bytes = require('../packages/circle/bytes');
    const parsed = p.parseQr(text, now());
    const attackerCircle = { anchor: attacker, records: [log.createGenesis(attacker, 'Falso', rnd, now())] };
    const fakeInviter = new p.PairingInviter({ identity: attacker, records: attackerCircle.records, name: 'Telefone', random: rnd, now, replay: new p.ReplayCache() });
    // The fake inviter builds its own code with the real psk and nonce and the real device and circle ids.
    const fakeText = p.encodeQr({ ...parsed.qr, staticKeyHash: idm.staticKeyHash(attacker.staticKey) }).text;
    expect(fakeText).not.toBe(text);
    (fakeInviter as unknown as { inv: unknown }).inv = { mode: 'qr', qrBytes: parsed.bytes, psk: parsed.qr.secret, nonceHex: bytes.toHex(parsed.qr.nonce), expiresAt: parsed.qr.expiresAt, failures: 0 };
    const joiner = new p.PairingJoiner({ identity: device(), name: 'Tablet', role: 'personal', random: rnd, now, qrText: text });
    const m2 = deliver(fakeInviter, joiner.start());
    expect(() => deliver(joiner, m2)).toThrow(expect.objectContaining({ code: 'fingerprint' }));
  });

  it('a device that did not read this code fails at the PSK in the third message; three failures burn the code', () => {
    const c = circle();
    const inviter = inviterFor(c);
    const { text } = inviter.createQrInvitation();
    const parsed = p.parseQr(text, now());
    for (let i = 0; i < 3; i++) {
      // Same public fields (it saw the nonce, for example over a shoulder) but not the secret.
      const wrong = p.encodeQr({ ...parsed.qr, secret: rnd(32) }).text;
      const j = new p.PairingJoiner({ identity: device(), name: 'X', role: 'personal', random: rnd, now, qrText: wrong });
      const m3 = deliver(j, deliver(inviter, j.start()));
      expect(() => deliver(inviter, m3)).toThrow(expect.objectContaining({ code: 'handshake' }));
    }
    const late = new p.PairingJoiner({ identity: device(), name: 'Tarde', role: 'personal', random: rnd, now, qrText: text });
    expect(() => deliver(inviter, late.start())).toThrow(expect.objectContaining({ code: 'unknown-invitation' }));
  });

  it('a half-open handshake blocks the code for at most 30 seconds', () => {
    const c = circle();
    const inviter = inviterFor(c);
    const { text } = inviter.createQrInvitation();
    const stalled = new p.PairingJoiner({ identity: device(), name: 'Parado', role: 'personal', random: rnd, now, qrText: text });
    deliver(inviter, stalled.start());
    const next = () => new p.PairingJoiner({ identity: device(), name: 'Tablet', role: 'personal', random: rnd, now, qrText: text });
    expect(() => deliver(inviter, next().start())).toThrow(expect.objectContaining({ code: 'busy' }));
    clock += 31_000;
    const j = next();
    deliver(j, deliver(inviter, deliver(j, deliver(inviter, j.start()))));
    expect(j.sas()).toBe(inviter.sas());
  });

  it('replay: a used code cannot pair a second device, and a replayed third message is refused', () => {
    const c = circle();
    const replay = new p.ReplayCache();
    const inviter = inviterFor(c, replay);
    const { text } = inviter.createQrInvitation();
    const j1 = new p.PairingJoiner({ identity: device(), name: 'Um', role: 'personal', random: rnd, now, qrText: text });
    const m3 = deliver(j1, deliver(inviter, j1.start()));
    deliver(inviter, m3);
    expect(replay.has(p.parseQr(text, now()).qr.nonce.reduce((s: string, b: number) => s + b.toString(16).padStart(2, '0'), ''), now())).toBe(true);
    // Replaying the same third message, or starting again with the same code, fails.
    expect(() => deliver(inviter, m3)).toThrow(expect.objectContaining({ code: 'unknown-invitation' }));
    const j2 = new p.PairingJoiner({ identity: device(), name: 'Dois', role: 'personal', random: rnd, now, qrText: text });
    expect(() => deliver(inviter, j2.start())).toThrow(expect.objectContaining({ code: 'unknown-invitation' }));
    // The replay cache survives a restart of the app.
    const restored = new p.ReplayCache(JSON.parse(JSON.stringify(replay.toJSON())));
    expect(restored.toJSON()).toEqual(replay.toJSON());
  });

  it('expiry: the joiner refuses an expired code and the inviter refuses after 5 minutes', () => {
    const c = circle();
    const inviter = inviterFor(c);
    const { text, expiresAt } = inviter.createQrInvitation();
    expect(expiresAt - now()).toBe(5 * 60 * 1000);
    const saved = clock;
    clock = expiresAt + 1;
    expect(() => p.parseQr(text, now())).toThrow(expect.objectContaining({ code: 'expired' }));
    clock = saved;
    const j = new p.PairingJoiner({ identity: device(), name: 'Tablet', role: 'personal', random: rnd, now, qrText: text });
    const frames = j.start();
    clock = expiresAt + 1;
    expect(() => deliver(inviter, frames)).toThrow(expect.objectContaining({ code: 'expired' }));
    clock = saved;
    // A code that claims to be valid for an hour is refused as well.
    const parsed = p.parseQr(text, now());
    const long = p.encodeQr({ ...parsed.qr, expiresAt: now() + 3600_000 }).text;
    expect(() => p.parseQr(long, now())).toThrow(expect.objectContaining({ code: 'validity' }));
  });

  it('tampered messages: any flipped bit in the second, third, reveal or welcome frame is refused', () => {
    const flip = (f: Uint8Array, at: number) => { const g = f.slice(); g[Math.min(at, g.length - 1)] ^= 0x40; return g; };
    // Second message.
    {
      const c = circle(); const inviter = inviterFor(c); const { text } = inviter.createQrInvitation();
      const j = new p.PairingJoiner({ identity: device(), name: 'T', role: 'personal', random: rnd, now, qrText: text });
      const m2 = deliver(inviter, j.start());
      expect(() => j.receive(flip(m2[0], 60))).toThrow(expect.objectContaining({ code: 'handshake' }));
    }
    // Third message.
    {
      const c = circle(); const inviter = inviterFor(c); const { text } = inviter.createQrInvitation();
      const j = new p.PairingJoiner({ identity: device(), name: 'T', role: 'personal', random: rnd, now, qrText: text });
      const m3 = deliver(j, deliver(inviter, j.start()));
      expect(() => inviter.receive(flip(m3[0], 20))).toThrow(expect.objectContaining({ code: 'handshake' }));
    }
    // Reveal, then welcome.
    {
      const c = circle(); const inviter = inviterFor(c); const { text } = inviter.createQrInvitation();
      const j = new p.PairingJoiner({ identity: device(), name: 'T', role: 'personal', random: rnd, now, qrText: text });
      const reveal = deliver(inviter, deliver(j, deliver(inviter, j.start())));
      expect(() => j.receive(flip(reveal[0], 10))).toThrow(expect.objectContaining({ code: 'handshake' }));
    }
    {
      const { c, inviter, joiner } = runQr();
      deliver(inviter, joiner.confirm(true));
      const { frames } = inviter.confirm(c.epochKey);
      expect(() => joiner.receiveWelcome(flip(frames[0], 30))).toThrow(expect.objectContaining({ code: 'handshake' }));
    }
  });

  it('downgrade: changing the offered versions, the mode or the protocol in the hello makes pairing fail', () => {
    const bytes = require('../packages/circle/bytes');
    const editHello = (f: Uint8Array, edit: (h: Record<string, unknown>) => void) => {
      const h = JSON.parse(Buffer.from(f.slice(1)).toString('utf8'));
      edit(h);
      return bytes.concat(Uint8Array.of(1), bytes.canonicalBytes(h));
    };
    // Versions list edited by a man in the middle: the inviter accepts, but the prologues differ.
    {
      const c = circle(); const inviter = inviterFor(c); const { text } = inviter.createQrInvitation();
      const j = new p.PairingJoiner({ identity: device(), name: 'T', role: 'personal', random: rnd, now, qrText: text });
      const [hello, m1] = j.start();
      // In XXpsk3 the first payload is already encrypted with the handshake hash as associated data.
      expect(() => deliver(inviter, [editHello(hello, (h) => { h.offered = [0, 1]; }), m1])).toThrow(expect.objectContaining({ code: 'handshake' }));
    }
    // Same edit in the digits-only mode, where the first message is not encrypted: the joiner detects it.
    {
      const c = circle(); const inviter = inviterFor(c); inviter.startSasInvitation();
      const j = new p.PairingJoiner({ identity: device(), name: 'T', role: 'personal', random: rnd, now });
      const [hello, m1] = j.start();
      const m2 = deliver(inviter, [editHello(hello, (h) => { h.offered = [0, 1]; }), m1]);
      expect(() => deliver(j, m2)).toThrow(expect.objectContaining({ code: 'handshake' }));
    }
    // Only version 0 offered: no common version.
    {
      const c = circle(); const inviter = inviterFor(c); const { text } = inviter.createQrInvitation();
      const j = new p.PairingJoiner({ identity: device(), name: 'T', role: 'personal', random: rnd, now, qrText: text });
      const [hello] = j.start();
      expect(() => inviter.receive(editHello(hello, (h) => { h.offered = [0]; }))).toThrow(expect.objectContaining({ code: 'version' }));
    }
    // Dropping the PSK: asking a QR invitation for plain XX (the digits-only mode) is refused.
    {
      const c = circle(); const inviter = inviterFor(c); const { text } = inviter.createQrInvitation();
      const j = new p.PairingJoiner({ identity: device(), name: 'T', role: 'personal', random: rnd, now, qrText: text });
      const [hello] = j.start();
      const noise = require('../packages/circle/noise');
      expect(() => inviter.receive(editHello(hello, (h) => { h.mode = 'sas'; h.protocol = noise.PRODUCTION_PROTOCOLS.pairSas; h.invite = null; }))).toThrow(expect.objectContaining({ code: 'mode' }));
      expect(() => inviter.receive(editHello(hello, (h) => { h.protocol = noise.PRODUCTION_PROTOCOLS.pairSas; }))).toThrow(expect.objectContaining({ code: 'mode' }));
    }
    // A newer QR format is reported as a version problem, not as damage.
    expect(() => p.parseQr('fdaie-circle:2:AAAA', now())).toThrow(expect.objectContaining({ code: 'version' }));
  });

  it('the inviter cannot change its value after the joiner revealed its own (commitment)', () => {
    const c = circle();
    const inviter = inviterFor(c);
    inviter.startSasInvitation();
    const j = new p.PairingJoiner({ identity: device(), name: 'T', role: 'personal', random: rnd, now });
    const reveal = deliver(inviter, deliver(j, deliver(inviter, j.start())));
    // Re-encrypting a different value is impossible without the keys; simulate a cheating inviter instead.
    const inner = inviter as unknown as { myNonce: Uint8Array; tx: import('../packages/circle/noise').CipherState };
    expect(reveal).toHaveLength(1);
    const bytes = require('../packages/circle/bytes');
    inner.tx.setNonce(0);
    const cheat = bytes.concat(Uint8Array.of(5), inner.tx.encryptWithAd(Uint8Array.of(5), bytes.canonicalBytes({ nonce: bytes.toB64u(rnd(32)) })));
    expect(() => j.receive(cheat)).toThrow(expect.objectContaining({ code: 'commitment' }));
  });

  it('a man in the middle who relays between two digits-only handshakes shows different digits', () => {
    // M runs one handshake with the joiner (as inviter) and one with the real inviter (as joiner).
    const c = circle();
    const realInviter = inviterFor(c);
    realInviter.startSasInvitation();
    const victim = new p.PairingJoiner({ identity: device(), name: 'Vítima', role: 'personal', random: rnd, now });
    const mCircle = circle();
    const mAsInviter = inviterFor(mCircle);
    mAsInviter.startSasInvitation();
    const mAsJoiner = new p.PairingJoiner({ identity: device(), name: 'Vítima', role: 'personal', random: rnd, now });
    deliver(victim, deliver(mAsInviter, deliver(victim, deliver(mAsInviter, victim.start()))));
    deliver(mAsJoiner, deliver(realInviter, deliver(mAsJoiner, deliver(realInviter, mAsJoiner.start()))));
    // The victim compares its screen with the real inviter's screen.
    expect(victim.sas()).not.toBe(realInviter.sas());
  });

  it('digits are 6 decimal digits spread evenly (coarse check over 20 000 random inputs)', () => {
    const counts = new Array(10).fill(0);
    for (let i = 0; i < 20000; i++) counts[Number(p.sasDigits(rnd(32), rnd(32), rnd(32))[0])]++;
    for (const n of counts) expect(n).toBeGreaterThan(1700);
  });

  it('refuses garbage codes and frames', () => {
    expect(() => p.parseQr('hello', now())).toThrow(expect.objectContaining({ code: 'format' }));
    expect(() => p.parseQr('fdaie-circle:1:!!!!', now())).toThrow(expect.objectContaining({ code: 'format' }));
    const c = circle(); const inviter = inviterFor(c);
    expect(() => inviter.receive(Uint8Array.of(1, 123))).toThrow(expect.objectContaining({ code: 'unknown-invitation' }));
    inviter.createQrInvitation();
    expect(() => inviter.receive(Uint8Array.of(1, 123))).toThrow(expect.objectContaining({ code: 'format' }));
    expect(() => inviter.receive(Uint8Array.of(9))).toThrow(expect.objectContaining({ code: 'state' }));
    const nonAdmin = device();
    const s = log.verifyLog(c.records);
    const r = log.appendRecord(s, log.deviceSigner(c.anchor), { type: 'add', member: log.memberEntry(nonAdmin, 'Sem', 'personal') }, now());
    expect(() => new p.PairingInviter({ identity: nonAdmin, records: [...c.records, r], name: 'Sem', random: rnd, now, replay: new p.ReplayCache() })).toThrow(expect.objectContaining({ code: 'not-admin' }));
  });
});
