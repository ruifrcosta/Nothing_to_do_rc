// FDAIE Circle: feature flag. Off by default; the "Os meus dispositivos" screen appears only when
// EXPO_PUBLIC_FDAIE_CIRCLE=1 at build time and the audited crypto packages are installed.
// Phase 1 has no network transport, so the screen is a preview.
import { circleCryptoAvailable } from './primitives';

export const circleEnabled = (): boolean => process.env.EXPO_PUBLIC_FDAIE_CIRCLE === '1' && circleCryptoAvailable();
