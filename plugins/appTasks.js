// Apps do NOTHING como apps verdadeiras do Android (docs/APPS-REAIS.md): lógica pura usada por
// plugins/withAppTasks.js, plugins/withModuleIcons.js e app.config.js. Testada em __tests__/apps-reais.test.ts.
//
// Cada app de apps/<nome> com "autonoma": true (e sem "tarefa": false) ganha, no launcher, uma actividade própria
// (com.osam.nothingapp.apps.App<Nome>) com taskAffinity própria e launchMode singleTask: entrada própria nos Recentes,
// nome, ícone e cor da app, e o voltar sai da app. A tabela sai dos package.json; nada é escrito à mão.
const fs = require('fs');
const path = require('path');

const APPS_DIR = path.join(__dirname, '..', 'apps');
const APP_ID = /^[a-z]{2,20}$/;
const MODULE_ID = /^[a-z][a-z0-9-]{0,31}$/;
const PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

/** Tabela das apps com tarefa própria: [{ app, nome, modules, android }], por ordem do nome da pasta. */
function readTaskTable(dir = APPS_DIR) {
  let names = [];
  try { names = fs.readdirSync(dir).sort(); } catch { return []; }
  const out = [];
  const seenModules = new Set();
  for (const app of names) {
    if (!APP_ID.test(app)) continue;
    let pj;
    try { pj = JSON.parse(fs.readFileSync(path.join(dir, app, 'package.json'), 'utf8')); } catch { continue; }
    const meta = (pj && pj.nothing) || {};
    if (meta.autonoma !== true || meta.tarefa === false) continue;
    if (typeof meta.nome !== 'string' || !meta.nome.trim() || typeof meta.android !== 'string' || !PACKAGE.test(meta.android)) continue;
    const modules = (Array.isArray(meta.modulos) ? meta.modulos : []).filter((m) => typeof m === 'string' && MODULE_ID.test(m) && !seenModules.has(m));
    if (!modules.length) continue;
    modules.forEach((m) => seenModules.add(m));
    out.push({ app, nome: meta.nome.trim(), modules, android: meta.android });
  }
  return out;
}

/**
 * Mudanças que a actividade trata sem ser recriada (a superfície React e o estado da app ficam), as mesmas do
 * launcher (plugins/withLauncher.js): idioma, escala de texto, densidade, modo escuro, rotação, teclado.
 */
const CONFIG_CHANGES = ['keyboard', 'keyboardHidden', 'orientation', 'screenSize', 'screenLayout', 'smallestScreenSize', 'uiMode',
  'navigation', 'density', 'fontScale', 'locale', 'layoutDirection', 'mcc', 'mnc'];

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Nome da classe gerada para a app (relativo ao pacote Android): .apps.AppTreino. */
const activityName = (app) => `.apps.App${cap(app)}`;
/** Classe completa: com.osam.nothingapp.apps.AppTreino. */
const activityClass = (pkg, app) => `${pkg}${activityName(app)}`;
/** Afinidade própria: o Android junta numa tarefa só as actividades com a mesma afinidade. */
const taskAffinity = (pkg, app) => `${pkg}.app.${app}`;

/** Módulo da app cujo ícone representa a app (o primeiro com ícone gerado), ou null. */
function iconModule(t, iconIds) {
  return t.modules.find((m) => iconIds.has(m)) || null;
}

/** Dono de cada módulo (para os alias .m.<módulo> apontarem para a tarefa da app). */
function ownersOf(table) {
  const out = {};
  for (const t of table) for (const m of t.modules) out[m] = t.app;
  return out;
}

/**
 * Entrada <activity> (formato xml2js do Expo). Copia da MainActivity o que evita recriar a superfície React
 * (configChanges) e o modo do teclado.
 */
function activityEntry(t, { pkg, iconIds = new Set(), main = null }) {
  const im = iconModule(t, iconIds);
  const icon = im ? `@mipmap/ic_m_${im}` : '@mipmap/ic_launcher';
  const m = (main && main.$) || {};
  const $ = {
    'android:name': activityName(t.app),
    'android:label': t.nome.slice(0, 40),
    'android:icon': icon,
    'android:roundIcon': icon,
    'android:taskAffinity': taskAffinity(pkg, t.app),
    'android:launchMode': 'singleTask',
    'android:exported': 'false',
    'android:theme': '@style/AppTaskTheme',
    'android:resizeableActivity': 'true',
    // Fechada a actividade (AppTasks.MAX_LIVE), a app continua nos Recentes e reabre onde estava.
    'android:autoRemoveFromRecents': 'false',
    'android:windowSoftInputMode': m['android:windowSoftInputMode'] || 'adjustResize',
  };
  const cur = String(m['android:configChanges'] || '').split('|').filter(Boolean);
  $['android:configChanges'] = Array.from(new Set([...cur, ...CONFIG_CHANGES])).join('|');
  if (m['android:screenOrientation']) $['android:screenOrientation'] = m['android:screenOrientation'];
  return {
    $,
    'meta-data': [
      { $: { 'android:name': 'nothing.app', 'android:value': t.app } },
      { $: { 'android:name': 'nothing.modules', 'android:value': t.modules.join(',') } },
      { $: { 'android:name': 'nothing.standalone', 'android:value': t.android } },
    ],
  };
}

