/// <reference types="jest" />
import crypto from 'crypto';
import nacl from 'tweetnacl';
import { toBase64, generateKeyPair, utf8Encode, utf8Decode, type KeyPair } from '@nothing/app-chat/crypto';
import { hkdf, hmacSha512 } from '@nothing/app-chat/kdf';
import {
  MAX_SKIP, RatchetError, cleanBook, decodeRatchetEnvelope, decryptFrom, emptyPrekeys, encryptFor, generateOneTimePrekeys, generateSignedPrekey,
  initAlice, initBob, kdfCk, kdfRk, ratchetDecrypt, ratchetEncrypt, rotatePrekeys, signingKeyPair, verifyBundle, x3dhInitiate, x3dhRespond,
  type PrekeyBundle, type PrekeyStore, type SessionBook,
} from '@nothing/app-chat/ratchet';

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const fromHex = (s: string) => Uint8Array.from(Buffer.from(s, 'hex'));
const seeded = (seed: number): KeyPair => nacl.box.keyPair.fromSecretKey(nacl.hash(Uint8Array.of(seed)).slice(0, 32));

describe('HMAC-SHA-512 e HKDF-SHA-512', () => {
  test('vectores do RFC 4231 (casos 1 e 2)', () => {
    expect(hex(hmacSha512(new Uint8Array(20).fill(0x0b), utf8Encode('Hi There')))).toBe(
      '87aa7cdea5ef619d4ff0b4241a1d6cb02379f4e2ce4ec2787ad0b30545e17cdedaa833b7d6b8a702038b274eaea3f4e4be9d914eeb61f1702e696c203a126854');
    expect(hex(hmacSha512(utf8Encode('Jefe'), utf8Encode('what do ya want for nothing?')))).toBe(
      '164b7a7bfcf819e2e395fbe73b56e0a387bd64222e831fd610270cd7ea2505549758bf75c05a994a6d034f65f8f0e6fdcaeab1a34d4a6b4b636e070a38bce737');
  });
  test('chave maior do que o bloco (RFC 4231, caso 6)', () => {
    const key = new Uint8Array(131).fill(0xaa);
    const ref = crypto.createHmac('sha512', Buffer.from(key)).update('Test Using Larger Than Block-Size Key - Hash Key First').digest('hex');
    expect(hex(hmacSha512(key, utf8Encode('Test Using Larger Than Block-Size Key - Hash Key First')))).toBe(ref);
  });
  test('HKDF igual ao do Node, com e sem sal, vários comprimentos', () => {
    for (const len of [1, 32, 56, 64, 65, 200]) {
      const ikm = nacl.randomBytes(40); const salt = nacl.randomBytes(17); const info = utf8Encode('teste');
      expect(hex(hkdf(ikm, salt, info, len))).toBe(Buffer.from(crypto.hkdfSync('sha512', ikm, salt, info, len)).toString('hex'));
      expect(hex(hkdf(ikm, null, 'teste', len))).toBe(Buffer.from(crypto.hkdfSync('sha512', ikm, Buffer.alloc(64), info, len)).toString('hex'));
    }
  });
});

describe('Catraca dupla: funções de derivação', () => {
  test('KDF_CK: 0x01 dá a chave da mensagem e 0x02 a cadeia seguinte', () => {
    const ck = new Uint8Array(32).fill(7);
    const r = kdfCk(ck);
    expect(hex(r.mk)).toBe(crypto.createHmac('sha512', Buffer.from(ck)).update(Buffer.of(1)).digest('hex').slice(0, 64));
    expect(hex(r.ck)).toBe(crypto.createHmac('sha512', Buffer.from(ck)).update(Buffer.of(2)).digest('hex').slice(0, 64));
  });
  test('KDF_RK: HKDF com a raiz como sal', () => {
    const rk = new Uint8Array(32).fill(1); const d = new Uint8Array(32).fill(2);
    const ref = Buffer.from(crypto.hkdfSync('sha512', d, rk, 'NOTHING-Conversas-RK', 64));
    const r = kdfRk(rk, d);
    expect(hex(r.rk)).toBe(ref.subarray(0, 32).toString('hex'));
    expect(hex(r.ck)).toBe(ref.subarray(32).toString('hex'));
  });
});

function bundleFor(id: KeyPair, opk = true) {
  const spk = generateSignedPrekey(id.secretKey, 1);
  const opks = generateOneTimePrekeys(100, 3);
  const store: PrekeyStore = { spk: [spk], opk: opks, nextOpkId: 103, nextSpkId: 2 };
  const bundle: PrekeyBundle = {
    identityKey: toBase64(id.publicKey), signKey: toBase64(signingKeyPair(id.secretKey).publicKey),
    spkId: spk.id, spk: spk.pub, spkSig: spk.sig, ...(opk ? { opkId: opks[0].id, opk: opks[0].pub } : {}),
  };
  return { store, bundle };
}

