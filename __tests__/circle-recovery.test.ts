/**
 * FDAIE Circle: recovery kit (packages/circle/recovery.ts) and the native key store bridge
 * (packages/circle/keystore-native.ts with a fake native module).
 */
import { describeCircle } from './circleDeps';

type R = typeof import('../packages/circle/recovery');
type Log = typeof import('../packages/circle/log');
type Idm = typeof import('../packages/circle/identity');
type E = typeof import('../packages/circle/epoch');
type KN = typeof import('../packages/circle/keystore-native');
type KS = typeof import('../packages/circle/keystore');

const rnd = (n: number) => Uint8Array.from(require('crypto').randomBytes(n));
/** Cheap Argon2id for the round-trip tests; the real set is exercised once below. */
const FAST = { kdfSet: 'test-fast', kdfParams: { m: 64, t: 1, p: 1, dkLen: 32 } };

describeCircle('circle recovery', () => {
  let r: R, log: Log, idm: Idm, e: E;
  beforeAll(() => {
    r = require('../packages/circle/recovery');
    log = require('../packages/circle/log');
    idm = require('../packages/circle/identity');
    e = require('../packages/circle/epoch');
  });

  const device = () => new idm.DeviceIdentity(rnd(64));

  async function circleWithKit(wordlist: 'english' | 'portuguese' = 'english') {
    const anchor = device(), tablet = device();
    let records = [log.createGenesis(anchor, 'Telefone', rnd, 1)];
    let state = log.verifyLog(records);
    records = [...records, log.appendRecord(state, log.deviceSigner(anchor), { type: 'add', member: log.memberEntry(tablet, 'Tablet', 'personal') }, 2)];
    state = log.verifyLog(records);
    const keyring = new e.EpochKeyring();
    const k1 = e.newEpochKey(state, rnd);
    keyring.add(k1);
    const kit = await r.createRecoveryKit({ identity: anchor, records, keyring, random: rnd, now: 3, wordlist, ...FAST });
    return { anchor, tablet, k1, kit };
  }

  it('creates a kit: 12 words, a file without any device key, a recovery key in the log', async () => {
    const { kit, anchor } = await circleWithKit();
    expect(r.phraseWordCount(kit.phrase)).toBe(12);
    expect(kit.record.body.type).toBe('recovery-key');
    expect(Object.values(kit.state.recoveryKeys)).toHaveLength(1);
    const f = JSON.parse(kit.file);
    expect(f.format).toBe('fdaie-circle-recovery');
    expect(f.kdf).toBe('test-fast');
    expect(kit.file).not.toContain(Buffer.from(anchor.signingKey).toString('base64url'));
  });

  it('round trip: restores on a new phone, revokes the lost devices, retires the kit and opens a new epoch', async () => {
    const { kit, anchor, tablet, k1 } = await circleWithKit();
    const newPhone = device();
    const res = await r.restoreFromKit({ file: kit.file, phrase: kit.phrase, identity: newPhone, name: 'Telefone novo', random: rnd, now: 10, kdfParams: FAST.kdfParams });
    const st = log.verifyLog(res.records, { expectedGenesis: kit.state.genesisHash });
    expect(st.members[newPhone.deviceId].active).toBe(true);
    expect(st.members[newPhone.deviceId].role).toBe('anchor');
    expect(st.members[anchor.deviceId].active).toBe(false);
    expect(st.members[tablet.deviceId].active).toBe(false);
    expect(res.revoked.sort()).toEqual([anchor.deviceId, tablet.deviceId].sort());
    expect(Object.values(st.recoveryKeys).every((k) => !k.active)).toBe(true);
    // Old epoch keys come back (to read old data) and a new key exists for the final epoch.
    expect(Buffer.from(res.keyring.get(1)!.key).toString('hex')).toBe(Buffer.from(k1.key).toString('hex'));
    expect(res.newEpochKey.epoch).toBe(st.epoch);
    expect(e.epochKeyIssuer(st, st.epoch)).toBe(newPhone.deviceId);
    expect(e.epochRecipients(st, newPhone.deviceId)).toEqual([]);
    // The same kit cannot be used twice against the new log (its key is retired).
    const again = await r.openRecoveryKit(kit.file, kit.phrase, { kdfParams: FAST.kdfParams });
    expect(again.state.recoveryKeys[Object.keys(again.state.recoveryKeys)[0]].active).toBe(true);
    expect(() => log.appendRecord(st, log.recoverySigner(again.recoverySeed), { type: 'revoke', deviceId: newPhone.deviceId, reason: 'lost' }, 11)).toThrow(/recovery key/);
  });

  it('keeps chosen devices when asked to revoke only some', async () => {
    const { kit, anchor, tablet } = await circleWithKit();
    const res = await r.restoreFromKit({ file: kit.file, phrase: kit.phrase, identity: device(), name: 'Novo', random: rnd, now: 10, revoke: [anchor.deviceId], kdfParams: FAST.kdfParams });
    expect(res.state.members[tablet.deviceId].active).toBe(true);
    expect(res.state.members[anchor.deviceId].active).toBe(false);
  });

  it('refuses a wrong phrase, a wrong checksum, a tampered header or ciphertext, and unknown parameters', async () => {
    const { kit } = await circleWithKit();
    const words = kit.phrase.split(' ');
    const swapped = [...words.slice(1), words[0]].join(' ');
    await expect(r.openRecoveryKit(kit.file, swapped, { kdfParams: FAST.kdfParams })).rejects.toMatchObject({ code: expect.stringMatching(/phrase|decrypt/) });
    await expect(r.openRecoveryKit(kit.file, 'abandon '.repeat(12).trim(), { kdfParams: FAST.kdfParams })).rejects.toMatchObject({ code: 'phrase' });
    const f = JSON.parse(kit.file);
    await expect(r.openRecoveryKit(JSON.stringify({ ...f, createdAt: f.createdAt + 1 }), kit.phrase, { kdfParams: FAST.kdfParams })).rejects.toMatchObject({ code: 'decrypt' });
    const ct = Buffer.from(f.ciphertext, 'base64url'); ct[7] ^= 1;
    await expect(r.openRecoveryKit(JSON.stringify({ ...f, ciphertext: ct.toString('base64url') }), kit.phrase, { kdfParams: FAST.kdfParams })).rejects.toMatchObject({ code: 'decrypt' });
    await expect(r.openRecoveryKit(JSON.stringify({ ...f, kdf: 'argon2id-v0' }), kit.phrase)).rejects.toMatchObject({ code: 'params' });
    // The app never passes test parameters, so a file that names a test set cannot be opened by it.
    await expect(r.openRecoveryKit(kit.file, kit.phrase)).rejects.toMatchObject({ code: 'params' });
    await expect(r.openRecoveryKit('{"format":"other"}', kit.phrase)).rejects.toMatchObject({ code: 'format' });
    await expect(r.openRecoveryKit(JSON.stringify({ ...f, v: 2 }), kit.phrase)).rejects.toMatchObject({ code: 'version' });
  });

  it('works with the Portuguese BIP39 word list', async () => {
    const { kit } = await circleWithKit('portuguese');
    expect(JSON.parse(kit.file).wordlist).toBe('portuguese');
    const opened = await r.openRecoveryKit(kit.file, `  ${kit.phrase.toUpperCase()}  `, { kdfParams: FAST.kdfParams });
    expect(opened.state.circleId).toBe(kit.state.circleId);
  });

  // Slow under the Babel transform that jest-expo applies (about 18 s per derivation on the audit machine
  // against 0.5 s for the same code as native ES modules in Node). Run with CIRCLE_SLOW=1.
  (process.env.CIRCLE_SLOW === '1' ? it : it.skip)('the real parameter set v1 (64 MiB, t 3, p 1) derives and decrypts [CIRCLE_SLOW=1]', async () => {
    expect(r.ARGON2_SETS['argon2id-v1']).toEqual({ m: 65536, t: 3, p: 1, dkLen: 32 });
    const anchor = device();
    const records = [log.createGenesis(anchor, 'Telefone', rnd, 1)];
    const kit = await r.createRecoveryKit({ identity: anchor, records, keyring: new e.EpochKeyring(), random: rnd, now: 2 });
    expect(JSON.parse(kit.file).kdf).toBe('argon2id-v1');
    const started = Date.now();
    const opened = await r.openRecoveryKit(kit.file, kit.phrase);
    expect(opened.state.headHash).toBe(kit.state.headHash);
    // Informative: the time on this machine, to compare with the phone measurement still to be done.
    console.info(`argon2id-v1 open took ${Date.now() - started} ms in Node`);
  }, 120_000);

  it('uses v1 by default and records the set name in the file', async () => {
    expect(r.ARGON2_SETS['argon2id-v1']).toEqual({ m: 65536, t: 3, p: 1, dkLen: 32 });
    expect(r.DEFAULT_ARGON2_SET).toBe('argon2id-v1');
  });
});