/** Junta (ou substitui) as actividades das apps, sem mexer nas outras actividades. */
function applyActivities(app, table, opts) {
  const names = new Set(table.map((t) => activityName(t.app)));
  const others = (app.activity || []).filter((a) => {
    const n = String((a && a.$ && a.$['android:name']) || '');
    return !names.has(n) && !n.startsWith('.apps.App');
  });
  app.activity = [...others, ...table.map((t) => activityEntry(t, opts))];
  return app;
}

/** Tema das tarefas: opaco (o do launcher mostra a imagem de fundo do Android por trás). */
function applyTaskStyle(resources, background = '@color/app_task_background') {
  const styles = (resources.style || []).filter((s) => s.$.name !== 'AppTaskTheme');
  styles.push({
    $: { name: 'AppTaskTheme', parent: 'AppTheme' },
    item: [
      { $: { name: 'android:windowShowWallpaper' }, _: 'false' },
      { $: { name: 'android:windowBackground' }, _: background },
    ],
  });
  resources.style = styles;
  return resources;
}

/** Classe base gerada no módulo da app (precisa do ReactActivityDelegateWrapper do pacote expo). */
function kotlinBase(pkg) {
  return `package ${pkg}.apps

// Gerado por plugins/withAppTasks.js (docs/APPS-REAIS.md). Não editar: é refeito em cada prebuild.

import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import expo.modules.ReactActivityDelegateWrapper
import expo.modules.ponto.AppTasks
import ${pkg}.BuildConfig

/**
 * Uma app do NOTHING na sua tarefa própria do Android: entrada própria nos Recentes, voltar na raiz manda a tarefa
 * para trás, fechar nos Recentes não fecha o launcher. Mostra a superfície React NothingApp do mesmo ReactHost do
 * launcher (mesmo JavaScript, mesma memória), com o nome da app e a ligação com que foi aberta.
 */
abstract class AppTaskActivity : ReactActivity() {
  private var firstLink: String? = null
  private val app: String by lazy { AppTasks.appOf(this) ?: "" }

  override fun onCreate(savedInstanceState: Bundle?) {
    // A ligação lê-se e limpa-se antes de o React a ver: nenhuma outra superfície a abre outra vez.
    firstLink = AppTasks.takeLink(this, intent)
    // Como a MainActivity: o estado da interface vive no JavaScript, não em fragmentos guardados.
    super.onCreate(null)
    AppTasks.created(this, app)
  }

  override fun onNewIntent(intent: Intent) {
    val link = AppTasks.takeLink(this, intent)
    setIntent(intent)
    super.onNewIntent(intent)
    AppTasks.deliver(app, link)
  }

  override fun onResume() {
    AppTasks.resumed(app)
    super.onResume()
  }

  override fun onPause() {
    AppTasks.paused(app)
    super.onPause()
  }

  override fun onDestroy() {
    AppTasks.destroyed(this, app)
    super.onDestroy()
  }

  override fun getMainComponentName(): String = "NothingApp"

  override fun createReactActivityDelegate(): ReactActivityDelegate {
    return ReactActivityDelegateWrapper(
      this,
      BuildConfig.IS_NEW_ARCHITECTURE_ENABLED,
      object : DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled) {
        override fun getLaunchOptions(): Bundle = Bundle().apply {
          putString("app", app)
          firstLink?.let { putString("link", it) }
        }
      })
  }

  /** Voltar na raiz: a tarefa vai para trás e fica nos Recentes, como uma app normal no Android 12 ou superior. */
  override fun invokeDefaultOnBackPressed() {
    if (!moveTaskToBack(true)) super.invokeDefaultOnBackPressed()
  }
}
`;
}

/** Subclasse de uma app: só existe para cada app ter o seu próprio componente (e a sua tarefa). */
function kotlinApp(pkg, t) {
  return `package ${pkg}.apps

// Gerado por plugins/withAppTasks.js a partir de apps/${t.app}/package.json. Não editar.

/** ${t.nome.replace(/\*\//g, '')} na sua tarefa própria. */
class App${cap(t.app)} : AppTaskActivity()
`;
}

module.exports = {
  CONFIG_CHANGES, readTaskTable, activityName, activityClass, taskAffinity, iconModule, ownersOf, activityEntry, applyActivities,
  applyTaskStyle, kotlinBase, kotlinApp,
};