describe('Acordo inicial (X3DH)', () => {
  test('os dois lados chegam ao mesmo segredo, igual ao calculado à parte com o Node', () => {
    const alice = seeded(1); const bob = seeded(2);
    const { store, bundle } = bundleFor(bob);
    expect(verifyBundle(bundle)).toBe(true);
    const ek = seeded(3);
    const a = x3dhInitiate(alice, bundle, ek);
    const b = x3dhRespond(bob, Uint8Array.from(Buffer.from(store.spk[0].sec, 'base64')), Uint8Array.from(Buffer.from(store.opk[0].sec, 'base64')), a.init);
    expect(hex(a.sk)).toBe(hex(b.sk));
    expect(hex(a.ad)).toBe(hex(b.ad));
    expect(hex(a.ad)).toBe(hex(alice.publicKey) + hex(bob.publicKey));
    // Vector derivado: SK = HKDF(FF*32 || DH1 || DH2 || DH3 || DH4) calculado independentemente.
    const spkPub = Buffer.from(bundle.spk, 'base64'); const opkPub = Buffer.from(bundle.opk!, 'base64');
    const dh = (s: Uint8Array, p: Uint8Array) => nacl.scalarMult(s, p);
    const ikm = Buffer.concat([Buffer.alloc(32, 0xff), dh(alice.secretKey, spkPub), dh(ek.secretKey, bob.publicKey), dh(ek.secretKey, spkPub), dh(ek.secretKey, opkPub)]);
    expect(hex(a.sk)).toBe(Buffer.from(crypto.hkdfSync('sha512', ikm, Buffer.alloc(64), 'NOTHING-Conversas-X3DH', 32)).toString('hex'));
  });
  test('sem pré-chave de uso único também funciona (só DH1 a DH3)', () => {
    const alice = seeded(4); const bob = seeded(5);
    const { store, bundle } = bundleFor(bob, false);
    const a = x3dhInitiate(alice, bundle);
    expect(a.init.opk).toBeUndefined();
    const b = x3dhRespond(bob, Uint8Array.from(Buffer.from(store.spk[0].sec, 'base64')), null, a.init);
    expect(hex(a.sk)).toBe(hex(b.sk));
  });
  test('assinatura da pré-chave trocada é recusada', () => {
    const bob = seeded(6);
    const { bundle } = bundleFor(bob);
    const other = generateSignedPrekey(seeded(7).secretKey, 1);
    expect(verifyBundle({ ...bundle, spk: other.pub })).toBe(false);
    expect(verifyBundle({ ...bundle, spkId: 2 })).toBe(false);
    expect(() => x3dhInitiate(seeded(8), { ...bundle, spk: other.pub })).toThrow(RatchetError);
  });
  test('ponto de ordem baixa é recusado', () => {
    const alice = seeded(9); const bob = seeded(10);
    const { bundle } = bundleFor(bob);
    const sk = signingKeyPair(bob.secretKey);
    const zero = new Uint8Array(32);
    const sig = nacl.sign.detached(new Uint8Array([...utf8Encode('NOTHING-SPK'), 0, 0, 0, 1, ...zero]), sk.secretKey);
    expect(() => x3dhInitiate(alice, { ...bundle, spk: toBase64(zero), spkSig: toBase64(sig) })).toThrow(/low-order/);
  });
});

/** Duas pessoas com livros de sessões, como dois telefones. */
function pair() {
  const alice = generateKeyPair(); const bob = generateKeyPair();
  const { store, bundle } = bundleFor(bob);
  const st = { aBook: {} as SessionBook, bBook: {} as SessionBook, aPre: emptyPrekeys(), bPre: store };
  const send = (from: 'a' | 'b', text: string) => {
    if (from === 'a') { const r = encryptFor(st.aBook, 'bob', alice, text, bundle); st.aBook = r.book; return r.envelope; }
    const r = encryptFor(st.bBook, 'alice', bob, text, null); st.bBook = r.book; return r.envelope;
  };
  const recv = (to: 'a' | 'b', env: string) => {
    if (to === 'b') { const r = decryptFrom(st.bBook, st.bPre, 'alice', bob, env); if (r.ok) { st.bBook = r.book; st.bPre = r.prekeys; } return r; }
    const r = decryptFrom(st.aBook, st.aPre, 'bob', alice, env); if (r.ok) { st.aBook = r.book; st.aPre = r.prekeys; } return r;
  };
  return { alice, bob, st, send, recv, bundle };
}

