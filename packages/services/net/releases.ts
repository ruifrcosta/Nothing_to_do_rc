/**
 * Apps NOTHING autónomas publicadas nos lançamentos do GitHub do projecto, lidas pela NOTHING Store e pelas
 * Definições de cada app autónoma. Cada app tem lançamentos próprios,
 * com a etiqueta <app>-v<versão> (por exemplo notas-v1.2.0) e o ficheiro nothing-<app>.apk. O GitHub publica o
 * SHA-256 de cada ficheiro, que a Store confirma antes de entregar o APK ao Android.
 */
export type NothingRelease = {
  app: string;
  name: string;
  version: string;
  code: number;
  pkg: string;
  url: string;
  sha256: string;
  size: number;
  notes: string;
  publishedAt: string;
};

export const RELEASES_URL = 'https://api.github.com/repos/ruifrcosta/Nothing_to_do_rc/releases?per_page=100';
const TAG = /^([a-z]{2,20})-v(\d+)\.(\d+)\.(\d+)$/;

/** versionCode a partir da versão (igual a app.config.js): 1.2.3 dá 1002003. */
export const codeOf = (v: string) => {
  const [a, b, c] = v.split('.').map((n) => parseInt(n, 10) || 0);
  return a * 1000000 + b * 1000 + c;
};

/** Último lançamento estável de cada app NOTHING (ignora rascunhos, pré-lançamentos e ficheiros sem resumo). */
export function latestNothingApps(releases: any[]): NothingRelease[] {
  const best = new Map<string, NothingRelease>();
  for (const r of Array.isArray(releases) ? releases : []) {
    if (!r || r.draft || r.prerelease) continue;
    const m = String(r.tag_name ?? '').match(TAG);
    if (!m) continue;
    const app = m[1];
    const version = `${+m[2]}.${+m[3]}.${+m[4]}`;
    const asset = (r.assets ?? []).find((a: any) => a?.name === `nothing-${app}.apk`);
    const digest = String(asset?.digest ?? '').toLowerCase().match(/^sha256:([0-9a-f]{64})$/);
    const url = String(asset?.browser_download_url ?? '');
    if (!asset || !digest || !url.startsWith('https://github.com/ruifrcosta/Nothing_to_do_rc/releases/download/')) continue;
    const rel: NothingRelease = {
      app, version, code: codeOf(version), pkg: `com.osam.nothing.${app}`, url, sha256: digest[1],
      name: String(r.name ?? '').replace(/\s+\d+\.\d+\.\d+$/, '').trim() || app,
      size: Number(asset.size) || 0,
      notes: String(r.body ?? '').split('\n').map((l) => l.trim()).filter(Boolean)[0] ?? '',
      publishedAt: String(r.published_at ?? ''),
    };
    const cur = best.get(app);
    if (!cur || rel.code > cur.code) best.set(app, rel);
  }
  return [...best.values()].sort((x, y) => x.name.localeCompare(y.name, 'pt'));
}

export type NothingStatus = { kind: 'not-installed' } | { kind: 'update'; from: string } | { kind: 'installed' };
export function nothingStatus(rel: NothingRelease, installed: { vc: number; v: string } | undefined | null): NothingStatus {
  if (!installed) return { kind: 'not-installed' };
  return installed.vc < rel.code ? { kind: 'update', from: installed.v } : { kind: 'installed' };
}
