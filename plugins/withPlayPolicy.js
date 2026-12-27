// Versão para a Play Store (NOTHING_CANAL=play). A Google não aceita apps que se actualizam sozinhas fora da
// Play Store nem que instalam ou removem outras apps: retira essas permissões e os receptores correspondentes.
const { withAndroidManifest } = require('expo/config-plugins');

const PERMS = ['android.permission.REQUEST_INSTALL_PACKAGES', 'android.permission.REQUEST_DELETE_PACKAGES', 'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION'];
const RECEIVERS = ['expo.modules.ponto.UpdateReceiver', 'expo.modules.ponto.StoreReceiver'];

function playManifest(manifest) {
  manifest.manifest.$['xmlns:tools'] = manifest.manifest.$['xmlns:tools'] || 'http://schemas.android.com/tools';
  const perms = (manifest.manifest['uses-permission'] || []).filter((p) => !PERMS.includes(p.$['android:name']));
  for (const name of PERMS) perms.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  manifest.manifest['uses-permission'] = perms;
  const app = manifest.manifest.application[0];
  app.receiver = (app.receiver || []).filter((r) => !RECEIVERS.includes(r.$['android:name']));
  for (const name of RECEIVERS) app.receiver.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  return manifest;
}

module.exports = function withPlayPolicy(config) {
  return withAndroidManifest(config, (c) => { c.modResults = playManifest(c.modResults); return c; });
};
module.exports.playManifest = playManifest;
