// FDAIE Circle: the only file that touches cryptographic primitives.
//
// Every primitive comes from the audited noble and scure libraries by Paul Miller (MIT):
//   @noble/curves  Ed25519 signatures (RFC 8032) and X25519 (RFC 7748)
//   @noble/hashes  SHA-256, SHA-512, HMAC, HKDF (RFC 5869), Argon2id (RFC 9106)
//   @noble/ciphers ChaCha20-Poly1305 (RFC 8439) and XChaCha20-Poly1305, constant-time comparison
//   @scure/bip39   BIP39 mnemonic encoding and word lists
// Nothing in this package implements a primitive. Versions, audits and the install command are in
// docs/ecosystem/ARCHITECTURE-DECISIONS.md (ADR-C2).
//
// Randomness is never taken implicitly from the library: callers pass a RandomSource (random.ts), so the
// same code runs in Hermes (no crypto.getRandomValues), in Node and in tests with fixed vectors.
// The packages are loaded with require inside try so that the app still bundles (Metro treats such a
// require as optional) and the other tests still run before they are installed. Without them every
// function here throws and circleCryptoAvailable() is false, which keeps the Circle screen hidden.
/* eslint-disable @typescript-eslint/no-require-imports */
// The shapes below are the part of each package's API that this file uses, written here (not imported as
// types) so that `tsc` also passes before the packages are installed. They match @noble/curves 2.5,
// @noble/hashes 2.5, @noble/ciphers 2.5 and @scure/bip39 2.5; circle-primitives.test.ts checks every
// function against published vectors, so a mismatch after an upgrade fails the tests.
type Bytes = Uint8Array;
type HashFn = ((msg: Bytes) => Bytes) & { outputLen: number; blockLen: number };
type Curves = {
  ed25519: {
    getPublicKey(secretKey: Bytes): Bytes;
    sign(message: Bytes, secretKey: Bytes): Bytes;
    verify(sig: Bytes, message: Bytes, publicKey: Bytes, opts?: { zip215?: boolean }): boolean;
  };
  x25519: { getPublicKey(secretKey: Bytes): Bytes; getSharedSecret(secretKey: Bytes, publicKey: Bytes): Bytes };
};
type Sha2 = { sha256: HashFn; sha512: HashFn };
type Hmac = { hmac(hash: HashFn, key: Bytes, message: Bytes): Bytes };
type Hkdf = { hkdf(hash: HashFn, ikm: Bytes, salt: Bytes | undefined, info: Bytes | undefined, length: number): Bytes };
type ArgonOpts = { m: number; t: number; p: number; dkLen: number; version?: number; maxmem?: number; asyncTick?: number; key?: Bytes; personalization?: Bytes; onProgress?: (fraction: number) => void };
type Argon2 = { argon2idAsync(password: Bytes, salt: Bytes, opts: ArgonOpts): Promise<Bytes> };
type Aead = { encrypt(plaintext: Bytes): Bytes; decrypt(ciphertext: Bytes): Bytes };
type Chacha = { chacha20poly1305(key: Bytes, nonce: Bytes, aad?: Bytes): Aead; xchacha20poly1305(key: Bytes, nonce: Bytes, aad?: Bytes): Aead };
type CipherUtils = { equalBytes(a: Bytes, b: Bytes): boolean };
type Bip39 = {
  entropyToMnemonic(entropy: Bytes, wordlist: string[]): string;
  mnemonicToEntropy(mnemonic: string, wordlist: string[]): Bytes;
  validateMnemonic(mnemonic: string, wordlist: string[]): boolean;
};
type Words = { wordlist: readonly string[] };

type Lib = { curves: Curves; sha2: Sha2; hmac: Hmac; hkdf: Hkdf; argon2: Argon2; chacha: Chacha; cutils: CipherUtils; bip39: Bip39; english: Words; portuguese: Words };

