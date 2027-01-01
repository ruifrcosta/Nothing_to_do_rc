// FDAIE Circle: where the device secret lives (docs/ecosystem/KEY-MANAGEMENT.md).
//
// Android Keystore cannot hold the Circle keys themselves on every device: Ed25519 and X25519 keys in
// AndroidKeyStore need Android 13 or later and a KeyMint that implements Curve 25519, which HarmonyOS
// phones and older Android do not have. So the store keeps an AES-256-GCM wrapping key in AndroidKeyStore
// (StrongBox when the phone has it), generates the 64-byte secret with SecureRandom in Kotlin, and keeps
// only the wrapped form on disk. unwrap() brings the secret into app memory for signing and Noise.
// The interface has no import or export of a secret in clear: create() generates it inside the store.
import { DeviceIdentity, DEVICE_SECRET_LEN, isDeviceId } from './identity';
import type { RandomSource } from './random';

export type SecurityLevel = 'strongbox' | 'tee' | 'software' | 'memory' | 'unknown';

export type KeyStoreInfo = { available: boolean; level: SecurityLevel; detail?: string };

export interface IdentityKeyStore {
  readonly kind: 'android-keystore' | 'memory';
  info(): Promise<KeyStoreInfo>;
  /** Generates `length` random bytes inside the store under `alias`. False if the alias is taken. */
  create(alias: string, length: number): Promise<boolean>;
  /** The secret in clear, for use in memory. Null when the alias does not exist or cannot be unwrapped. */
  unwrap(alias: string): Promise<Uint8Array | null>;
  remove(alias: string): Promise<void>;
}

export const validAlias = (a: string) => /^[a-z0-9_-]{1,64}$/.test(a);

/** In-memory store for tests and the web preview. Nothing is persisted; level "memory" says so. */
export class MemoryKeyStore implements IdentityKeyStore {
  readonly kind = 'memory' as const;
  private readonly items = new Map<string, Uint8Array>();
  constructor(private readonly random: RandomSource) {}

  async info(): Promise<KeyStoreInfo> { return { available: true, level: 'memory' }; }

  async create(alias: string, length: number) {
    if (!validAlias(alias) || length < 16 || length > 128) throw new Error('invalid alias or length');
    if (this.items.has(alias)) return false;
    this.items.set(alias, this.random(length));
    return true;
  }

  async unwrap(alias: string) {
    const v = this.items.get(alias);
    return v ? v.slice() : null;
  }

  async remove(alias: string) {
    const v = this.items.get(alias);
    if (v) v.fill(0);
    this.items.delete(alias);
  }
}

/** Public metadata kept next to the wrapped secret (not secret: device id and which alias is current). */
export type IdentityRecord = { v: 1; deviceId: string; alias: string; createdAt: number };

export const parseIdentityRecord = (x: unknown): IdentityRecord | null => {
  const r = x as IdentityRecord | null;
  if (!r || r.v !== 1 || !isDeviceId(r.deviceId) || typeof r.alias !== 'string' || !validAlias(r.alias) || !Number.isSafeInteger(r.createdAt)) return null;
  return { v: 1, deviceId: r.deviceId, alias: r.alias, createdAt: r.createdAt };
};

/** Creates a fresh identity in the store. The alias carries a random suffix so a rotation never overwrites. */
export async function createIdentity(store: IdentityKeyStore, random: RandomSource, now: number): Promise<{ identity: DeviceIdentity; record: IdentityRecord }> {
  const suffix = Array.from(random(6), (b) => b.toString(16).padStart(2, '0')).join('');
  const alias = `circle-id-${suffix}`;
  if (!(await store.create(alias, DEVICE_SECRET_LEN))) throw new Error('key alias already exists');
  const secret = await store.unwrap(alias);
  if (!secret) throw new Error('key store did not return the new secret');
  const identity = new DeviceIdentity(secret);
  secret.fill(0);
  return { identity, record: { v: 1, deviceId: identity.deviceId, alias, createdAt: now } };
}

/** Opens the identity described by a stored record. Null if the store lost the secret (for example after a restore to another phone). */
export async function openIdentity(store: IdentityKeyStore, record: IdentityRecord): Promise<DeviceIdentity | null> {
  const secret = await store.unwrap(record.alias);
  if (!secret || secret.length !== DEVICE_SECRET_LEN) return null;
  const identity = new DeviceIdentity(secret, record.deviceId);
  secret.fill(0);
  return identity;
}

/** New keys for the same device id (key rotation). The caller appends the rotate-keys record and then removes the old alias. */
export async function rotateIdentity(store: IdentityKeyStore, random: RandomSource, current: IdentityRecord, now: number): Promise<{ identity: DeviceIdentity; record: IdentityRecord }> {
  const suffix = Array.from(random(6), (b) => b.toString(16).padStart(2, '0')).join('');
  const alias = `circle-id-${suffix}`;
  if (!(await store.create(alias, DEVICE_SECRET_LEN))) throw new Error('key alias already exists');
  const secret = await store.unwrap(alias);
  if (!secret) throw new Error('key store did not return the new secret');
  const identity = new DeviceIdentity(secret, current.deviceId);
  secret.fill(0);
  return { identity, record: { v: 1, deviceId: current.deviceId, alias, createdAt: now } };
}