describe('Catraca dupla: conversa', () => {
  test('ida e volta com várias mudanças de direcção', () => {
    const p = pair();
    for (let round = 0; round < 6; round++) {
      for (let i = 0; i < 3; i++) { const r = p.recv('b', p.send('a', `a${round}.${i}`)); expect(r.ok && r.text).toBe(`a${round}.${i}`); }
      for (let i = 0; i < 2; i++) { const r = p.recv('a', p.send('b', `b${round}.${i}`)); expect(r.ok && r.text).toBe(`b${round}.${i}`); }
    }
  });
  test('a primeira mensagem gasta a pré-chave de uso único e leva o cabeçalho inicial até haver resposta', () => {
    const p = pair();
    const e1 = p.send('a', 'olá');
    expect(decodeRatchetEnvelope(e1)?.i?.opk).toBe(100);
    const e2 = p.send('a', 'tudo bem?');
    expect(decodeRatchetEnvelope(e2)?.i).toBeTruthy();
    const r1 = p.recv('b', e1);
    expect(r1.ok && r1.newSession).toBe(true);
    expect(p.st.bPre.opk.some((k) => k.id === 100)).toBe(false);
    expect(p.recv('b', e2).ok).toBe(true);
    expect(p.recv('a', p.send('b', 'sim')).ok).toBe(true);
    expect(decodeRatchetEnvelope(p.send('a', 'óptimo'))?.i).toBeUndefined();
  });
  test('fora de ordem: mensagens atrasadas abrem com as chaves saltadas, e cada chave só serve uma vez', () => {
    const p = pair();
    p.recv('b', p.send('a', 'início'));
    p.recv('a', p.send('b', 'ok'));
    const envs = Array.from({ length: 6 }, (_, i) => p.send('a', `m${i}`));
    for (const i of [5, 2, 0, 4, 1, 3]) { const r = p.recv('b', envs[i]); expect(r.ok && r.text).toBe(`m${i}`); }
    const again = p.recv('b', envs[2]);
    expect(again.ok).toBe(false);
  });
  test('mensagens atrasadas de uma cadeia anterior (depois de mudar de direcção)', () => {
    const p = pair();
    p.recv('b', p.send('a', 'x'));
    p.recv('a', p.send('b', 'y'));
    const late = p.send('a', 'atrasada');
    const now1 = p.send('a', 'depois');
    p.recv('b', now1);
    p.recv('a', p.send('b', 'resposta'));
    const fresh = p.send('a', 'nova cadeia');
    expect(p.recv('b', fresh).ok).toBe(true);
    const r = p.recv('b', late);
    expect(r.ok && r.text).toBe('atrasada');
  });
  test('limite de chaves saltadas', () => {
    const p = pair();
    p.recv('b', p.send('a', 'x'));
    p.recv('a', p.send('b', 'y'));
    let last = '';
    for (let i = 0; i < MAX_SKIP + 2; i++) last = p.send('a', `s${i}`);
    const r = p.recv('b', last);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('too-many-skipped');
  });
  test('alterar o cabeçalho ou o texto cifrado faz falhar, e o estado não muda', () => {
    const p = pair();
    p.recv('b', p.send('a', 'x'));
    const env = p.send('a', 'segredo');
    const o = JSON.parse(env.slice(5));
    const before = JSON.stringify(p.st.bBook);
    expect(p.recv('b', 'e2e2:' + JSON.stringify({ ...o, h: { ...o.h, pn: o.h.pn + 1 } })).ok).toBe(false);
    const c = Buffer.from(o.c, 'base64'); c[3] ^= 1;
    expect(p.recv('b', 'e2e2:' + JSON.stringify({ ...o, c: c.toString('base64') })).ok).toBe(false);
    expect(JSON.stringify(p.st.bBook)).toBe(before);
    const r = p.recv('b', env);
    expect(r.ok && r.text).toBe('segredo');
  });
  test('sigilo futuro: o estado actual não abre mensagens já lidas', () => {
    const p = pair();
    const env = p.send('a', 'antiga');
    p.recv('b', env);
    p.recv('a', p.send('b', 'r'));
    p.recv('b', p.send('a', 'nova'));
    const stolen = JSON.parse(JSON.stringify(p.st.bBook));
    const r = decryptFrom(stolen, p.st.bPre, 'alice', p.bob, env);
    expect(r.ok).toBe(false);
  });
  test('as duas pessoas começam ao mesmo tempo: as duas sessões funcionam e a conversa continua', () => {
    const alice = generateKeyPair(); const bob = generateKeyPair();
    const A = bundleFor(alice); const B = bundleFor(bob);
    let aBook: SessionBook = {}; let bBook: SessionBook = {}; let aPre = A.store; let bPre = B.store;
    const ea = encryptFor(aBook, 'bob', alice, 'de alice', B.bundle); aBook = ea.book;
    const eb = encryptFor(bBook, 'alice', bob, 'de bob', A.bundle); bBook = eb.book;
    const rb = decryptFrom(bBook, bPre, 'alice', bob, ea.envelope); expect(rb.ok && rb.text).toBe('de alice'); if (rb.ok) { bBook = rb.book; bPre = rb.prekeys; }
    const ra = decryptFrom(aBook, aPre, 'bob', alice, eb.envelope); expect(ra.ok && ra.text).toBe('de bob'); if (ra.ok) { aBook = ra.book; aPre = ra.prekeys; }
    for (let i = 0; i < 4; i++) {
      const x = encryptFor(aBook, 'bob', alice, `a${i}`, B.bundle); aBook = x.book;
      const r1 = decryptFrom(bBook, bPre, 'alice', bob, x.envelope); expect(r1.ok && r1.text).toBe(`a${i}`); if (r1.ok) bBook = r1.book;
      const y = encryptFor(bBook, 'alice', bob, `b${i}`, A.bundle); bBook = y.book;
      const r2 = decryptFrom(aBook, aPre, 'bob', alice, y.envelope); expect(r2.ok && r2.text).toBe(`b${i}`); if (r2.ok) aBook = r2.book;
    }
  });
  test('mudança de chave: a sessão de uma identidade não abre mensagens de outra identidade', () => {
    const p = pair();
    p.recv('b', p.send('a', 'x'));
    const impostor = generateKeyPair();
    const fake = encryptFor({}, 'bob', impostor, 'sou a alice', { ...p.bundle, opk: null, opkId: null });
    const r = decryptFrom(p.st.bBook, p.st.bPre, 'alice', p.bob, fake.envelope);
    // Abre uma sessão nova, mas a chave de quem enviou é outra: a app compara-a com a chave fixada e avisa.
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.newSession).toBe(true); expect(r.senderKey).toBe(toBase64(impostor.publicKey)); expect(r.senderKey).not.toBe(toBase64(p.alice.publicKey)); }
    // A pré-chave de uso único gasta não volta a servir.
    const reuse = encryptFor({}, 'bob', impostor, 'outra vez', p.bundle);
    const r2 = decryptFrom(p.st.bBook, p.st.bPre, 'alice', p.bob, reuse.envelope);
    expect(r2.ok).toBe(false);
  });
  test('estado guardado e lido continua a funcionar; lixo é ignorado', () => {
    const p = pair();
    p.recv('b', p.send('a', 'x'));
    p.st.bBook = cleanBook(JSON.parse(JSON.stringify(p.st.bBook)));
    expect(p.recv('b', p.send('a', 'depois de gravar')).ok).toBe(true);
    expect(cleanBook({ x: [{ v: 2 }], y: 'z' })).toEqual({});
  });
  test('sem sessão e sem pré-chaves não cifra', () => {
    expect(() => encryptFor({}, 'bob', generateKeyPair(), 'x', null)).toThrow(RatchetError);
  });
});