let loaded: Lib | null = null;
try {
  loaded = {
    curves: require('@noble/curves/ed25519.js'),
    sha2: require('@noble/hashes/sha2.js'),
    hmac: require('@noble/hashes/hmac.js'),
    hkdf: require('@noble/hashes/hkdf.js'),
    argon2: require('@noble/hashes/argon2.js'),
    chacha: require('@noble/ciphers/chacha.js'),
    cutils: require('@noble/ciphers/utils.js'),
    bip39: require('@scure/bip39'),
    english: require('@scure/bip39/wordlists/english.js'),
    portuguese: require('@scure/bip39/wordlists/portuguese.js'),
  };
} catch {
  loaded = null;
}
/* eslint-enable @typescript-eslint/no-require-imports */

/** True when the audited packages are installed in this build. */
export const circleCryptoAvailable = (): boolean => loaded !== null;

function lib(): Lib {
  if (!loaded) throw new Error('FDAIE Circle crypto packages are not installed (see docs/ecosystem/ARCHITECTURE-DECISIONS.md, ADR-C2)');
  return loaded;
}

export const DH_LEN = 32;
export const HASH_LEN = 32;
export const KEY_LEN = 32;
export const TAG_LEN = 16;
export const ED_PUBLIC_LEN = 32;
export const ED_SIGNATURE_LEN = 64;

// ---------------------------------------------------------------- hashes and KDFs

export const sha256 = (data: Uint8Array): Uint8Array => lib().sha2.sha256(data);
export const sha512 = (data: Uint8Array): Uint8Array => lib().sha2.sha512(data);
export const hmacSha256 = (key: Uint8Array, data: Uint8Array): Uint8Array => lib().hmac.hmac(lib().sha2.sha256, key, data);

