// Assinatura própria das versões publicadas. As chaves nunca estão no repositório: o GitHub Actions entrega-as
// por segredos (NOTHING_KEYSTORE com o caminho do ficheiro, NOTHING_KEYSTORE_PASSWORD, NOTHING_KEY_ALIAS,
// NOTHING_KEY_PASSWORD). Sem esses segredos, a compilação continua com a chave de depuração, como até aqui.
const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE = `
        release {
            if (System.getenv('NOTHING_KEYSTORE')) {
                storeFile file(System.getenv('NOTHING_KEYSTORE'))
                storePassword System.getenv('NOTHING_KEYSTORE_PASSWORD')
                keyAlias System.getenv('NOTHING_KEY_ALIAS')
                keyPassword System.getenv('NOTHING_KEY_PASSWORD')
            }
        }`;

function applySigning(gradle) {
  if (gradle.includes("System.getenv('NOTHING_KEYSTORE')")) return gradle;
  let out = gradle.replace(/signingConfigs\s*\{/, (m) => m + RELEASE);
  // Dentro de buildTypes.release, troca a chave de depuração pela própria quando existe.
  out = out.replace(/(release\s*\{[^{}]*?)signingConfig signingConfigs\.debug/, "$1signingConfig System.getenv('NOTHING_KEYSTORE') ? signingConfigs.release : signingConfigs.debug");
  return out;
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (c) => {
    if (c.modResults.language === 'groovy') c.modResults.contents = applySigning(c.modResults.contents);
    return c;
  });
};
module.exports.applySigning = applySigning;
