// Torna o NOTHING um ecrã inicial: o Android passa a mostrá-lo na escolha do
// ecrã inicial (Definições, Apps, Apps predefinidas, Ecrã inicial).
const { withAndroidManifest, withAndroidStyles, AndroidConfig } = require('expo/config-plugins');

// Como os launchers do Android: a janela mostra o fundo do sistema por trás da interface,
// para o ecrã inicial poder usar a imagem de fundo escolhida pela pessoa.
function withWallpaperWindow(config) {
  return withAndroidStyles(config, (cfg) => {
    const styles = cfg.modResults.resources.style ?? [];
    const app = styles.find((st) => st.$.name === 'AppTheme');
    if (app) {
      app.item = (app.item ?? []).filter((i) => !['android:windowShowWallpaper', 'android:windowBackground'].includes(i.$.name));
      app.item.push({ $: { name: 'android:windowShowWallpaper' }, _: 'true' });
      app.item.push({ $: { name: 'android:windowBackground' }, _: '@android:color/transparent' });
    }
    return cfg;
  });
}

module.exports = function withLauncher(config) {
  config = withWallpaperWindow(config);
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
    // Como o Launcher3: o ecrã inicial aparece enquanto a app anterior ainda fecha, sem esperar.
    activity.$['android:resumeWhilePausing'] = 'true';
    // Evita que a actividade seja recriada (e o JavaScript recarregado) quando muda o idioma, a escala
    // de texto, a densidade ou a navegação, o que no Huawei tornava o regresso ao início muito lento.
    const extra = ['keyboard', 'keyboardHidden', 'orientation', 'screenSize', 'screenLayout', 'smallestScreenSize', 'uiMode',
      'navigation', 'density', 'fontScale', 'locale', 'layoutDirection', 'mcc', 'mnc'];
    const cur = (activity.$['android:configChanges'] ?? '').split('|').filter(Boolean);
    activity.$['android:configChanges'] = Array.from(new Set([...cur, ...extra])).join('|');
    return cfg;
  });
};
