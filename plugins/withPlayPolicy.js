// Versão para a Play Store (NOTHING_CANAL=play). A Google não aceita apps que se actualizam sozinhas fora da
// Play Store nem que instalam ou removem outras apps: retira essas permissões e os receptores correspondentes.
// A política Device and Network Abuse também proíbe bloquear anúncios de outras apps: sai o bloqueio por DNS
// (serviço VPN e mosaico). O bloqueio dentro das páginas do NOTHING fica. O centro próprio também sai (ver SERVICES).
const { withAndroidManifest } = require('expo/config-plugins');

const PERMS = [
  'android.permission.REQUEST_INSTALL_PACKAGES', 'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', 'android.permission.REQUEST_DELETE_PACKAGES', 'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION',
  'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
];
const RECEIVERS = ['expo.modules.ponto.UpdateReceiver', 'expo.modules.ponto.StoreReceiver'];
// Centro próprio do NOTHING (serviço de acessibilidade que desenha o centro por cima das apps): a Play Store só
// aceita a acessibilidade para ajudar pessoas com deficiência, por isso sai desta versão. Fica no GitHub e nas
// lojas alternativas (docs/TEMA-SISTEMA.md, Centro próprio).
const SERVICES = ['expo.modules.ponto.AdBlockVpnService', 'expo.modules.ponto.AdBlockTile', 'expo.modules.ponto.centro.CentroService'];

function playManifest(manifest) {
  manifest.manifest.$['xmlns:tools'] = manifest.manifest.$['xmlns:tools'] || 'http://schemas.android.com/tools';
  const perms = (manifest.manifest['uses-permission'] || []).filter((p) => !PERMS.includes(p.$['android:name']));
  for (const name of PERMS) perms.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  manifest.manifest['uses-permission'] = perms;
  const app = manifest.manifest.application[0];
  app.receiver = (app.receiver || []).filter((r) => !RECEIVERS.includes(r.$['android:name']));
  for (const name of RECEIVERS) app.receiver.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  app.service = (app.service || []).filter((r) => !SERVICES.includes(r.$['android:name']));
  for (const name of SERVICES) app.service.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  return manifest;
}

module.exports = function withPlayPolicy(config) {
  return withAndroidManifest(config, (c) => { c.modResults = playManifest(c.modResults); return c; });
};
module.exports.playManifest = playManifest;
