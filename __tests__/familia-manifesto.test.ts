// Família no manifesto: componentes e permissões só no launcher e na app autónoma Família (plugins/withSolo.js);
// na versão para a Play Store sai a guarda de acessibilidade e o serviço fica só com a localização (plugins/withPlayPolicy.js).
/* eslint-disable @typescript-eslint/no-var-requires */
const { soloManifest } = require('../plugins/withSolo');
const { playManifest } = require('../plugins/withPlayPolicy');

const P = 'expo.modules.ponto.familia.';
const PERMS = ['FOREGROUND_SERVICE_LOCATION', 'ACCESS_BACKGROUND_LOCATION', 'PACKAGE_USAGE_STATS', 'SYSTEM_ALERT_WINDOW', 'FOREGROUND_SERVICE_SPECIAL_USE'];
const mk = () => ({
  manifest: {
    $: {},
    'uses-permission': PERMS.map((p) => ({ $: { 'android:name': `android.permission.${p}` } })),
    application: [{
      activity: [],
      service: [{ $: { 'android:name': `${P}FamiliaServico` } }, { $: { 'android:name': `${P}FamiliaGuarda` } }],
      receiver: [{ $: { 'android:name': `${P}FamiliaArranque` } }],
    }],
  },
});
const kept = (m: any) => m.manifest['uses-permission'].filter((p: any) => !p.$['tools:node']).map((p: any) => p.$['android:name'].replace('android.permission.', '')).sort();
const removed = (m: any, tag: string, cls: string) => m.manifest.application[0][tag].some((x: any) => x.$['android:name'] === P + cls && x.$['tools:node'] === 'remove');

describe('Família no manifesto', () => {
  it('a app autónoma Família mantém serviço, guarda, arranque, permissões e o filtro por DNS', () => {
    const m = soloManifest(mk(), { usesHealth: false, adBlock: true, app: 'familia' });
    expect(kept(m)).toEqual([...PERMS].sort());
    for (const [tag, cls] of [['service', 'FamiliaServico'], ['service', 'FamiliaGuarda'], ['receiver', 'FamiliaArranque']]) expect(removed(m, tag, cls)).toBe(false);
  });

  it('as outras apps autónomas retiram tudo o que é da Família', () => {
    const m = soloManifest(mk(), { usesHealth: false, app: 'notas' });
    expect(kept(m)).toEqual([]);
    for (const [tag, cls] of [['service', 'FamiliaServico'], ['service', 'FamiliaGuarda'], ['receiver', 'FamiliaArranque']]) expect(removed(m, tag, cls)).toBe(true);
  });

  it('Play Store: sem a guarda; o serviço declara só a localização', () => {
    const m = playManifest(mk());
    expect(removed(m, 'service', 'FamiliaGuarda')).toBe(true);
    const servico = m.manifest.application[0].service.filter((s: any) => s.$['android:name'] === `${P}FamiliaServico`);
    expect(servico).toEqual([{ $: { 'android:name': `${P}FamiliaServico`, 'android:foregroundServiceType': 'location', 'tools:replace': 'android:foregroundServiceType' } }]);
  });

  it('Play Store numa app autónoma sem a Família: o serviço continua retirado', () => {
    const m = playManifest(soloManifest(mk(), { usesHealth: false, app: 'notas' }));
    const servico = m.manifest.application[0].service.filter((s: any) => s.$['android:name'] === `${P}FamiliaServico`);
    expect(servico).toEqual([{ $: { 'android:name': `${P}FamiliaServico`, 'tools:node': 'remove' } }]);
  });
});
