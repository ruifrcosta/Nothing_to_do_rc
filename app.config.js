// Configuração dinâmica: sem NOTHING_APP compila o launcher (app.json tal como está);
// com NOTHING_APP=<nome> compila a app NOTHING autónoma de apps/<nome> (nome, pacote Android, versão e ícone próprios).
const fs = require('fs');
const path = require('path');
const { readTaskTable } = require('./plugins/appTasks');

const LAUNCHER_ONLY_PLUGINS = ['./plugins/withLauncher', './plugins/withModuleIcons', 'llama.rn'];

/** versionCode a partir da versão semântica: 1.2.3 dá 1002003. Sobe sempre que a versão sobe. */
function codeOf(version) {
  const [a, b, c] = String(version).split('.').map((n) => parseInt(n, 10) || 0);
  return a * 1000000 + b * 1000 + c;
}

/** Versão para a Play Store (NOTHING_CANAL=play): sem auto-actualização nem instalação de apps. */
function withCanal(config) {
  if (process.env.NOTHING_CANAL !== 'play') return config;
  return {
    ...config,
    plugins: [...(config.plugins || []), './plugins/withPlayPolicy'],
    extra: { ...(config.extra || {}), nothingCanal: 'play' },
  };
}

module.exports = ({ config }) => withCanal(build(config));

function build(config) {
  const app = process.env.NOTHING_APP;
  // Launcher: as apps com tarefa própria (plugins/appTasks.js, docs/APPS-REAIS.md) vão também para o JavaScript.
  if (!app) return { ...config, extra: { ...(config.extra || {}), nothingTasks: readTaskTable() } };
  if (!/^[a-z]{2,20}$/.test(app)) throw new Error(`NOTHING_APP inválido: ${app}`);
  const pj = JSON.parse(fs.readFileSync(path.join(__dirname, 'apps', app, 'package.json'), 'utf8'));
  const meta = pj.nothing || {};
  const first = (meta.modulos || [])[0];
  const icons = path.join(__dirname, 'assets', 'module-icons');
  const has = (f) => fs.existsSync(path.join(icons, f));
  const plugins = (config.plugins || []).filter((p) => !LAUNCHER_ONLY_PLUGINS.includes(Array.isArray(p) ? p[0] : p));
  // Permissões e componentes nativos pelos módulos da app (plugins/permissoes.js).
  plugins.push(['./plugins/withSolo', { app, modulos: meta.modulos || [] }]);
  return {
    ...config,
    name: meta.nome,
    slug: `nothing-${app}`,
    version: pj.version,
    scheme: `nothing${app}`,
    // iOS: identificador próprio por app (igual ao pacote Android) e número de compilação pela versão (docs/IPHONE.md).
    ios: {
      ...config.ios,
      bundleIdentifier: meta.ios || meta.android,
      buildNumber: String(codeOf(pj.version)),
    },
    android: {
      ...config.android,
      package: meta.android,
      versionCode: codeOf(pj.version),
      adaptiveIcon: has(`${first}.png`)
        ? { backgroundColor: '#111111', foregroundImage: `./assets/module-icons/${first}.png`, ...(has(`${first}-mono.png`) ? { monochromeImage: `./assets/module-icons/${first}-mono.png` } : {}) }
        : config.android?.adaptiveIcon,
    },
    plugins,
    extra: { ...(config.extra || {}), nothingApp: app, nothingModules: meta.modulos || [] },
  };
}
module.exports.codeOf = codeOf;
