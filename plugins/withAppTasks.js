// Apps do NOTHING como apps verdadeiras do Android, só no launcher (docs/APPS-REAIS.md).
// Gera, a partir de apps/*/package.json (plugins/appTasks.js):
//   - uma actividade por app no manifesto (taskAffinity própria, singleTask, nome, ícone e metadados da app);
//   - a classe base AppTaskActivity e uma subclasse por app em Kotlin, no módulo da app;
//   - o tema opaco AppTaskTheme e a sua cor de fundo.
// Os ícones na gaveta do telefone (activity-alias .m.<módulo>) são do plugins/withModuleIcons.js, que os aponta
// para estas actividades. As apps autónomas (NOTHING_APP) não usam este plugin.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withAndroidStyles, withDangerousMod, AndroidConfig } = require('expo/config-plugins');
const { readTaskTable, applyActivities, applyTaskStyle, kotlinBase, kotlinApp } = require('./appTasks');
const { readModules, hasIcons } = require('./withModuleIcons');

const BACKGROUND = '#0A0A0A';

function iconIdsOf() {
  return new Set(readModules().filter((m) => hasIcons(undefined, m.id)).map((m) => m.id));
}

/** Escreve as classes Kotlin e apaga as de apps que já não existem. */
function writeKotlin(javaRoot, pkg, table) {
  const dir = path.join(javaRoot, ...pkg.split('.'), 'apps');
  fs.mkdirSync(dir, { recursive: true });
  const keep = new Set(['AppTaskActivity.kt', ...table.map((t) => `App${t.app.charAt(0).toUpperCase()}${t.app.slice(1)}.kt`)]);
  for (const f of fs.readdirSync(dir)) if (/^App[A-Z]\w*\.kt$/.test(f) && !keep.has(f)) fs.unlinkSync(path.join(dir, f));
  fs.writeFileSync(path.join(dir, 'AppTaskActivity.kt'), kotlinBase(pkg));
  for (const t of table) fs.writeFileSync(path.join(dir, `App${t.app.charAt(0).toUpperCase()}${t.app.slice(1)}.kt`), kotlinApp(pkg, t));
}

function writeColour(resDir) {
  const values = path.join(resDir, 'values');
  fs.mkdirSync(values, { recursive: true });
  fs.writeFileSync(path.join(values, 'app_task_colors.xml'), [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    `    <color name="app_task_background">${BACKGROUND}</color>`,
    '</resources>',
    '',
  ].join('\n'));
}

function withAppTasks(config, props = {}) {
  const table = props.table || readTaskTable();
  const pkg = config.android && config.android.package;
  if (!table.length || !pkg) return config;
  config = withDangerousMod(config, ['android', async (cfg) => {
    const main = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main');
    writeKotlin(path.join(main, 'java'), pkg, table);
    writeColour(path.join(main, 'res'));
    return cfg;
  }]);
  config = withAndroidStyles(config, (cfg) => {
    cfg.modResults.resources = applyTaskStyle(cfg.modResults.resources);
    return cfg;
  });
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    applyActivities(app, table, { pkg, iconIds: iconIdsOf(), main });
    return cfg;
  });
}

module.exports = withAppTasks;
