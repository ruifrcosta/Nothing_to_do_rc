// Lógica dos lançamentos das apps FDAIE: vive em @nothing/services/net/releases, para as Definições de cada app
// autónoma procurarem actualizações da mesma maneira que a Store.
export { RELEASES_URL, codeOf, latestNothingApps, nothingStatus, type NothingRelease, type NothingStatus } from '@nothing/services/net/releases';
export { loadNothingApps } from '@nothing/services/net/releasesRede';
