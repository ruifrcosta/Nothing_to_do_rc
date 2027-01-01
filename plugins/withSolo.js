// App NOTHING autónoma (NOTHING_APP=<nome>): o módulo nativo traz componentes e permissões do launcher (widgets,
// mosaicos das Definições rápidas, teclado, acessibilidade, fundo animado, Health Connect, calendário, Bluetooth...).
// O Gradle junta o manifesto do módulo ao da app, por isso o que a app não usa é retirado do manifesto final com
// entradas tools:node="remove" no manifesto da app. O que cada app mantém vem dos seus módulos
// (apps/<nome>/package.json, nothing.modulos) pelo mapa de plugins/permissoes.js.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest } = require('expo/config-plugins');
const { planoDaApp } = require('./permissoes');

// Componentes que só o launcher tem, em qualquer app autónoma.
const LAUNCHER_ONLY = [
  ['receiver', 'ClockWidget'], ['receiver', 'WeekWidget'], ['receiver', 'BatteryWidget'], ['receiver', 'PlayerWidget'],
  ['receiver', 'SearchWidget'], ['receiver', 'UpdateReceiver'], ['receiver', 'StoreReceiver'],
  ['service', 'FdaieTile'], ['service', 'VoiceTile'], ['service', 'MusicTile'], ['activity', 'AssistActivity'],
  ['service', 'PontoWallpaper'], ['service', 'MediaListener'], ['service', 'PontoAccessibility'], ['service', 'KeyboardService'],
  // Centro próprio do NOTHING: só o launcher.
  ['service', 'centro.CentroService'],
  // Fundo animado do FDAIE (reage ao toque): só o launcher.
  ['service', 'fundoanimado.FundoAnimadoService'],
];

/** Módulos de apps/<app>/package.json; [] se a app não existir. */
function modulosDe(app) {
  if (!app) return [];
  try {
    const pj = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', app, 'package.json'), 'utf8'));
    return (pj.nothing && pj.nothing.modulos) || [];
  } catch {
    return [];
  }
}

/**
 * Aplica o plano ao manifesto da app. Opções:
 *   modulos     módulos da app (por omissão, os de apps/<app>/package.json);
 *   app         nome da app (para ler os módulos);
 *   usesHealth  junta o grupo saude_connect (compatibilidade);
 *   adBlock     true junta o grupo adblock, false retira-o mesmo que um módulo o peça.
 */
function soloManifest(manifest, opts = {}) {
  const { usesHealth = false, adBlock, app: soloApp = null } = opts;
  const modulos = opts.modulos || modulosDe(soloApp);
  const extra = [...(usesHealth ? ['saude_connect'] : []), ...(adBlock ? ['adblock'] : [])];
  const plano = planoDaApp(modulos, extra, adBlock === false ? ['adblock'] : []);
  manifest.manifest.$['xmlns:tools'] = manifest.manifest.$['xmlns:tools'] || 'http://schemas.android.com/tools';
  const application = manifest.manifest.application[0];
  for (const [tag, cls] of [...LAUNCHER_ONLY, ...plano.componentes]) {
    const name = `expo.modules.ponto.${cls}`;
    application[tag] = (application[tag] || []).filter((e) => e.$['android:name'] !== name);
    application[tag].push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  }
  const drop = new Set(plano.retirar);
  const dropped = (n) => drop.has(n) || plano.prefixosRetirar.some((p) => n.startsWith(p));
  const perms = manifest.manifest['uses-permission'] || [];
  const kept = perms.filter((p) => !dropped(p.$['android:name']));
  for (const name of plano.retirar) kept.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  manifest.manifest['uses-permission'] = kept;
  // Sem HOME: a app autónoma nunca se oferece como ecrã inicial.
  for (const act of application.activity || []) {
    for (const f of act['intent-filter'] || []) {
      f.category = (f.category || []).filter((c) => !['android.intent.category.HOME', 'android.intent.category.DEFAULT'].includes(c.$['android:name']) || !(f.category || []).some((x) => x.$['android:name'] === 'android.intent.category.HOME'));
    }
  }
  return manifest;
}

module.exports = function withSolo(config, props = {}) {
  return withAndroidManifest(config, (c) => {
    c.modResults = soloManifest(c.modResults, { ...props, app: props.app || process.env.NOTHING_APP || null });
    return c;
  });
};
module.exports.soloManifest = soloManifest;
module.exports.LAUNCHER_ONLY = LAUNCHER_ONLY;
