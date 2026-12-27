/// <reference types="jest" />
import {
  DEFAULT_POLICY, _resetSession, cleanPolicy, hasUnlockMethod, isUnlocked, lockNow, markUnlocked, onAppState, onLeaveProtected,
  protectedScope, secretLoad, secretSave, takeManualLock, validPin, waitText, type LockPolicy,
} from '@nothing/core/security';
import type { SecurityInfo } from '@nothing/native';
import { load, save } from '@nothing/core/storage';

const on: LockPolicy = { ...DEFAULT_POLICY, enabled: true, timeout: 1 };
const info = (p: Partial<SecurityInfo>): SecurityInfo => ({ sdk: 34, biometric: 'none-enrolled', deviceSecure: false, pinSet: false, pinLength: 0, pinWaitMs: 0, pinFails: 0, vault: true, recentsHide: true, ...p });

describe('política de bloqueio', () => {
  test('limpa valores guardados estragados', () => {
    const p = cleanPolicy({ enabled: 'sim', timeout: 7, apps: ['wallet', 3], secure: false });
    expect(p.enabled).toBe(false);
    expect(p.timeout).toBe(DEFAULT_POLICY.timeout);
    expect(p.apps).toEqual(['wallet']);
    expect(p.secure).toBe(false);
    expect(cleanPolicy(null)).toEqual(DEFAULT_POLICY);
  });

  test('zonas protegidas', () => {
    expect(protectedScope({ moduleId: 'wallet', screen: 'index' }, DEFAULT_POLICY)).toBeNull();
    expect(protectedScope({ moduleId: 'wallet', screen: 'index' }, on)).toBe('wallet');
    expect(protectedScope({ moduleId: 'news', screen: 'index' }, on)).toBeNull();
    expect(protectedScope({ moduleId: null, screen: 'home' }, on)).toBeNull();
    expect(protectedScope({ moduleId: null, screen: 'settings' }, on)).toBe('settings');
    const semDefinicoes = { ...on, settings: false };
    expect(protectedScope({ moduleId: null, screen: 'settings', params: {} }, semDefinicoes)).toBeNull();
    expect(protectedScope({ moduleId: null, screen: 'settings', params: { section: 'privacidade' } }, semDefinicoes)).toBe('settings');
  });

  test('forma de desbloquear', () => {
    expect(hasUnlockMethod(null, on)).toBe(false);
    expect(hasUnlockMethod(info({}), on)).toBe(false);
    expect(hasUnlockMethod(info({ pinSet: true }), { ...on, biometric: false })).toBe(true);
    expect(hasUnlockMethod(info({ deviceSecure: true }), on)).toBe(true);
    expect(hasUnlockMethod(info({ deviceSecure: true }), { ...on, biometric: false })).toBe(false);
  });

  test('PIN e espera', () => {
    expect(validPin('1234')).toBe(true);
    expect(validPin('12345678')).toBe(true);
    expect(validPin('123')).toBe(false);
    expect(validPin('123456789')).toBe(false);
    expect(validPin('12a4')).toBe(false);
    expect(waitText(30000)).toBe('30 s');
    expect(waitText(60000)).toBe('1 minuto');
    expect(waitText(240000)).toBe('4 minutos');
  });
});

describe('sessão', () => {
  beforeEach(() => _resetSession());

  test('volta a bloquear depois do tempo em segundo plano', () => {
    markUnlocked();
    onAppState('background', 1000, on);
    expect(onAppState('active', 1000 + 30000, on)).toBe(true);
    onAppState('background', 2000, on);
    expect(onAppState('active', 2000 + 61000, on)).toBe(false);
  });

  test('Imediatamente bloqueia ao sair da app e ao ir para segundo plano', () => {
    const now: LockPolicy = { ...on, timeout: 0 };
    markUnlocked();
    onLeaveProtected(now);
    expect(isUnlocked()).toBe(false);
    markUnlocked();
    onAppState('background', 0, now);
    expect(isUnlocked()).toBe(false);
  });

  test('Bloquear agora não abre a impressão digital sozinho', () => {
    markUnlocked();
    lockNow();
    expect(isUnlocked()).toBe(false);
    expect(takeManualLock()).toBe(true);
    expect(takeManualLock()).toBe(false);
  });
});

describe('segredos sem cofre', () => {
  test('usa o armazenamento normal fora do Android', async () => {
    await secretSave('teste:chave', 'abc');
    expect(await load('teste:chave', '')).toBe('abc');
    expect(await secretLoad('teste:chave')).toBe('abc');
    await save('teste:chave', '');
    expect(await secretLoad('teste:chave')).toBe('');
  });
});
