// App NOTHING autónoma (NOTHING_APP=<nome>): o módulo nativo traz componentes do launcher (widgets, mosaicos das
// Definições rápidas, teclado, acessibilidade, fundo animado, receptor de actualizações). Numa app autónoma não
// fazem sentido e apareceriam repetidos no telefone, por isso são retirados do manifesto final com tools:node="remove".
const { withAndroidManifest } = require('expo/config-plugins');

const LAUNCHER_ONLY = [
  ['receiver', 'ClockWidget'], ['receiver', 'WeekWidget'], ['receiver', 'BatteryWidget'], ['receiver', 'PlayerWidget'],
  ['receiver', 'SearchWidget'], ['receiver', 'UpdateReceiver'], ['receiver', 'StoreReceiver'],
  ['service', 'FdaieTile'], ['service', 'VoiceTile'], ['service', 'MusicTile'], ['activity', 'AssistActivity'],
  ['service', 'PontoWallpaper'], ['service', 'MediaListener'], ['service', 'PontoAccessibility'], ['service', 'KeyboardService'],
];
const HEALTH = [['activity', 'HealthPrivacyActivity'], ['activity', 'HealthPermissionUsage']];
// Bloqueio de anúncios por DNS (VPN local e mosaico): só o launcher e a app autónoma Navegador o mantêm.
const ADBLOCK = [['service', 'AdBlockVpnService'], ['service', 'AdBlockTile']];
const PERMS_ADBLOCK = ['android.permission.FOREGROUND_SERVICE_SPECIAL_USE'];

// Permissões que só o launcher usa (instalar e remover apps, fundo, painel, definições do sistema, voz).
const PERMS_LAUNCHER = [
  'android.permission.REQUEST_INSTALL_PACKAGES', 'android.permission.REQUEST_DELETE_PACKAGES',
  'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION', 'android.permission.SET_WALLPAPER',
  'android.permission.EXPAND_STATUS_BAR', 'android.permission.WRITE_SETTINGS', 'android.permission.RECORD_AUDIO',
  'android.permission.ACCESS_NOTIFICATION_POLICY', 'com.android.alarm.permission.SET_ALARM',
  'android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.QUERY_ALL_PACKAGES', 'android.permission.BIND_ACCESSIBILITY_SERVICE',
];
const PERMS_HEALTH_PREFIX = 'android.permission.health.';

function soloManifest(manifest, { usesHealth, adBlock = false }) {
  manifest.manifest.$['xmlns:tools'] = manifest.manifest.$['xmlns:tools'] || 'http://schemas.android.com/tools';
  const app = manifest.manifest.application[0];
  const remove = [...LAUNCHER_ONLY, ...(usesHealth ? [] : HEALTH), ...(adBlock ? [] : ADBLOCK)];
  for (const [tag, cls] of remove) {
    const name = `expo.modules.ponto.${cls}`;
    app[tag] = (app[tag] || []).filter((e) => e.$['android:name'] !== name);
    app[tag].push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  }
  const perms = manifest.manifest['uses-permission'] || [];
  const dropList = adBlock ? PERMS_LAUNCHER : [...PERMS_LAUNCHER, ...PERMS_ADBLOCK];
  const drop = new Set(dropList);
  const kept = perms.filter((p) => !drop.has(p.$['android:name']) && (usesHealth || !p.$['android:name'].startsWith(PERMS_HEALTH_PREFIX)));
  for (const name of dropList) kept.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  manifest.manifest['uses-permission'] = kept;
  // Sem HOME: a app autónoma nunca se oferece como ecrã inicial.
  for (const act of app.activity || []) {
    for (const f of act['intent-filter'] || []) {
      f.category = (f.category || []).filter((c) => !['android.intent.category.HOME', 'android.intent.category.DEFAULT'].includes(c.$['android:name']) || !(f.category || []).some((x) => x.$['android:name'] === 'android.intent.category.HOME'));
    }
  }
  return manifest;
}

module.exports = function withSolo(config, props = {}) {
  return withAndroidManifest(config, (c) => {
    // adBlock: por defeito só na app autónoma Navegador (app.config.js pode passar o valor explicitamente).
    const adBlock = props.adBlock !== undefined ? !!props.adBlock : process.env.NOTHING_APP === 'navegador';
    c.modResults = soloManifest(c.modResults, { usesHealth: !!props.usesHealth, adBlock });
    return c;
  });
};
module.exports.soloManifest = soloManifest;
