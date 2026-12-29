// Apps do NOTHING como apps do telefone: uma <activity-alias> por app do NOTHING, com nome e ícone próprios.
// Os módulos das apps com tarefa própria (plugins/appTasks.js, docs/APPS-REAIS.md) apontam para a actividade da
// app e vêm ligados: a app aparece na gaveta do telefone e abre na sua tarefa. Os outros (FDAIE, Ponto) apontam
// para a MainActivity e vêm desligados. A pessoa liga ou desliga cada um na NOTHING Store ou em Definições,
// Ecrã inicial (ModuleIcons.kt usa o PackageManager), em qualquer ecrã inicial, incluindo o da Huawei.
//
// Lista e ícones: assets/module-icons (gerados por scripts/icones-modulos.py).
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');
const { readTaskTable, ownersOf, activityName } = require('./appTasks');

const ICONS = path.join(__dirname, '..', 'assets', 'module-icons');
const BG_COLOR = '#111111';

/** Lista de apps do NOTHING (id e nome). Ids só com letras minúsculas e algarismos. */
function readModules(dir = ICONS) {
  let list = [];
  try { list = JSON.parse(fs.readFileSync(path.join(dir, 'modules.json'), 'utf8')); } catch { return []; }
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter((m) => {
    if (!m || typeof m.id !== 'string' || !/^[a-z0-9]{1,32}$/.test(m.id) || typeof m.label !== 'string' || !m.label.trim()) return false;
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
}

const resName = (id) => `ic_m_${id}`;
const hasIcons = (dir = ICONS, id) => ['', '-mono', '-legacy'].every((s) => fs.existsSync(path.join(dir, `${id}${s}.png`)));

/**
 * Entrada <activity-alias> para o manifesto (formato xml2js do Expo). owner: app com tarefa própria dona do módulo
 * (o alias abre a tarefa dela e vem ligado), ou nada (abre a MainActivity e vem desligado).
 */
function aliasEntry(m, withIcon, owner = null) {
  const icon = withIcon ? `@mipmap/${resName(m.id)}` : '@mipmap/ic_launcher';
  return {
    $: {
      'android:name': `.m.${m.id}`,
      'android:targetActivity': owner ? activityName(owner) : '.MainActivity',
      'android:label': m.label.trim().slice(0, 40),
      'android:icon': icon,
      'android:roundIcon': icon,
      'android:enabled': owner ? 'true' : 'false',
      'android:exported': 'true',
    },
    'intent-filter': [{
      action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
      category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
    }],
  };
}

/** Junta (ou substitui) os alias das apps do NOTHING, sem mexer noutros alias que existam. */
function applyAliases(manifest, modules, iconIds, owners = {}) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  const others = (app['activity-alias'] ?? []).filter((a) => !String(a?.$?.['android:name'] ?? '').startsWith('.m.'));
  app['activity-alias'] = [...others, ...modules.map((m) => aliasEntry(m, iconIds.has(m.id), owners[m.id] || null))];
  return manifest;
}

function adaptiveXml(id) {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
    '    <background android:drawable="@color/ic_m_background" />',
    `    <foreground android:drawable="@drawable/${resName(id)}_fg" />`,
    `    <monochrome android:drawable="@drawable/${resName(id)}_mono" />`,
    '</adaptive-icon>',
    '',
  ].join('\n');
}

/** Copia os PNG para res e escreve os ícones adaptativos. Devolve os ids com ícone. */
function writeResources(resDir, modules, dir = ICONS) {
  const done = new Set();
  const nodpi = path.join(resDir, 'drawable-nodpi');
  const mipmapNodpi = path.join(resDir, 'mipmap-nodpi');
  const anydpi = path.join(resDir, 'mipmap-anydpi-v26');
  const values = path.join(resDir, 'values');
  for (const d of [nodpi, mipmapNodpi, anydpi, values]) fs.mkdirSync(d, { recursive: true });
  for (const m of modules) {
    if (!hasIcons(dir, m.id)) continue;
    fs.copyFileSync(path.join(dir, `${m.id}.png`), path.join(nodpi, `${resName(m.id)}_fg.png`));
    fs.copyFileSync(path.join(dir, `${m.id}-mono.png`), path.join(nodpi, `${resName(m.id)}_mono.png`));
    fs.copyFileSync(path.join(dir, `${m.id}-legacy.png`), path.join(mipmapNodpi, `${resName(m.id)}.png`));
    fs.writeFileSync(path.join(anydpi, `${resName(m.id)}.xml`), adaptiveXml(m.id));
    done.add(m.id);
  }
  fs.writeFileSync(path.join(values, 'ic_m_colors.xml'), [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    `    <color name="ic_m_background">${BG_COLOR}</color>`,
    '</resources>',
    '',
  ].join('\n'));
  return done;
}

function withModuleIcons(config, props = {}) {
  // Os alias das apps com tarefa própria apontam para as actividades geradas por withAppTasks: os dois vão juntos.
  // Com { tasks: false }, tudo abre na MainActivity, como antes.
  const tasks = props.tasks !== false;
  if (tasks) config = require('./withAppTasks')(config);
  const owners = tasks ? ownersOf(readTaskTable()) : {};
  const modules = readModules();
  if (!modules.length) return config;
  const iconIds = new Set(modules.filter((m) => hasIcons(ICONS, m.id)).map((m) => m.id));
  config = withDangerousMod(config, ['android', async (cfg) => {
    const res = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
    writeResources(res, modules.filter((m) => iconIds.has(m.id)));
    return cfg;
  }]);
  return withAndroidManifest(config, (cfg) => {
    applyAliases(cfg.modResults, modules, iconIds, owners);
    return cfg;
  });
}

module.exports = withModuleIcons;
module.exports.readModules = readModules;
module.exports.aliasEntry = aliasEntry;
module.exports.applyAliases = applyAliases;
module.exports.adaptiveXml = adaptiveXml;
module.exports.hasIcons = hasIcons;
