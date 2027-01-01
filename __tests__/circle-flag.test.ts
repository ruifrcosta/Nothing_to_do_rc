/**
 * FDAIE Circle: feature flag and behaviour without the crypto packages (always runs).
 */
import { missingCirclePackages } from './circleDeps';
import { circleEnabled } from '../packages/circle/flag';
import { circleCryptoAvailable, sha256 } from '../packages/circle/primitives';
import { SETTINGS_SECTIONS } from '../launcher/settingsSections';

describe('circle flag', () => {
  it('is off by default and the devices section stays hidden', () => {
    expect(process.env.EXPO_PUBLIC_FDAIE_CIRCLE).toBeUndefined();
    expect(circleEnabled()).toBe(false);
    expect(SETTINGS_SECTIONS.some((s) => s.id === 'dispositivos')).toBe(false);
  });

  it('reports whether the audited packages are installed, and refuses to run without them', () => {
    const missing = missingCirclePackages().length > 0;
    expect(circleCryptoAvailable()).toBe(!missing);
    if (missing) expect(() => sha256(new Uint8Array(0))).toThrow(/not installed/);
    else expect(sha256(new Uint8Array(0))).toHaveLength(32);
  });
});
