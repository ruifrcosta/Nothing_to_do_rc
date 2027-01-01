/*
 * Integridade dos modelos descarregados do Hugging Face (auditoria M4). O ficheiro GGUF é lido por código nativo
 * (llama.cpp), por isso só fica no telefone se o SHA-256 bater certo:
 *   1. o catálogo (modelos-resumos.json, gerado por scripts/modelos-resumos.mjs) fixa a revisão (commit) e o
 *      SHA-256 de cada ficheiro;
 *   2. sem entrada no catálogo, a app pede ao Hugging Face a revisão actual de main e o SHA-256 LFS do ficheiro
 *      nessa revisão, e descarrega dessa revisão exacta (um main que mude a meio não troca o ficheiro);
 *   3. com as duas fontes, têm de ser iguais;
 *   4. depois da descarga, o módulo nativo calcula o SHA-256 (fileSha256) e compara. Diferente: o ficheiro é apagado.
 * Sem SHA-256 confirmado, nada é descarregado.
 */
import resumos from './modelos-resumos.json';
import { Ponto } from '@nothing/native';

export type Esperado = { revision: string; sha256: string; size: number };
export type Catalogo = Record<string, Partial<Esperado>>;

export const CATALOGO: Catalogo = (resumos as { ficheiros?: Catalogo }).ficheiros ?? {};
export const chaveDe = (repo: string, file: string) => `${repo}/${file}`;

const HEX64 = /^[0-9a-f]{64}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/');

export const hfRevisionApi = (repo: string) => `https://huggingface.co/api/models/${enc(repo)}/revision/main`;
export const hfTreeApi = (repo: string, rev: string) => `https://huggingface.co/api/models/${enc(repo)}/tree/${rev}`;
export const hfResolve = (repo: string, rev: string, file: string) => `https://huggingface.co/${enc(repo)}/resolve/${rev}/${enc(file)}`;

/** Entrada do catálogo válida (revisão de 40 hex e SHA-256 de 64 hex), ou null. */
export function fixado(cat: Catalogo, repo: string, file: string): Esperado | null {
  const e = cat[chaveDe(repo, file)];
  const sha = String(e?.sha256 ?? '').toLowerCase();
  const rev = String(e?.revision ?? '').toLowerCase();
  return HEX64.test(sha) && COMMIT.test(rev) ? { sha256: sha, revision: rev, size: Number(e?.size) || 0 } : null;
}

/** SHA-256 LFS e tamanho de um ficheiro na resposta da árvore do Hugging Face. */
export function lfsDe(tree: unknown, file: string): { sha256: string; size: number } | null {
  const item = (Array.isArray(tree) ? tree : []).find((x: any) => x?.type === 'file' && x?.path === file) as any;
  const oid = String(item?.lfs?.oid ?? '').toLowerCase();
  return HEX64.test(oid) ? { sha256: oid, size: Number(item?.lfs?.size ?? item?.size) || 0 } : null;
}

export type Plano = { ok: true; url: string; sha256: string; size: number; revision: string } | { ok: false; motivo: string };

/** Junta o catálogo e o Hugging Face. Função pura. */
export function planoDescarga(repo: string, file: string, cat: Catalogo, hf: { revision: string | null; lfs: { sha256: string; size: number } | null } | null): Plano {
  const fix = fixado(cat, repo, file);
  if (fix) {
    if (hf?.lfs && hf.revision === fix.revision && hf.lfs.sha256 !== fix.sha256) return { ok: false, motivo: 'o Hugging Face e o catálogo discordam do ficheiro' };
    return { ok: true, url: hfResolve(repo, fix.revision, file), sha256: fix.sha256, size: fix.size, revision: fix.revision };
  }
  const rev = String(hf?.revision ?? '').toLowerCase();
  if (!hf?.lfs || !COMMIT.test(rev)) return { ok: false, motivo: 'não foi possível confirmar o SHA-256 do ficheiro no Hugging Face' };
  return { ok: true, url: hfResolve(repo, rev, file), sha256: hf.lfs.sha256, size: hf.lfs.size, revision: rev };
}

type GetJson = (url: string) => Promise<any>;

/** Prepara a descarga: do catálogo, ou da revisão e árvore actuais do Hugging Face. */
export async function prepararDescarga(repo: string, file: string, get: GetJson, cat: Catalogo = CATALOGO): Promise<Plano> {
  if (fixado(cat, repo, file)) return planoDescarga(repo, file, cat, null);
  try {
    const rev = String((await get(hfRevisionApi(repo)))?.sha ?? '');
    if (!COMMIT.test(rev)) return planoDescarga(repo, file, cat, null);
    const tree = await get(hfTreeApi(repo, rev));
    return planoDescarga(repo, file, cat, { revision: rev, lfs: lfsDe(tree, file) });
  } catch {
    return planoDescarga(repo, file, cat, null);
  }
}

/** O ficheiro no telefone tem este SHA-256? Sem o módulo nativo, não se confirma (false). */
export async function confirmarFicheiro(path: string, sha256: string, calc: ((p: string) => Promise<string | null>) | null = Ponto?.fileSha256 ? (p) => Ponto!.fileSha256!(p) : null): Promise<boolean> {
  if (!calc || !HEX64.test(sha256)) return false;
  try { return (await calc(path))?.toLowerCase() === sha256; } catch { return false; }
}
