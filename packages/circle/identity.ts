// FDAIE Circle: device identity (docs/ecosystem/DEVICE-IDENTITY.md).
//
// Each device has one Ed25519 signing key and one X25519 static key, both from 64 bytes of secret
// created inside the key store (keystore.ts). The device id is derived once from the first signing key
// and stays the same when keys rotate; the circle log says which keys are current.
// The secret never leaves this object through the public API: there is no export, only sign() and the
// static key pair that the Noise engine needs in memory.
import { concat, toHex, utf8 } from './bytes';
import { ed25519PublicKey, ed25519Sign, ed25519Verify, sha256, x25519KeyPair, type DhKeyPair } from './primitives';

export const DEVICE_SECRET_LEN = 64;
export const DEVICE_ID_LEN = 16;

const L_DEVICE_ID = utf8('FDAIE-Circle/v1/device-id\0');
const L_BINDING = utf8('FDAIE-Circle/v1/key-binding\0');
const L_STATIC_HASH = utf8('FDAIE-Circle/v1/static-key\0');
const L_FINGERPRINT = utf8('FDAIE-Circle/v1/fingerprint\0');

/** Device id: SHA-256 of a label and the first Ed25519 public key, cut to 16 bytes, as 32 hex digits. */
export const deriveDeviceId = (signingPublicKey: Uint8Array): string =>
  toHex(sha256(concat(L_DEVICE_ID, signingPublicKey)).slice(0, DEVICE_ID_LEN));

export const isDeviceId = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{32}$/.test(s);

/** Hash of a static X25519 key, as carried in the pairing QR (32 bytes, full length on purpose). */
export const staticKeyHash = (staticPublicKey: Uint8Array): Uint8Array => sha256(concat(L_STATIC_HASH, staticPublicKey));

const bindingMessage = (deviceId: string, signingKey: Uint8Array, staticKey: Uint8Array) =>
  concat(L_BINDING, utf8(deviceId), signingKey, staticKey);

/** Checks that signingKey signed (deviceId, signingKey, staticKey): the static key belongs to this identity. */
export const verifyBinding = (deviceId: string, signingKey: Uint8Array, staticKey: Uint8Array, binding: Uint8Array): boolean =>
  ed25519Verify(binding, bindingMessage(deviceId, signingKey, staticKey), signingKey);

/**
 * Thirty digits in six groups of five, for people to compare two screens (like a safety number).
 * Each group is 5 bytes of SHA-256 read as an integer, modulo 100000.
 */
export function fingerprintDigits(signingKey: Uint8Array, staticKey: Uint8Array): string {
  const h = sha256(concat(L_FINGERPRINT, signingKey, staticKey));
  const groups: string[] = [];
  for (let g = 0; g < 6; g++) {
    let n = 0;
    for (let i = 0; i < 5; i++) n = n * 256 + h[g * 5 + i];
    groups.push(String(n % 100000).padStart(5, '0'));
  }
  return groups.join(' ');
}

export type PublicIdentity = {
  deviceId: string;
  signingKey: Uint8Array;
  staticKey: Uint8Array;
  /** Ed25519 signature by signingKey over (deviceId, signingKey, staticKey). */
  binding: Uint8Array;
};

export class DeviceIdentity {
  readonly deviceId: string;
  readonly signingKey: Uint8Array;
  readonly staticKey: Uint8Array;
  readonly binding: Uint8Array;
  #seed: Uint8Array;
  #static: DhKeyPair;

  /**
   * secret: 64 bytes from the key store (32 for Ed25519, 32 for X25519).
   * deviceId: the stored id when the keys were rotated; omitted for a new identity.
   */
  constructor(secret: Uint8Array, deviceId?: string) {
    if (secret.length !== DEVICE_SECRET_LEN) throw new Error('device secret must be 64 bytes');
    this.#seed = secret.slice(0, 32);
    this.#static = x25519KeyPair(secret.slice(32, 64));
    this.signingKey = ed25519PublicKey(this.#seed);
    this.staticKey = this.#static.publicKey;
    this.deviceId = deviceId ?? deriveDeviceId(this.signingKey);
    if (!isDeviceId(this.deviceId)) throw new Error('invalid device id');
    this.binding = ed25519Sign(bindingMessage(this.deviceId, this.signingKey, this.staticKey), this.#seed);
  }

  sign(message: Uint8Array): Uint8Array { return ed25519Sign(message, this.#seed); }

  /** For the Noise engine only. Kept in memory; never serialised by this package. */
  noiseStatic(): DhKeyPair { return { publicKey: this.#static.publicKey.slice(), secretKey: this.#static.secretKey.slice() }; }

  publicIdentity(): PublicIdentity {
    return { deviceId: this.deviceId, signingKey: this.signingKey.slice(), staticKey: this.staticKey.slice(), binding: this.binding.slice() };
  }

  fingerprint() { return fingerprintDigits(this.signingKey, this.staticKey); }

  /** Overwrites the secret copies held by this object. Later calls to sign() fail. */
  wipe() {
    this.#seed.fill(0);
    this.#static.secretKey.fill(0);
    this.#seed = new Uint8Array(0);
  }
}
