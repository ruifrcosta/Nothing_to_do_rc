// Android 11+ só deixa a app saber se outra app está instalada se o pacote
// estiver declarado em <queries>. Mantém esta lista alinhada com
// packages/core/externalApps.ts (campo androidPackage).
const { withAndroidManifest } = require('expo/config-plugins');

const PACKAGES = [
  'com.google.android.youtube',
  'com.google.android.apps.maps',
  'com.waze',
  'com.spotify.music',
  'org.videolan.vlc',
  'com.sirma.mobile.bible.android',
  'com.whatsapp',
];

module.exports = function withAndroidQueries(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const queries = manifest.queries?.[0] ?? {};
    const existing = new Set((queries.package ?? []).map((p) => p.$['android:name']));
    queries.package = [
      ...(queries.package ?? []),
      ...PACKAGES.filter((p) => !existing.has(p)).map((p) => ({ $: { 'android:name': p } })),
    ];
    queries.intent = [
      ...(queries.intent ?? []),
      ...['geo', 'google.navigation', 'vnd.youtube', 'waze', 'spotify', 'vlc', 'youversion', 'whatsapp'].map((scheme) => ({
        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
        data: [{ $: { 'android:scheme': scheme } }],
      })),
    ];
    manifest.queries = [queries];
    return cfg;
  });
};
