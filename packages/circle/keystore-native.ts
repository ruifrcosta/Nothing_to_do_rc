// FDAIE Circle: the Android Keystore implementation of IdentityKeyStore (modules/ponto/.../circle/CircleKeystoreModule.kt).
import { CircleKeystore, type CircleKeystoreNative } from '@nothing/native/circle';
import { fromB64u } from './bytes';
import { checkedRandom, platformRandom, type RandomSource } from './random';
import { validAlias, type IdentityKeyStore, type KeyStoreInfo } from './keystore';

function fromBase64(s: string): Uint8Array {
  // The native side returns standard Base64 with padding (android.util.Base64.NO_WRAP).
  return fromB64u(s.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'));
}

export class NativeKeyStore implements IdentityKeyStore {
  readonly kind = 'android-keystore' as const;
  constructor(private readonly native: CircleKeystoreNative) {}

  async info(): Promise<KeyStoreInfo> {
    try {
      const i = this.native.info();
      return { available: !!i.available, level: i.level, detail: i.detail };
    } catch (e) {
      return { available: false, level: 'unknown', detail: e instanceof Error ? e.message : 'error' };
    }
  }

  async create(alias: string, length: number) {
    if (!validAlias(alias) || length < 16 || length > 128) throw new Error('invalid alias or length');
    return await this.native.create(alias, length);
  }

  async unwrap(alias: string) {
    if (!validAlias(alias)) return null;
    const b = await this.native.unwrap(alias);
    return b ? fromBase64(b) : null;
  }

  async remove(alias: string) {
    if (validAlias(alias)) await this.native.remove(alias);
  }
}

/** The native store when this build has it. */
export const nativeKeyStore = (native: CircleKeystoreNative | null = CircleKeystore): NativeKeyStore | null => {
  if (!native || typeof native.create !== 'function' || typeof native.unwrap !== 'function') return null;
  return new NativeKeyStore(native);
};

/** SecureRandom from the native module, or crypto.getRandomValues; null when neither exists (never Math.random). */
export function deviceRandom(native: CircleKeystoreNative | null = CircleKeystore): RandomSource | null {
  if (native && typeof native.randomBytes === 'function') {
    return checkedRandom((n) => {
      if (n > 4096) throw new Error('random request too large');
      return fromBase64(native.randomBytes(n));
    });
  }
  const p = platformRandom();
  return p ? checkedRandom(p) : null;
}
