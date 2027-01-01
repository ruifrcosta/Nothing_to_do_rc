/*
 * Onde o FDAIE publica as versões (GitHub Releases): o único sítio com o dono e o nome do repositório.
 *
 * RELEASE_SOURCES é uma lista. O primeiro é onde se publica agora; os seguintes são origens que as cópias instaladas
 * continuam a aceitar. Para mudar o repositório (por exemplo para uma organização FDAIE no GitHub):
 *   1. publicar primeiro uma versão que junta a origem nova a esta lista (e a Updater.kt e Store.kt, que têm a
 *      mesma lista e são confirmados pelo teste __tests__/actualizacoes.test.ts);
 *   2. só depois mover o repositório. O GitHub redirecciona os endereços antigos e as cópias que já conhecem a
 *      origem nova continuam a aceitar o que vem de lá.
 * Nunca juntar aqui uma conta ou organização que ainda não é do projecto.
 *
 * Função pura, sem rede: os pedidos estão em packages/services/net/releases.ts e launcher/system.ts.
 */

export type RepoSource = { owner: string; repo: string };

export const RELEASE_SOURCES: readonly RepoSource[] = [{ owner: 'ruifrcosta', repo: 'Nothing_to_do_rc' }];

/** Onde se publica agora. */
export const PRIMARY_SOURCE: RepoSource = RELEASE_SOURCES[0];

/** Ficheiros publicados em cada versão. */
export const LAUNCHER_ASSET = 'nothing.apk';
export const appAsset = (app: string) => `nothing-${app}.apk`;
/** Resumos SHA-256 de todos os ficheiros da versão, no formato do sha256sum, publicados pela compilação. */
export const SUMS_ASSET = 'SHA256SUMS';

export const slugOf = (s: RepoSource = PRIMARY_SOURCE) => `${s.owner}/${s.repo}`;
export const repoUrl = (s: RepoSource = PRIMARY_SOURCE) => `https://github.com/${slugOf(s)}`;
export const releasesPage = (s: RepoSource = PRIMARY_SOURCE) => `${repoUrl(s)}/releases`;
export const releasesApi = (page = 1, s: RepoSource = PRIMARY_SOURCE) => `https://api.github.com/repos/${slugOf(s)}/releases?per_page=100&page=${page}`;
export const latestReleaseApi = (s: RepoSource = PRIMARY_SOURCE) => `https://api.github.com/repos/${slugOf(s)}/releases/latest`;

/** Prefixos de descarga aceites (https://github.com/<dono>/<repo>/releases/download/), um por origem. */
export const downloadPrefixes = (sources: readonly RepoSource[] = RELEASE_SOURCES) => sources.map((s) => `${repoUrl(s)}/releases/download/`);

/** O endereço é uma descarga de uma das origens do projecto? */
export function isProjectDownload(url: string, sources: readonly RepoSource[] = RELEASE_SOURCES): boolean {
  const u = String(url ?? '');
  return downloadPrefixes(sources).some((p) => u.startsWith(p) && !u.slice(p.length).includes('..'));
}
