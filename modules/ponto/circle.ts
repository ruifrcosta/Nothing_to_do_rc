import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * FDAIE Circle, key store (CircleKeystoreModule.kt): a wrapping key AES-256-GCM in the Android Keystore
 * (StrongBox when the phone has it) protects the 64-byte device secret, generated in Kotlin by SecureRandom.
 * The Keystore key is not exportable; the wrapped secret lives in the app's private preferences.
 * Used by packages/circle/keystore-native.ts. Absent on the web preview and on older installed versions.
 */

export type CircleKeystoreLevel = 'strongbox' | 'tee' | 'software' | 'unknown';

export type CircleKeystoreNative = {
  /** Version of this native API. */
  version(): number;
  /** Where the wrapping key lives, and the Android API level. */
  info(): { available: boolean; level: CircleKeystoreLevel; sdk: number; detail: string };
  /** Generates `length` random bytes for `alias` and stores them wrapped. False if the alias exists. */
  create(alias: string, length: number): Promise<boolean>;
  /** The secret in Base64, or null when missing or no longer decryptable (for example after a restore to another phone). */
  unwrap(alias: string): Promise<string | null>;
  remove(alias: string): Promise<boolean>;
  /** n bytes (1 to 4096) from SecureRandom, in Base64. */
  randomBytes(n: number): string;
};

export const CircleKeystore: CircleKeystoreNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<CircleKeystoreNative>('FdaieCircleKeystore') : null;
