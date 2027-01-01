/**
 * FDAIE Circle: Noise KK sessions between paired devices and epoch keys (packages/circle/session.ts, epoch.ts).
 * A revoked device is not a recipient of later epoch keys and cannot open a session with a member.
 */
import { describeCircle } from './circleDeps';

type S = typeof import('../packages/circle/session');
type E = typeof import('../packages/circle/epoch');
type Log = typeof import('../packages/circle/log');
type Idm = typeof import('../packages/circle/identity');
type B = typeof import('../packages/circle/bytes');

const rnd = (n: number) => Uint8Array.from(require('crypto').randomBytes(n));

describeCircle('circle sessions and epochs', () => {
  let s: S, e: E, log: Log, idm: Idm, b: B;
  beforeAll(() => {
    s = require('../packages/circle/session');
    e = require('../packages/circle/epoch');
    log = require('../packages/circle/log');
    idm = require('../packages/circle/identity');
    b = require('../packages/circle/bytes');
  });

  const device = () => new idm.DeviceIdentity(rnd(64));

  /** Anchor plus three members; returns helpers to append records. */
  function setup() {
    const anchor = device(), phone = device(), tablet = device(), watch = device();
    let records = [log.createGenesis(anchor, 'Telefone', rnd, 1)];
    let state = log.verifyLog(records);
    const push = (signer: import('../packages/circle/log').Signer, body: import('../packages/circle/log').RecordBody) => {
      records = [...records, log.appendRecord(state, signer, body, records.length + 1)];
      state = log.verifyLog(records);
      return state;
    };
    const a = log.deviceSigner(anchor);
    push(a, { type: 'add', member: log.memberEntry(phone, 'Segundo', 'personal') });
    push(a, { type: 'add', member: log.memberEntry(tablet, 'Tablet', 'storage') });
    push(a, { type: 'add', member: log.memberEntry(watch, 'Relógio', 'companion') });
    return { anchor, phone, tablet, watch, push, get state() { return state; }, get records() { return records; } };
  }

  /** Runs a KK handshake and returns both sessions. Each side uses its own copy of the log state. */
  function connect(from: import('../packages/circle/identity').DeviceIdentity, fromState: import('../packages/circle/log').CircleState,
    to: import('../packages/circle/identity').DeviceIdentity, toState: import('../packages/circle/log').CircleState) {
    const ini = new s.SessionInitiator({ identity: from, state: fromState, peerId: to.deviceId, random: rnd });
    const [hello, kk1] = ini.start();
    const resp = new s.SessionResponder({ identity: to, state: toState, random: rnd });
    expect(resp.hello(hello)).toBe(from.deviceId);
    const { reply, session: rs } = resp.accept(kk1);
    const is = ini.finish(reply);
    return { is, rs };
  }

  it('opens a KK session: both sides authenticated, same handshake hash, ordered encrypted messages', () => {
    const c = setup();
    const { is, rs } = connect(c.anchor, c.state, c.tablet, c.state);
    expect(b.toHex(is.handshakeHash)).toBe(b.toHex(rs.handshakeHash));
    expect(is.peerHead.head).toBe(c.state.headHash);
    const m = is.send(b.utf8('olá'));
    expect(b.fromUtf8(rs.receive(m))).toBe('olá');
    expect(() => rs.receive(m)).toThrow(s.SessionError);
    const back = rs.send(b.utf8('ok'));
    const bad = back.slice(); bad[5] ^= 1;
    expect(() => is.receive(bad)).toThrow(s.SessionError);
    expect(b.fromUtf8(is.receive(back))).toBe('ok');
  });

  it('refuses a hello from a device outside the circle and a claimed identity without its key', () => {
    const c = setup();
    const outsider = device();
    // Outsider claims to be the tablet: the responder uses the tablet's static key from its log, KK fails.
    const ini = new s.SessionInitiator({ identity: outsider, state: { ...c.state, members: { ...c.state.members, [outsider.deviceId]: { ...c.state.members[c.tablet.deviceId], deviceId: outsider.deviceId } } }, peerId: c.anchor.deviceId, random: rnd });
    const [hello, kk1] = ini.start();
    const forged = b.concat(Uint8Array.of(0x10), b.canonicalBytes({ v: 1, circle: c.state.circleId, from: c.tablet.deviceId, to: c.anchor.deviceId }));
    const resp = new s.SessionResponder({ identity: c.anchor, state: c.state, random: rnd });
    resp.hello(forged);
    expect(() => resp.accept(kk1)).toThrow(expect.objectContaining({ code: 'handshake' }));
    // With its real id the outsider is not a member at all.
    expect(() => new s.SessionResponder({ identity: c.anchor, state: c.state, random: rnd }).hello(hello)).toThrow(expect.objectContaining({ code: 'not-member' }));
  });

  it('after revocation: new epoch, revoked device not a recipient, no session either way, old key refused', () => {
    const c = setup();
    const keyring = new e.EpochKeyring();
    const k1 = e.newEpochKey(c.state, rnd);
    keyring.add(k1);
    expect(e.epochRecipients(c.state, c.anchor.deviceId)).toEqual([c.phone.deviceId, c.tablet.deviceId, c.watch.deviceId].sort());
    const stateBefore = c.state; // what the watch still believes
    c.push(log.deviceSigner(c.anchor), { type: 'revoke', deviceId: c.watch.deviceId, reason: 'lost' });
    expect(c.state.epoch).toBe(2);
    expect(e.epochKeyIssuer(c.state, 2)).toBe(c.anchor.deviceId);
    const k2 = e.newEpochKey(c.state, rnd);
    expect(b.toHex(k2.key)).not.toBe(b.toHex(k1.key));
    const recipients = e.epochRecipients(c.state, c.anchor.deviceId);
    expect(recipients).not.toContain(c.watch.deviceId);
    // Distribution: the anchor sends k2 to each recipient over KK; each accepts it.
    for (const id of recipients) {
      const peer = [c.phone, c.tablet].find((d) => d.deviceId === id)!;
      const { is, rs } = connect(c.anchor, c.state, peer, c.state);
      const got = e.acceptEpochKey(c.state, peer.deviceId, c.anchor.deviceId, rs.receive(is.send(e.encodeEpochKey(k2))));
      expect(b.toHex(got.key)).toBe(b.toHex(k2.key));
    }
    // The anchor refuses to open a session to the watch, and refuses the watch's hello.
    expect(() => new s.SessionInitiator({ identity: c.anchor, state: c.state, peerId: c.watch.deviceId, random: rnd }).start()).toThrow(expect.objectContaining({ code: 'not-member' }));
    const fromWatch = new s.SessionInitiator({ identity: c.watch, state: stateBefore, peerId: c.anchor.deviceId, random: rnd }).start();
    expect(() => new s.SessionResponder({ identity: c.anchor, state: c.state, random: rnd }).hello(fromWatch[0])).toThrow(expect.objectContaining({ code: 'not-member' }));
    // Even handed the message, the watch (with the new log) refuses it as revoked; with its old log, as not yet known.
    const msg = e.encodeEpochKey(k2);
    expect(() => e.acceptEpochKey(c.state, c.watch.deviceId, c.anchor.deviceId, msg)).toThrow(expect.objectContaining({ code: 'revoked' }));
    expect(() => e.acceptEpochKey(stateBefore, c.watch.deviceId, c.anchor.deviceId, msg)).toThrow(expect.objectContaining({ code: 'stale-log' }));
    // Members refuse the old epoch key and keys from a device that does not issue this epoch.
    expect(() => e.acceptEpochKey(c.state, c.phone.deviceId, c.anchor.deviceId, e.encodeEpochKey(k1))).toThrow(expect.objectContaining({ code: 'old-epoch' }));
    expect(() => e.acceptEpochKey(c.state, c.phone.deviceId, c.tablet.deviceId, msg)).toThrow(expect.objectContaining({ code: 'sender' }));
    keyring.add(k2);
    expect(keyring.epochs()).toEqual([1, 2]);
    expect(keyring.latest()!.epoch).toBe(2);
    expect(() => keyring.add({ ...k2, key: rnd(32) })).toThrow();
  });

  it('key rotation opens a new epoch and old static keys can no longer open sessions', () => {
    const c = setup();
    const rotated = new idm.DeviceIdentity(rnd(64), c.phone.deviceId);
    c.push(log.deviceSigner(c.phone), { type: 'rotate-keys', deviceId: c.phone.deviceId, signingKey: b.toB64u(rotated.signingKey), staticKey: b.toB64u(rotated.staticKey), binding: b.toB64u(rotated.binding) });
    expect(c.state.epoch).toBe(2);
    // The phone is not an admin, so the Anchor issues the key of the epoch the rotation opened.
    expect(e.epochKeyIssuer(c.state, 2)).toBe(c.anchor.deviceId);
    const old = new s.SessionInitiator({ identity: c.phone, state: c.state, peerId: c.anchor.deviceId, random: rnd });
    const [hello, kk1] = old.start();
    const resp = new s.SessionResponder({ identity: c.anchor, state: c.state, random: rnd });
    resp.hello(hello);
    expect(() => resp.accept(kk1)).toThrow(expect.objectContaining({ code: 'handshake' }));
    const { is, rs } = connect(rotated, c.state, c.anchor, c.state);
    expect(b.fromUtf8(rs.receive(is.send(b.utf8('novo'))))).toBe('novo');
  });

  it('purpose keys differ per purpose and per epoch', () => {
    const c = setup();
    const k = e.newEpochKey(c.state, rnd);
    const sync = e.deriveEpochSubkey(k, 'sync');
    expect(sync).toHaveLength(32);
    expect(b.toHex(sync)).not.toBe(b.toHex(e.deriveEpochSubkey(k, 'continuity')));
    expect(b.toHex(sync)).not.toBe(b.toHex(e.deriveEpochSubkey({ ...k, epoch: k.epoch + 1 }, 'sync')));
  });
});
