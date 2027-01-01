// Escreve res/xml/network_security_config.xml e liga-o ao manifesto (android:networkSecurityConfig). O conteúdo vem
// de plugins/rede.js: o launcher (sem NOTHING_APP) aceita http onde os seus módulos o pedem; cada app autónoma só
// se um dos seus módulos o pedir. Tira também android:usesCleartextTraffic, que a configuração substitui.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const { planoRede, xmlRede } = require('./rede');

function modulosDe(app) {
  if (!app) return null;
  const pj = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', app, 'package.json'), 'utf8'));
  return (pj.nothing && pj.nothing.modulos) || [];
}

function aplicarManifesto(manifest) {
  const app = manifest.manifest.application[0];
  app.$['android:networkSecurityConfig'] = '@xml/network_security_config';
  delete app.$['android:usesCleartextTraffic'];
  return manifest;
}

module.exports = function withRedeSegura(config, props = {}) {
  const app = props.app !== undefined ? props.app : process.env.NOTHING_APP || null;
  const plano = planoRede(props.modulos !== undefined ? props.modulos : modulosDe(app));
  config = withDangerousMod(config, ['android', async (c) => {
    const dir = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'network_security_config.xml'), xmlRede(plano));
    return c;
  }]);
  return withAndroidManifest(config, (c) => { c.modResults = aplicarManifesto(c.modResults); return c; });
};
module.exports.aplicarManifesto = aplicarManifesto;
