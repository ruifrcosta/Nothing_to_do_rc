import { MIN_API_LEVEL, featureSupport, installable, isHuaweiChinaModel, limitations, parseCapabilities, readCapabilities } from '../packages/core/capabilities';
import { nearbyPermissions } from '../apps/chat/nearbyProto';
import { nearbyTransport } from '../modules/ponto/nearby';

// Huawei P40 Pro global (ELS-NX9), EMUI 12 sobre Android 10, sem serviços Google, com HMS.
const P40_GLOBAL = {
  sdk: 29, release: '10', manufacturer: 'HUAWEI', brand: 'HUAWEI', model: 'ELS-NX9',
  hasGms: false, gmsInstalled: false, hasPlayStore: false, hasHms: true, hasAppGallery: true,
  harmonyOs: false, emui: 'EmotionUI_12.0.0',
  bluetooth: true, bluetoothLe: true, wifiDirect: true, gps: true,
  stepCounter: true, stepDetector: true, healthConnect: false,
};
const PIXEL = { ...P40_GLOBAL, sdk: 35, release: '15', manufacturer: 'Google', brand: 'google', model: 'Pixel 8', hasGms: true, gmsInstalled: true, hasPlayStore: true, hasHms: false, hasAppGallery: false, emui: null, healthConnect: true };

describe('ficha do aparelho (Huawei P40 Pro)', () => {
  test('P40 Pro global: sem serviços Google, não é versão chinesa, instala (Android 10 = API 29)', () => {
    const c = parseCapabilities(P40_GLOBAL);
    expect(c.native).toBe(true);
    expect(c.isHuawei).toBe(true);
    expect(c.hasGms).toBe(false);
    expect(c.huaweiChina).toBe(false);
    expect(c.apiLevel).toBe(29);
    expect(installable(c.apiLevel)).toBe(true);
    expect(MIN_API_LEVEL).toBeLessThanOrEqual(29);
  });

  test('modelos chineses reconhecidos (ELS-AN00, ELS-TN00, ALN-AL00), globais não', () => {
    expect(isHuaweiChinaModel('HUAWEI', 'ELS-AN00')).toBe(true);
    expect(isHuaweiChinaModel('HUAWEI', 'ELS-TN00')).toBe(true);
    expect(isHuaweiChinaModel('HUAWEI', 'ALN-AL00')).toBe(true);
    expect(isHuaweiChinaModel('HUAWEI', 'ELS-NX9')).toBe(false);
    expect(isHuaweiChinaModel('HUAWEI', 'ELS-N04')).toBe(false);
    expect(isHuaweiChinaModel('Xiaomi', 'M2012K11AG')).toBe(false);
    expect(parseCapabilities({ ...P40_GLOBAL, model: 'ELS-AN00', harmonyOs: true }).huaweiChina).toBe(true);
  });

  test('funções no P40 Pro: alternativas em vez de erros', () => {
    const c = parseCapabilities(P40_GLOBAL);
    expect(featureSupport(c, 'nearby')).toMatchObject({ ok: true, mode: 'alternative' });
    expect(featureSupport(c, 'watch')).toMatchObject({ ok: false, mode: 'none' });
    expect(featureSupport(c, 'healthConnect').ok).toBe(false);
    expect(featureSupport(c, 'healthConnect').reason).toContain('sensor de passos');
    expect(featureSupport(c, 'steps')).toMatchObject({ ok: true, mode: 'normal', reason: null });
    expect(featureSupport(c, 'location')).toMatchObject({ ok: true, mode: 'alternative' });
    expect(featureSupport(c, 'defaultLauncher').ok).toBe(true);
    expect(featureSupport(c, 'pushNotifications').ok).toBe(true);
  });

  test('versão chinesa: ecrã inicial bloqueado', () => {
    const c = parseCapabilities({ ...P40_GLOBAL, model: 'ELS-AN00' });
    expect(featureSupport(c, 'defaultLauncher')).toMatchObject({ ok: false, mode: 'none' });
  });

  test('telefone com serviços Google: tudo normal, sem limitações', () => {
    const c = parseCapabilities(PIXEL);
    for (const f of ['nearby', 'watch', 'healthConnect', 'steps', 'location', 'defaultLauncher'] as const) {
      expect(featureSupport(c, f)).toEqual({ ok: true, mode: 'normal', reason: null });
    }
    expect(limitations(c)).toEqual([]);
  });

  test('sem Bluetooth nem serviços Google: Perto de mim escondido', () => {
    const c = parseCapabilities({ ...P40_GLOBAL, bluetooth: false });
    expect(featureSupport(c, 'nearby')).toMatchObject({ ok: false, mode: 'none' });
  });

  test('versão antiga da app (sem a leitura nativa): deduz pela Play Store', () => {
    const c = parseCapabilities(null, { manufacturer: 'HUAWEI', model: 'ELS-NX9', sdk: 29, isTablet: false, hasPlayStore: false, hasAppGallery: true, isHuawei: true });
    expect(c.native).toBe(false);
    expect(c.hasGms).toBe(false);
    expect(c.hasAppGallery).toBe(true);
    expect(c.healthConnect).toBe(false);
    expect(featureSupport(c, 'watch').ok).toBe(false);
  });

  test('fora do Android: nada disponível, sem rebentar', () => {
    const c = parseCapabilities(null, null, false);
    expect(featureSupport(c, 'nearby').ok).toBe(false);
    expect(featureSupport(c, 'nearby').reason).toBe('Só existe na app Android instalada.');
    expect(() => readCapabilities(true)).not.toThrow();
  });

  test('limitações do P40 Pro listadas com uma linha cada', () => {
    const list = limitations(parseCapabilities(P40_GLOBAL));
    expect(list.map((x) => x.feature)).toEqual(['nearby', 'location', 'healthConnect', 'watch']);
    for (const x of list) {
      expect(x.support.reason).toBeTruthy();
      expect(x.support.reason).not.toMatch(/[\u2013\u2014\u00b7\u00ab\u00bb]/);
    }
  });
});

describe('Perto de mim no modo Bluetooth', () => {
  test('Android 10 (P40 Pro): só a localização exacta', () => {
    expect(nearbyPermissions(29, true)).toEqual(['android.permission.ACCESS_FINE_LOCATION']);
  });
  test('Android 13 ou superior no modo Bluetooth também pede a localização exacta', () => {
    expect(nearbyPermissions(34, true)).toContain('android.permission.ACCESS_FINE_LOCATION');
    expect(nearbyPermissions(34, true)).toContain('android.permission.BLUETOOTH_SCAN');
    expect(nearbyPermissions(34)).not.toContain('android.permission.ACCESS_FINE_LOCATION');
  });
  test('transporte lido com segurança em versões antigas e sem módulo', () => {
    expect(nearbyTransport(null)).toBe('none');
    const old = { available: () => true } as any;
    expect(nearbyTransport(old)).toBe('google');
    const fb = { available: () => true, transport: () => 'bluetooth' } as any;
    expect(nearbyTransport(fb)).toBe('bluetooth');
    const broken = { available: () => { throw new Error('x'); } } as any;
    expect(nearbyTransport(broken)).toBe('none');
  });
});