/** RFC 5869 HKDF-SHA-256. With salt = chaining key and empty info this is exactly the Noise HKDF (spec 4.3). */
export const hkdfSha256 = (ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Uint8Array =>
  lib().hkdf.hkdf(lib().sha2.sha256, ikm, salt, info, length);

export type Argon2idParams = { m: number; t: number; p: number; dkLen: number };

/**
 * Argon2id version 0x13 (RFC 9106). m in KiB. Async so the interface can keep drawing.
 * extra.secret and extra.ad are the RFC's K and X inputs (used by the RFC test vector; the Circle passes neither).
 */
export const argon2id = (password: Uint8Array, salt: Uint8Array, prm: Argon2idParams,
  extra: { secret?: Uint8Array; ad?: Uint8Array; onProgress?: (fraction: number) => void } = {}): Promise<Uint8Array> =>
  lib().argon2.argon2idAsync(password, salt, {
    m: prm.m, t: prm.t, p: prm.p, dkLen: prm.dkLen, version: 0x13, maxmem: 2 ** 30, asyncTick: 20,
    key: extra.secret, personalization: extra.ad, onProgress: extra.onProgress,
  });

/** Constant-time equality from the audited library. */
export const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && lib().cutils.equalBytes(a, b);

// ---------------------------------------------------------------- X25519

export type DhKeyPair = { publicKey: Uint8Array; secretKey: Uint8Array };

export const x25519PublicKey = (secretKey: Uint8Array): Uint8Array => {
  if (secretKey.length !== DH_LEN) throw new Error('invalid X25519 secret key');
  return lib().curves.x25519.getPublicKey(secretKey);
};

export const x25519KeyPair = (secretKey: Uint8Array): DhKeyPair => ({ secretKey: secretKey.slice(), publicKey: x25519PublicKey(secretKey) });

/**
 * X25519 shared secret. An all-zero result (low-order peer key) is refused, as the Noise spec allows
 * (section 4.1) and as the chat code already does.
 */
export function x25519Shared(secretKey: Uint8Array, publicKey: Uint8Array): Uint8Array {
  if (secretKey.length !== DH_LEN || publicKey.length !== DH_LEN) throw new Error('invalid X25519 key');
  const out = lib().curves.x25519.getSharedSecret(secretKey, publicKey);
  let acc = 0;
  for (let i = 0; i < out.length; i++) acc |= out[i];
  if (acc === 0) throw new Error('low-order X25519 public key');
  return out;
}

// ---------------------------------------------------------------- Ed25519

export const ed25519PublicKey = (seed: Uint8Array): Uint8Array => {
  if (seed.length !== 32) throw new Error('invalid Ed25519 seed');
  return lib().curves.ed25519.getPublicKey(seed);
};

export const ed25519Sign = (message: Uint8Array, seed: Uint8Array): Uint8Array => lib().curves.ed25519.sign(message, seed);

/** Strict RFC 8032 verification (no ZIP-215 leniency), so every verifier accepts exactly the same signatures. */
export function ed25519Verify(signature: Uint8Array, message: Uint8Array, publicKey: Uint8Array): boolean {
  if (signature.length !== ED_SIGNATURE_LEN || publicKey.length !== ED_PUBLIC_LEN) return false;
  const ed = lib().curves.ed25519;
  try { return ed.verify(signature, message, publicKey, { zip215: false }); } catch { return false; }
}

// ---------------------------------------------------------------- AEAD

/** Noise ChaChaPoly nonce (spec 5.1 and 12.3): 32 bits of zeros then the 64-bit counter, little-endian. */
function noiseNonce(n: number): Uint8Array {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('invalid nonce');
  const out = new Uint8Array(12);
  let lo = n >>> 0;
  let hi = Math.floor(n / 2 ** 32);
  for (let i = 4; i < 8; i++) { out[i] = lo & 255; lo >>>= 8; }
  for (let i = 8; i < 12; i++) { out[i] = hi & 255; hi >>>= 8; }
  return out;
}

export const chachaPolyEncrypt = (key: Uint8Array, n: number, ad: Uint8Array, plaintext: Uint8Array): Uint8Array =>
  lib().chacha.chacha20poly1305(key, noiseNonce(n), ad).encrypt(plaintext);

/** Throws when the tag does not verify. */
export const chachaPolyDecrypt = (key: Uint8Array, n: number, ad: Uint8Array, ciphertext: Uint8Array): Uint8Array =>
  lib().chacha.chacha20poly1305(key, noiseNonce(n), ad).decrypt(ciphertext);

/** The Noise REKEY nonce 2^64-1 cannot be written as a safe integer, so it is built here as bytes. */
export function chachaPolyRekey(key: Uint8Array): Uint8Array {
  const nonce = new Uint8Array(12);
  for (let i = 4; i < 12; i++) nonce[i] = 0xff;
  return lib().chacha.chacha20poly1305(key, nonce, new Uint8Array(0)).encrypt(new Uint8Array(32)).slice(0, 32);
}

export const XNONCE_LEN = 24;

export const xchachaEncrypt = (key: Uint8Array, nonce: Uint8Array, ad: Uint8Array, plaintext: Uint8Array): Uint8Array =>
  lib().chacha.xchacha20poly1305(key, nonce, ad).encrypt(plaintext);

export const xchachaDecrypt = (key: Uint8Array, nonce: Uint8Array, ad: Uint8Array, ciphertext: Uint8Array): Uint8Array =>
  lib().chacha.xchacha20poly1305(key, nonce, ad).decrypt(ciphertext);

// ---------------------------------------------------------------- BIP39

export type WordlistId = 'english' | 'portuguese';
const wordlist = (id: WordlistId): string[] | null => (id === 'english' ? [...lib().english.wordlist] : id === 'portuguese' ? [...lib().portuguese.wordlist] : null);

export function mnemonicFromEntropy(entropy: Uint8Array, list: WordlistId): string {
  const words = wordlist(list);
  if (!words) throw new Error('unknown word list');
  return lib().bip39.entropyToMnemonic(entropy, words);
}

/** Null when the phrase has a wrong word or a wrong checksum. */
export function entropyFromMnemonic(phrase: string, list: WordlistId): Uint8Array | null {
  const words = wordlist(list);
  if (!words) return null;
  const clean = phrase.normalize('NFKD').trim().toLowerCase().split(/\s+/).join(' ');
  if (!lib().bip39.validateMnemonic(clean, words)) return null;
  try { return lib().bip39.mnemonicToEntropy(clean, words); } catch { return null; }
}
