// Torna o NOTHING um ecrã inicial: o Android passa a mostrá-lo na escolha do
// ecrã inicial (Definições, Apps, Apps predefinidas, Ecrã inicial).
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

module.exports = function withLauncher(config) {
  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    const filters = activity['intent-filter'] ?? [];
    const isHome = (f) => (f.category ?? []).some((c) => c.$['android:name'] === 'android.intent.category.HOME');
    if (!filters.some(isHome)) {
      filters.push({
        action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
        category: [
          { $: { 'android:name': 'android.intent.category.HOME' } },
          { $: { 'android:name': 'android.intent.category.DEFAULT' } },
        ],
      });
    }
    activity['intent-filter'] = filters;
    // Um ecrã inicial abre sempre a mesma instância e não guarda estado ao ser reiniciado.
    activity.$['android:launchMode'] = 'singleTask';
    activity.$['android:stateNotNeeded'] = 'true';
    activity.$['android:resizeableActivity'] = 'true';
    return cfg;
  });
};
