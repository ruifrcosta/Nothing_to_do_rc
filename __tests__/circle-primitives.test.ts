/**
 * FDAIE Circle: the wiring of packages/circle/primitives.ts to the audited libraries, checked against
 * published test vectors (RFC 8032, RFC 7748, RFC 5869, RFC 9106, FIPS 180-2, the XChaCha20-Poly1305 draft,
 * and the BIP39 reference vectors). ChaCha20-Poly1305 with Noise nonces is covered by circle-noise.test.ts.
 */
import { describeCircle } from './circleDeps';

type Prim = typeof import('../packages/circle/primitives');
const hex = (s: string) => Uint8Array.from(Buffer.from(s.replace(/\s+/g, ''), 'hex'));
const toHex = (b: Uint8Array) => Buffer.from(b).toString('hex');

describeCircle('circle primitives (known vectors)', () => {
  let p: Prim;
  beforeAll(() => { p = require('../packages/circle/primitives'); });

  it('SHA-256 "abc" (FIPS 180-2)', () => {
    expect(toHex(p.sha256(new TextEncoder().encode('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('Ed25519 RFC 8032 section 7.1 test 1, strict verification', () => {
    const seed = hex('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60');
    expect(toHex(p.ed25519PublicKey(seed))).toBe('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a');
    const sig = p.ed25519Sign(new Uint8Array(0), seed);
    expect(toHex(sig)).toBe('e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b');
    expect(p.ed25519Verify(sig, new Uint8Array(0), p.ed25519PublicKey(seed))).toBe(true);
    expect(p.ed25519Verify(sig, new Uint8Array([0]), p.ed25519PublicKey(seed))).toBe(false);
    expect(p.ed25519Verify(sig.slice(0, 63), new Uint8Array(0), p.ed25519PublicKey(seed))).toBe(false);
  });

  it('X25519 RFC 7748 section 6.1', () => {
    const a = hex('77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a');
    const bPub = hex('de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f');
    expect(toHex(p.x25519PublicKey(a))).toBe('8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a');
    expect(toHex(p.x25519Shared(a, bPub))).toBe('4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742');
  });

  it('HKDF-SHA-256 RFC 5869 test case 1', () => {
    const okm = p.hkdfSha256(hex('0b'.repeat(22)), hex('000102030405060708090a0b0c'), hex('f0f1f2f3f4f5f6f7f8f9'), 42);
    expect(toHex(okm)).toBe('3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865');
  });

  it('Argon2id RFC 9106 section 5.3', async () => {
    const tag = await p.argon2id(hex('01'.repeat(32)), hex('02'.repeat(16)), { m: 32, t: 3, p: 4, dkLen: 32 }, { secret: hex('03'.repeat(8)), ad: hex('04'.repeat(12)) });
    expect(toHex(tag)).toBe('0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659');
  });

  it('XChaCha20-Poly1305 draft-irtf-cfrg-xchacha-03 appendix A.3.1', () => {
    const key = hex('808182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9f');
    const nonce = hex('404142434445464748494a4b4c4d4e4f5051525354555657');
    const ad = hex('50515253c0c1c2c3c4c5c6c7');
    const pt = new TextEncoder().encode("Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.");
    const ct = p.xchachaEncrypt(key, nonce, ad, pt);
    expect(toHex(ct)).toBe(
      'bd6d179d3e83d43b9576579493c0e939572a1700252bfaccbed2902c21396cbb731c7f1b0b4aa6440bf3a82f4eda7e39ae64c6708c54c216cb96b72e1213b452'
      + '2f8c9ba40db5d945b11b69b982c1bb9e3f3fac2bc369488f76b2383565d3fff921f9664c97637da9768812f615c68b13b52e'
      + 'c0875924c1c7987947deafd8780acf49');
    expect(toHex(p.xchachaDecrypt(key, nonce, ad, ct))).toBe(toHex(pt));
    ct[3] ^= 1;
    expect(() => p.xchachaDecrypt(key, nonce, ad, ct)).toThrow();
  });

  it('BIP39 reference vectors (English) and the checksum check', () => {
    expect(p.mnemonicFromEntropy(new Uint8Array(16), 'english')).toBe('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about');
    expect(p.mnemonicFromEntropy(hex('7f'.repeat(16)), 'english')).toBe('legal winner thank year wave sausage worth useful legal winner thank yellow');
    expect(toHex(p.entropyFromMnemonic('legal winner thank year wave sausage worth useful legal winner thank yellow', 'english')!)).toBe('7f'.repeat(16));
    expect(p.entropyFromMnemonic('legal winner thank year wave sausage worth useful legal winner thank thank', 'english')).toBeNull();
    const pt = p.mnemonicFromEntropy(hex('7f'.repeat(16)), 'portuguese');
    expect(pt.split(' ')).toHaveLength(12);
    expect(toHex(p.entropyFromMnemonic(pt, 'portuguese')!)).toBe('7f'.repeat(16));
  });

  it('constant-time comparison and the REKEY function', () => {
    expect(p.bytesEqual(hex('0102'), hex('0102'))).toBe(true);
    expect(p.bytesEqual(hex('0102'), hex('0103'))).toBe(false);
    expect(p.bytesEqual(hex('0102'), hex('010203'))).toBe(false);
    const k = hex('11'.repeat(32));
    const k2 = p.chachaPolyRekey(k);
    expect(k2).toHaveLength(32);
    expect(toHex(k2)).not.toBe(toHex(k));
  });
});
