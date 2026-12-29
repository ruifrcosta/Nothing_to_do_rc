// App NOTHING autónoma (NOTHING_APP=<nome>): o módulo nativo traz componentes do launcher (widgets, mosaicos das
// Definições rápidas, teclado, acessibilidade, fundo animado, receptor de actualizações). Numa app autónoma não
// fazem sentido e apareceriam repetidos no telefone, por isso são retirados do manifesto final com tools:node="remove".
const { withAndroidManifest } = require('expo/config-plugins');

const LAUNCHER_ONLY = [
  ['receiver', 'ClockWidget'], ['receiver', 'WeekWidget'], ['receiver', 'BatteryWidget'], ['receiver', 'PlayerWidget'],
  ['receiver', 'SearchWidget'], ['receiver', 'UpdateReceiver'], ['receiver', 'StoreReceiver'],
  ['service', 'FdaieTile'], ['service', 'VoiceTile'], ['service', 'MusicTile'], ['activity', 'AssistActivity'],
  ['service', 'PontoWallpaper'], ['service', 'MediaListener'], ['service', 'PontoAccessibility'], ['service', 'KeyboardService'],
  // Centro próprio do NOTHING: só o launcher.
  ['service', 'centro.CentroService'],
];
const HEALTH = [['activity', 'HealthPrivacyActivity'], ['activity', 'HealthPermissionUsage']];
// Bloqueio de anúncios por DNS (VPN local e mosaico): só o launcher e a app autónoma Navegador o mantêm.
const ADBLOCK = [['service', 'AdBlockVpnService'], ['service', 'AdBlockTile']];
const PERMS_ADBLOCK = ['android.permission.FOREGROUND_SERVICE_SPECIAL_USE'];

// Permissões que só o launcher usa (instalar e remover apps, fundo, painel, definições do sistema, voz).
const PERMS_LAUNCHER = [
  'android.permission.REQUEST_INSTALL_PACKAGES', 'android.permission.REQUEST_DELETE_PACKAGES',
  'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION', 'android.permission.SET_WALLPAPER', 'android.permission.SET_WALLPAPER_HINTS',
  'android.permission.EXPAND_STATUS_BAR', 'android.permission.WRITE_SETTINGS', 'android.permission.RECORD_AUDIO',
  'android.permission.ACCESS_NOTIFICATION_POLICY', 'com.android.alarm.permission.SET_ALARM',
  'android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.QUERY_ALL_PACKAGES', 'android.permission.BIND_ACCESSIBILITY_SERVICE',
];
const PERMS_HEALTH_PREFIX = 'android.permission.health.';

// Relógio do NOTHING (alarmes que tocam pelo próprio NOTHING): só o launcher e a app autónoma Relógio.
const CLOCK = [['activity', 'relogio.AlarmActivity'], ['service', 'relogio.AlarmService'], ['receiver', 'relogio.ClockReceiver'], ['receiver', 'relogio.ClockBootReceiver']];
const PERMS_CLOCK = ['android.permission.USE_FULL_SCREEN_INTENT', 'android.permission.FOREGROUND_SERVICE_SYSTEM_EXEMPTED', 'android.permission.USE_EXACT_ALARM'];
// Câmara do NOTHING (CameraX): o launcher e as apps que fotografam (Saúde, nas Calorias, e Notas).
const CAMERA = [['activity', 'camara.CamaraActivity']];
const PERMS_CAMERA = ['android.permission.CAMERA'];
const CAMERA_APPS = ['saude', 'notas'];
// Ficheiros e Galeria: leitura das fotografias, vídeos e áudio só no launcher e na app autónoma Ficheiros.
const PERMS_MEDIA = ['android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VIDEO', 'android.permission.READ_MEDIA_AUDIO', 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED'];

function soloManifest(manifest, { usesHealth, adBlock = false, app: soloApp = null }) {
  manifest.manifest.$['xmlns:tools'] = manifest.manifest.$['xmlns:tools'] || 'http://schemas.android.com/tools';
  const app = manifest.manifest.application[0];
  const clock = soloApp === 'relogio';
  const camera = CAMERA_APPS.includes(soloApp);
  const media = soloApp === 'ficheiros';
  const remove = [...LAUNCHER_ONLY, ...(usesHealth ? [] : HEALTH), ...(adBlock ? [] : ADBLOCK), ...(clock ? [] : CLOCK), ...(camera ? [] : CAMERA)];
  for (const [tag, cls] of remove) {
    const name = `expo.modules.ponto.${cls}`;
    app[tag] = (app[tag] || []).filter((e) => e.$['android:name'] !== name);
    app[tag].push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  }
  const perms = manifest.manifest['uses-permission'] || [];
  // As Conversas autónomas gravam notas de voz: mantêm o microfone.
  const launcherPerms = soloApp === 'chat' ? PERMS_LAUNCHER.filter((x) => x !== 'android.permission.RECORD_AUDIO') : PERMS_LAUNCHER;
  const dropList = [...launcherPerms, ...(adBlock ? [] : PERMS_ADBLOCK), ...(clock ? [] : PERMS_CLOCK), ...(camera ? [] : PERMS_CAMERA), ...(media ? [] : PERMS_MEDIA)];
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
    c.modResults = soloManifest(c.modResults, { usesHealth: !!props.usesHealth, adBlock, app: process.env.NOTHING_APP || null });
    return c;
  });
};
module.exports.soloManifest = soloManifest;