describeCircle('circle native key store bridge', () => {
  let kn: KN, ks: KS;
  beforeAll(() => {
    kn = require('../packages/circle/keystore-native');
    ks = require('../packages/circle/keystore');
  });

  /** Stands in for CircleKeystoreModule.kt: stores Base64 and never returns what it did not create. */
  const fakeNative = () => {
    const store = new Map<string, string>();
    return {
      version: () => 1,
      info: () => ({ available: true, level: 'strongbox' as const, sdk: 34, detail: 'fake' }),
      create: async (alias: string, length: number) => { if (store.has(alias)) return false; store.set(alias, Buffer.from(rnd(length)).toString('base64')); return true; },
      unwrap: async (alias: string) => store.get(alias) ?? null,
      remove: async (alias: string) => store.delete(alias),
      randomBytes: (n: number) => Buffer.from(rnd(n)).toString('base64'),
    };
  };

  it('creates and opens an identity through the native store', async () => {
    const store = kn.nativeKeyStore(fakeNative())!;
    expect((await store.info()).level).toBe('strongbox');
    const random = kn.deviceRandom(fakeNative())!;
    expect(random(32)).toHaveLength(32);
    const { identity, record } = await ks.createIdentity(store, random, 5);
    const again = await ks.openIdentity(store, record);
    expect(again!.deviceId).toBe(identity.deviceId);
    expect(ks.parseIdentityRecord(JSON.parse(JSON.stringify(record)))).toEqual(record);
    expect(ks.parseIdentityRecord({ ...record, alias: '../x' })).toBeNull();
  });

  it('has no store without the native module and refuses a broken random source', () => {
    expect(kn.nativeKeyStore(null)).toBeNull();
    const broken = { ...fakeNative(), randomBytes: (n: number) => Buffer.alloc(n).toString('base64') };
    expect(() => kn.deviceRandom(broken)!(32)).toThrow(/broken/);
  });
});