describe('Pré-chaves', () => {
  test('rotação: cria a assinada, repõe as de uso único e guarda as antigas durante 30 dias', () => {
    const id = generateKeyPair();
    const t0 = 1_700_000_000_000;
    const r1 = rotatePrekeys(emptyPrekeys(), id.secretKey, t0);
    expect(r1.changed).toBe(true);
    expect(r1.store.spk).toHaveLength(1);
    expect(r1.store.opk).toHaveLength(50);
    const r2 = rotatePrekeys(r1.store, id.secretKey, t0 + 86400_000);
    expect(r2.changed).toBe(false);
    const r3 = rotatePrekeys(r2.store, id.secretKey, t0 + 8 * 86400_000);
    expect(r3.store.spk).toHaveLength(2);
    const r4 = rotatePrekeys(r3.store, id.secretKey, t0 + 40 * 86400_000);
    expect(r4.store.spk.map((k) => k.id)).toEqual([3]);
    const used = { ...r4.store, opk: r4.store.opk.slice(40) };
    const r5 = rotatePrekeys(used, id.secretKey, t0 + 40 * 86400_000);
    expect(r5.store.opk).toHaveLength(50);
    expect(new Set(r5.store.opk.map((k) => k.id)).size).toBe(50);
  });
});

describe('Primitiva directa (sanidade)', () => {
  test('initAlice e initBob com o mesmo SK trocam mensagens', () => {
    const sk = fromHex('11'.repeat(32)); const ad = fromHex('22'.repeat(64));
    const spk = nacl.box.keyPair();
    const a = initAlice(sk, ad, 'B', toBase64(spk.publicKey), { ik: 'x', ek: 'y', spk: 1 });
    const b = initBob(sk, ad, 'A', { pub: toBase64(spk.publicKey), sec: toBase64(spk.secretKey) });
    const e = ratchetEncrypt(a, utf8Encode('teste'));
    const d = ratchetDecrypt(b, e.msg);
    expect(utf8Decode(d.plaintext)).toBe('teste');
  });
});
