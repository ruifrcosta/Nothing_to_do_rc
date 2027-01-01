// FDAIE Circle: circle keys per epoch (docs/ecosystem/KEY-MANAGEMENT.md, section "Epochs").
//
// Each epoch has one fresh random 256-bit circle key. It is never derived from the previous key, so a
// device removed at epoch n cannot compute the key of epoch n+1 from anything it holds. The key is sent
// to each active member separately, inside a Noise KK session (session.ts); revoked devices are not
// recipients and cannot open a KK session with a member. Purpose keys (sync, continuity, relay) are
// derived from the epoch key with HKDF-SHA-256.
import { canonicalBytes, concat, fromB64u, parseCanonical, toB64u, utf8 } from './bytes';
import { activeMembers, isActiveAdmin, type CircleState } from './log';
import { bytesEqual, hkdfSha256 } from './primitives';
import type { RandomSource } from './random';

export type EpochKey = { circle: string; epoch: number; openedBy: string; key: Uint8Array };

export type EpochPurpose = 'sync' | 'continuity' | 'relay';

/** The device that issues the key of an epoch: the admin device that opened it, else the Anchor, else the first admin by id. */
export function epochKeyIssuer(state: CircleState, epoch: number): string | null {
  const opened = state.epochOpenedBy[String(epoch)];
  if (!opened) return null;
  if (opened.authorKind === 'device' && isActiveAdmin(state, opened.author)) return opened.author;
  const members = activeMembers(state);
  const anchor = members.find((m) => m.role === 'anchor' && m.capabilities.includes('admin'));
  if (anchor) return anchor.deviceId;
  const admins = members.filter((m) => m.capabilities.includes('admin')).map((m) => m.deviceId).sort();
  return admins[0] ?? null;
}

/** A new key for the current epoch of the state. Only the issuer should call this. */
export function newEpochKey(state: CircleState, random: RandomSource): EpochKey {
  return { circle: state.circleId, epoch: state.epoch, openedBy: state.epochOpenedBy[String(state.epoch)].hash, key: random(32) };
}

/** Devices that must receive the current epoch key: every active member except the sender. */
export const epochRecipients = (state: CircleState, selfId: string): string[] =>
  activeMembers(state).map((m) => m.deviceId).filter((id) => id !== selfId).sort();

const L_SUBKEY = utf8('FDAIE-Circle/v1/epoch-subkey\0');

export function deriveEpochSubkey(k: EpochKey, purpose: EpochPurpose): Uint8Array {
  return hkdfSha256(k.key, L_SUBKEY, concat(utf8(purpose), utf8('\0'), utf8(k.circle), utf8('\0'), utf8(String(k.epoch))), 32);
}

/** Plaintext of the epoch key message; it only ever travels inside a KK session. */
export const encodeEpochKey = (k: EpochKey): Uint8Array =>
  canonicalBytes({ t: 'epoch-key', v: 1, circle: k.circle, epoch: k.epoch, openedBy: k.openedBy, key: toB64u(k.key) });

export class EpochKeyError extends Error {
  constructor(public readonly code: 'format' | 'circle' | 'stale-log' | 'old-epoch' | 'opened-by' | 'sender' | 'revoked', message: string) {
    super(message);
    this.name = 'EpochKeyError';
  }
}

/**
 * Accepts an epoch key received from `senderId` over an authenticated KK session. The receiver's own
 * log decides: the sender must be the issuer of that epoch, the epoch must be the receiver's current
 * one, the opening record must match, and the receiver must still be an active member.
 */
export function acceptEpochKey(state: CircleState, selfId: string, senderId: string, bytes: Uint8Array): EpochKey {
  let m: { t?: unknown; v?: unknown; circle?: unknown; epoch?: unknown; openedBy?: unknown; key?: unknown };
  try { m = parseCanonical(bytes) as typeof m; } catch { throw new EpochKeyError('format', 'not an epoch key message'); }
  if (m.t !== 'epoch-key' || m.v !== 1 || typeof m.key !== 'string' || typeof m.openedBy !== 'string' || !Number.isSafeInteger(m.epoch)) throw new EpochKeyError('format', 'bad epoch key message');
  const epoch = m.epoch as number;
  if (m.circle !== state.circleId) throw new EpochKeyError('circle', 'key for another circle');
  if (epoch > state.epoch) throw new EpochKeyError('stale-log', 'sync the circle log before accepting this key');
  if (epoch < state.epoch) throw new EpochKeyError('old-epoch', 'key for an epoch that has ended');
  if (state.epochOpenedBy[String(epoch)]?.hash !== m.openedBy) throw new EpochKeyError('opened-by', 'key does not belong to this epoch');
  if (epochKeyIssuer(state, epoch) !== senderId) throw new EpochKeyError('sender', 'sender does not issue keys for this epoch');
  if (!state.members[selfId]?.active) throw new EpochKeyError('revoked', 'this device is not an active member');
  let key: Uint8Array;
  try { key = fromB64u(m.key); } catch { throw new EpochKeyError('format', 'bad key encoding'); }
  if (key.length !== 32) throw new EpochKeyError('format', 'bad key length');
  return { circle: state.circleId, epoch, openedBy: m.openedBy, key };
}

/** Keys of the epochs this device has held. Old keys stay to read old data; nothing goes backwards. */
export class EpochKeyring {
  private readonly keys = new Map<number, EpochKey>();

  add(k: EpochKey) {
    const have = this.keys.get(k.epoch);
    if (have && !bytesEqual(have.key, k.key)) throw new EpochKeyError('opened-by', 'a different key for this epoch is already held');
    this.keys.set(k.epoch, { ...k, key: k.key.slice() });
  }

  get(epoch: number) { const k = this.keys.get(epoch); return k ? { ...k, key: k.key.slice() } : null; }

  latest() {
    const epochs = [...this.keys.keys()];
    return epochs.length ? this.get(Math.max(...epochs)) : null;
  }

  epochs() { return [...this.keys.keys()].sort((a, b) => a - b); }

  /** For the recovery export only (recovery.ts encrypts it). */
  exportForRecovery() { return this.epochs().map((e) => { const k = this.keys.get(e)!; return { epoch: e, openedBy: k.openedBy, key: toB64u(k.key), circle: k.circle }; }); }
}
