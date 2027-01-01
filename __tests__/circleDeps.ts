/**
 * FDAIE Circle tests need the audited crypto packages (packages/circle/primitives.ts). While they are not
 * installed, the Circle suites are skipped with this message instead of failing or running a stub.
 */
export const CIRCLE_PACKAGES = ['@noble/curves/ed25519.js', '@noble/hashes/sha2.js', '@noble/ciphers/chacha.js', '@scure/bip39'];

export const CIRCLE_INSTALL = 'npx expo install @noble/curves@2.5.2 @noble/hashes@2.5.1 @noble/ciphers@2.5.0 @scure/bip39@2.5.0';

export const missingCirclePackages = (): string[] => CIRCLE_PACKAGES.filter((m) => {
  try { require.resolve(m); return false; } catch { return true; }
});

const missing = missingCirclePackages();

/** describe, or describe.skip with the reason and the install command when a package is missing. */
export const describeCircle = (name: string, fn: () => void) => {
  if (!missing.length) return describe(name, fn);
  return describe.skip(`${name} [skipped: missing ${missing.join(', ')}; install with: ${CIRCLE_INSTALL}]`, fn);
};
