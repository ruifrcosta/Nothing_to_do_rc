// FDAIE Circle: source of random bytes. Never Math.random.
//
// On Android the source is java.security.SecureRandom through the native module (keystore-native.ts);
// in Node and on the web it is crypto.getRandomValues. Tests pass a fixed source only where a published
// vector needs fixed ephemeral keys.

export type RandomSource = (n: number) => Uint8Array;

/** crypto.getRandomValues when the runtime has it (Node 20+, browsers). Null in Hermes without a polyfill. */
export function platformRandom(): RandomSource | null {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (!c || typeof c.getRandomValues !== 'function') return null;
  return (n: number) => {
    if (!Number.isSafeInteger(n) || n < 0 || n > 65536) throw new Error('invalid random length');
    const out = new Uint8Array(n);
    c.getRandomValues!(out);
    return out;
  };
}

/** Wraps a source and refuses obviously broken output (wrong length, or 32+ bytes that are all equal). */
export function checkedRandom(src: RandomSource): RandomSource {
  return (n: number) => {
    const out = src(n);
    if (!(out instanceof Uint8Array) || out.length !== n) throw new Error('random source returned the wrong length');
    if (n >= 32 && out.every((b) => b === out[0])) throw new Error('random source looks broken');
    return out;
  };
}
