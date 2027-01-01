/**
 * Apps NOTHING autónomas publicadas nos lançamentos do GitHub do projecto, lidas pela NOTHING Store e pelas
 * Definições de cada app autónoma. Cada app tem lançamentos próprios,
 * com a etiqueta <app>-v<versão> (por exemplo notas-v1.2.0) e o ficheiro nothing-<app>.apk.
 * Cada ficheiro só é oferecido com um SHA-256 confirmado: o resumo que o GitHub publica (digest) ou, quando falta,
 * a linha do ficheiro SHA256SUMS que a compilação junta a cada lançamento. Sem nenhum dos dois, a versão não aparece.
 * Dono e nome do repositório: packages/core/repos.ts. Funções puras; a rede está em releasesRede.ts.
 */
import { appAsset, isProjectDownload, releasesApi, SUMS_ASSET } from '@nothing/core/repos';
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

/** Primeira página dos lançamentos (100 por página). Para ler todos, releasesRede.ts segue as páginas. */
export const RELEASES_URL = releasesApi(1);
export const PAGE_SIZE = 100;
/** Limite de páginas lidas (2000 lançamentos), para um erro do servidor nunca prender a Store. */
export const MAX_PAGES = 20;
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
    const asset = (r.assets ?? []).find((a: any) => a?.name === appAsset(app));
    const sha = digestOf(asset);
    const url = String(asset?.browser_download_url ?? '');
    if (!asset || !sha || !isProjectDownload(url)) continue;
    const rel: NothingRelease = {
      app, version, code: codeOf(version), pkg: `com.osam.nothing.${app}`, url, sha256: sha,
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

// ------------------------------------------------------------------ resumos SHA-256

/** Resumo SHA-256 que o GitHub publica com cada ficheiro do lançamento (sha256:...), se existir. */
export function digestOf(asset: { digest?: unknown } | null | undefined): string | null {
  const d = typeof asset?.digest === 'string' ? asset.digest.toLowerCase() : '';
  const m = d.match(/^sha256:([0-9a-f]{64})$/);
  return m ? m[1] : null;
}

/** Lê um SHA256SUMS (formato do sha256sum: "<64 hex>  <nome>" ou "<64 hex> *<nome>"). Linhas estranhas são ignoradas. */
export function parseSums(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = /^([0-9a-fA-F]{64}) [ *]([^\s/\\]+)$/.exec(line.trim());
    if (m) out[m[2]] = m[1].toLowerCase();
  }
  return out;
}

/** Ficheiro SHA256SUMS de um lançamento, se foi publicado numa origem do projecto. */
export function sumsAssetOf(release: any): { url: string } | null {
  const a = (release?.assets ?? []).find((x: any) => x?.name === SUMS_ASSET);
  const url = String(a?.browser_download_url ?? '');
  return a && isProjectDownload(url) ? { url } : null;
}

/**
 * SHA-256 confirmado de um ficheiro: o digest do GitHub; se faltar, o SHA256SUMS do mesmo lançamento; se os dois
 * existirem e forem diferentes, nenhum (o ficheiro não é oferecido). null quando não há como confirmar.
 */
export function verifiedSha(asset: { name?: unknown; digest?: unknown } | null | undefined, sums: Record<string, string> | null): string | null {
  const d = digestOf(asset);
  const s = sums && typeof asset?.name === 'string' ? sums[asset.name] ?? null : null;
  if (d && s && d !== s) return null;
  return d ?? s;
}

/** Junta o digest aos ficheiros que o GitHub não resumiu, a partir dos SHA256SUMS já lidos (por URL). Não altera o original. */
export function withSums(releases: any[], sumsByUrl: Record<string, Record<string, string>>): any[] {
  return (Array.isArray(releases) ? releases : []).map((r) => {
    const s = sumsAssetOf(r);
    const sums = s ? sumsByUrl[s.url] : undefined;
    if (!sums) return r;
    return {
      ...r,
      assets: (r.assets ?? []).map((a: any) => {
        if (!a || digestOf(a)) return a;
        const sha = verifiedSha(a, sums);
        return sha ? { ...a, digest: `sha256:${sha}` } : a;
      }),
    };
  });
}

/** Lançamentos de apps cujo ficheiro não tem digest e cujo lançamento tem SHA256SUMS: os únicos que vale a pena ler. */
export function sumsToFetch(releases: any[]): string[] {
  const urls = new Set<string>();
  for (const r of Array.isArray(releases) ? releases : []) {
    const m = String(r?.tag_name ?? '').match(TAG);
    const s = sumsAssetOf(r);
    if (!s) continue;
    const name = m ? appAsset(m[1]) : null;
    const asset = (r.assets ?? []).find((a: any) => a?.name === name || a?.name === 'nothing.apk');
    if (asset && !digestOf(asset)) urls.add(s.url);
  }
  return [...urls];
}

/** Há mais uma página de lançamentos para ler? */
export const hasNextPage = (page: unknown[], n: number) => Array.isArray(page) && page.length >= PAGE_SIZE && n < MAX_PAGES;
