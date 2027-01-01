/**
 * FDAIE Circle: device identity, key store and the signed, hash-chained circle log
 * (packages/circle/identity.ts, keystore.ts, log.ts).
 */
import { describeCircle } from './circleDeps';

type Identity = typeof import('../packages/circle/identity');
type Log = typeof import('../packages/circle/log');
type KeyStore = typeof import('../packages/circle/keystore');
type Bytes = typeof import('../packages/circle/bytes');

const rnd = (n: number) => Uint8Array.from(require('crypto').randomBytes(n));

describeCircle('circle identity and log', () => {
  let idm: Identity, log: Log, ks: KeyStore, bytes: Bytes;
  beforeAll(() => {
    idm = require('../packages/circle/identity');
    log = require('../packages/circle/log');
    ks = require('../packages/circle/keystore');
    bytes = require('../packages/circle/bytes');
  });

  const device = () => new idm.DeviceIdentity(rnd(64));
  const start = () => {
    const anchor = device();
    const g = log.createGenesis(anchor, 'Telefone', rnd, 1000);
    return { anchor, records: [g], state: log.verifyLog([g]) };
  };
  const add = (s: { records: import('../packages/circle/log').CircleRecord[]; state: import('../packages/circle/log').CircleState }, signer: import('../packages/circle/log').Signer, body: import('../packages/circle/log').RecordBody) => {
    const r = log.appendRecord(s.state, signer, body, 2000 + s.records.length);
    s.records = [...s.records, r];
    s.state = log.verifyLog(s.records);
    return r;
  };

  it('derives a 16-byte device id from the signing key and binds the static key to it', () => {
    const d = device();
    expect(d.deviceId).toMatch(/^[0-9a-f]{32}$/);
    expect(idm.deriveDeviceId(d.signingKey)).toBe(d.deviceId);
    expect(idm.verifyBinding(d.deviceId, d.signingKey, d.staticKey, d.binding)).toBe(true);
    const other = device();
    expect(idm.verifyBinding(d.deviceId, d.signingKey, other.staticKey, d.binding)).toBe(false);
    expect(d.fingerprint()).toMatch(/^\d{5}( \d{5}){5}$/);
    expect(d.fingerprint()).not.toBe(other.fingerprint());
  });

  it('keeps the device id when keys rotate, and never exposes the secret', async () => {
    const store = new ks.MemoryKeyStore(rnd);
    const { identity, record } = await ks.createIdentity(store, rnd, 1);
    const reopened = await ks.openIdentity(store, record);
    expect(reopened!.deviceId).toBe(identity.deviceId);
    expect(Array.from(reopened!.signingKey)).toEqual(Array.from(identity.signingKey));
    const rotated = await ks.rotateIdentity(store, rnd, record, 2);
    expect(rotated.identity.deviceId).toBe(identity.deviceId);
    expect(Array.from(rotated.identity.signingKey)).not.toEqual(Array.from(identity.signingKey));
    expect(Object.keys(identity)).not.toContain('secret');
    expect(JSON.stringify(identity)).not.toMatch(/seed|secret/);
    expect(await store.create(record.alias, 64)).toBe(false);
    await store.remove(record.alias);
    expect(await ks.openIdentity(store, record)).toBeNull();
    expect((await store.info()).level).toBe('memory');
  });

  it('verifies a log with additions, updates, rotation, revocation and epochs', () => {
    const s = start();
    const a = log.deviceSigner(s.anchor);
    const phone = device(), watch = device();
    add(s, a, { type: 'add', member: log.memberEntry(phone, 'Tablet', 'personal') });
    add(s, a, { type: 'add', member: log.memberEntry(watch, 'Relógio', 'companion') });
    add(s, a, { type: 'update', deviceId: phone.deviceId, name: 'Tablet da sala', capabilities: ['admin', 'sync'] });
    expect(s.state.epoch).toBe(1);
    const newPhone = new idm.DeviceIdentity(rnd(64), phone.deviceId);
    add(s, log.deviceSigner(phone), { type: 'rotate-keys', deviceId: phone.deviceId, signingKey: bytes.toB64u(newPhone.signingKey), staticKey: bytes.toB64u(newPhone.staticKey), binding: bytes.toB64u(newPhone.binding) });
    expect(s.state.epoch).toBe(2);
    add(s, log.deviceSigner(newPhone), { type: 'revoke', deviceId: watch.deviceId, reason: 'lost' });
    expect(s.state.epoch).toBe(3);
    expect(s.state.members[watch.deviceId].active).toBe(false);
    expect(s.state.members[phone.deviceId].name).toBe('Tablet da sala');
    expect(s.state.history.map((h) => h.type)).toEqual(['genesis', 'add', 'add', 'update', 'rotate-keys', 'revoke']);
    // Every member verifies the same bytes and pins the same genesis.
    const copy = JSON.parse(JSON.stringify(s.records));
    const v = log.verifyLog(copy, { expectedGenesis: s.state.genesisHash });
    expect(v.headHash).toBe(s.state.headHash);
    expect(v.epochOpenedBy['3'].author).toBe(phone.deviceId);
  });

  it('refuses tampering: a changed field, a reordered record, a removed record, another genesis', () => {
    const s = start();
    const a = log.deviceSigner(s.anchor);
    const d1 = device(), d2 = device();
    add(s, a, { type: 'add', member: log.memberEntry(d1, 'Um', 'personal') });
    add(s, a, { type: 'add', member: log.memberEntry(d2, 'Dois', 'storage') });
    const clone = () => JSON.parse(JSON.stringify(s.records));
    const renamed = clone(); renamed[1].body.member.name = 'Outro';
    expect(() => log.verifyLog(renamed)).toThrow(log.CircleLogError);
    const roleUp = clone(); roleUp[2].body.member.capabilities = ['admin', 'storage', 'sync'];
    expect(() => log.verifyLog(roleUp)).toThrow(/signature/);
    const swapped = clone(); [swapped[1], swapped[2]] = [swapped[2], swapped[1]];
    expect(() => log.verifyLog(swapped)).toThrow(/seq|prev/);
    const cut = clone(); cut.splice(1, 1);
    expect(() => log.verifyLog(cut)).toThrow(log.CircleLogError);
    const other = start();
    expect(() => log.verifyLog(s.records, { expectedGenesis: other.state.genesisHash })).toThrow(/pinned genesis/);
    const extra = clone(); extra[1].extra = 1;
    expect(() => log.verifyLog(extra)).toThrow(/unexpected field/);
    expect(() => log.extendLog(s.records, s.records.slice(0, 2))).toThrow(/shorter/);
    expect(() => log.extendLog(s.records, renamed)).toThrow(/differs/);
  });

  it('refuses records from devices without authority', () => {
    const s = start();
    const a = log.deviceSigner(s.anchor);
    const member = device(), outsider = device(), victim = device();
    add(s, a, { type: 'add', member: log.memberEntry(member, 'Membro', 'personal') });
    add(s, a, { type: 'add', member: log.memberEntry(victim, 'Outro', 'personal') });
    // A non-admin member may not add, update others, revoke others or open an epoch.
    expect(() => log.appendRecord(s.state, log.deviceSigner(member), { type: 'add', member: log.memberEntry(outsider, 'X', 'personal') }, 5)).toThrow(/admin/);
    expect(() => log.appendRecord(s.state, log.deviceSigner(member), { type: 'update', deviceId: member.deviceId, capabilities: ['admin'] }, 5)).toThrow(/admin/);
    expect(() => log.appendRecord(s.state, log.deviceSigner(member), { type: 'revoke', deviceId: victim.deviceId, reason: 'lost' }, 5)).toThrow(/authority|admin/);
    expect(() => log.appendRecord(s.state, log.deviceSigner(member), { type: 'epoch', reason: 'manual' }, 5)).toThrow(/admin/);
    // A device outside the circle cannot sign at all.
    expect(() => log.appendRecord(s.state, log.deviceSigner(outsider), { type: 'epoch', reason: 'manual' }, 5)).toThrow(/author/);
    // Only the device itself rotates its keys.
    const fresh = device();
    expect(() => log.appendRecord(s.state, a, { type: 'rotate-keys', deviceId: member.deviceId, signingKey: bytes.toB64u(fresh.signingKey), staticKey: bytes.toB64u(fresh.staticKey), binding: bytes.toB64u(fresh.binding) }, 5)).toThrow(/itself/);
    // A member may revoke itself.
    add(s, log.deviceSigner(member), { type: 'revoke', deviceId: member.deviceId, reason: 'retired' });
    // A revoked device cannot sign later records, even validly formed ones.
    expect(() => log.appendRecord(s.state, log.deviceSigner(member), { type: 'revoke', deviceId: victim.deviceId, reason: 'lost' }, 5)).toThrow(/active member/);
    // The last admin cannot be removed, and a revoked id is never reused.
    expect(() => log.appendRecord(s.state, a, { type: 'revoke', deviceId: s.anchor.deviceId, reason: 'retired' }, 5)).toThrow(/no admin/);
    expect(() => log.appendRecord(s.state, a, { type: 'add', member: log.memberEntry(member, 'De novo', 'personal') }, 5)).toThrow(/already used/);
    // Only one active Anchor.
    expect(() => log.appendRecord(s.state, a, { type: 'update', deviceId: victim.deviceId, role: 'anchor', capabilities: ['admin'] }, 5)).toThrow(/Anchor/);
  });

  it('refuses a forged member entry whose static key is not bound to its signing key', () => {
    const s = start();
    const d = device(), other = device();
    const m = log.memberEntry(d, 'Falso', 'personal');
    m.staticKey = bytes.toB64u(other.staticKey);
    expect(() => log.appendRecord(s.state, log.deviceSigner(s.anchor), { type: 'add', member: m }, 5)).toThrow(/binding/);
  });

  it('canonical JSON is stable and strict', () => {
    expect(bytes.canonicalJson({ b: 1, a: [true, null, 'x'] })).toBe('{"a":[true,null,"x"],"b":1}');
    expect(() => bytes.canonicalJson({ a: 1.5 })).toThrow();
    expect(() => bytes.parseCanonical(bytes.utf8('{"b":1,"a":2}'))).toThrow(/canonical/);
    expect(() => bytes.parseCanonical(bytes.utf8('{"a":1,"a":2}'))).toThrow(/canonical/);
    expect(bytes.fromB64u(bytes.toB64u(Uint8Array.from([1, 2, 3, 4, 250])))).toEqual(Uint8Array.from([1, 2, 3, 4, 250]));
    expect(() => bytes.fromB64u('AB=')).toThrow();
  });
});
