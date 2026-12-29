import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { getJson, getText } from '@nothing/core/http';
import { openInside } from '@nothing/core/openInside';
import { hasModule } from '@nothing/core/registry';
import {
  SOURCE_LABEL, addDaysIso, arxivUrl, europePmcUrl, mergePapers, openAlexUrl, parseArxiv, parseEuropePmc, parseOpenAlex,
  parseWikiSearch, parseWikiSummary, wikiSearchUrl, wikiSummaryUrl, type Paper, type SortMode, type SourceId, type WikiSummary,
} from './logic';

/*
 * Pedidos às fontes científicas abertas: OpenAlex, arXiv e Europe PMC, mais a Wikipédia em português
 * para definições rápidas. Sem chave, sem conta e sem dados da pessoa nos pedidos.
 * Uma fonte que falhe não impede as outras: a pesquisa mostra o que chegou e diz o que faltou.
 */

const ARXIV_TTL = 30 * 60_000;
const arxivMem = new Map<string, { at: number; xml: string }>();

async function arxiv(url: string | null): Promise<Paper[]> {
  if (!url) return [];
  const hit = arxivMem.get(url);
  if (hit && Date.now() - hit.at < ARXIV_TTL) return parseArxiv(hit.xml);
  const xml = await getText(url, 20000);
  arxivMem.set(url, { at: Date.now(), xml });
  if (arxivMem.size > 40) arxivMem.delete(arxivMem.keys().next().value as string);
  return parseArxiv(xml);
}

export type SearchOpts = { oa?: boolean; sort?: SortMode; sources?: SourceId[] };
export type SearchOutcome = { papers: Paper[]; failed: string[] };

/** Pesquisa nas três fontes ao mesmo tempo e junta os resultados sem duplicados. */
export async function searchPapers(q: string, o: SearchOpts = {}): Promise<SearchOutcome> {
  const want = o.sources?.length ? o.sources : (['openalex', 'arxiv', 'europepmc'] as SourceId[]);
  const jobs: { id: SourceId; run: () => Promise<Paper[]> }[] = [];
  if (want.includes('openalex')) jobs.push({ id: 'openalex', run: async () => parseOpenAlex(await getJson(openAlexUrl(q, { oa: o.oa, sort: o.sort, n: 25 }), { ttlMs: 60 * 60_000 })) });
  if (want.includes('arxiv')) jobs.push({ id: 'arxiv', run: () => arxiv(arxivUrl(q, { n: 15, recent: o.sort === 'recentes' })) });
  if (want.includes('europepmc')) jobs.push({ id: 'europepmc', run: async () => parseEuropePmc(await getJson(europePmcUrl(q, { oa: o.oa, sort: o.sort, n: 15 }), { ttlMs: 60 * 60_000 })) });
  const res = await Promise.allSettled(jobs.map((j) => j.run()));
  const lists: Paper[][] = [];
  const failed: string[] = [];
  let firstError: unknown = null;
  res.forEach((r, i) => {
    if (r.status === 'fulfilled') lists.push(r.value);
    else { failed.push(SOURCE_LABEL[jobs[i].id]); firstError ??= r.reason; }
  });
  if (!lists.length) throw firstError instanceof Error ? firstError : new Error('Nenhuma fonte respondeu. Verifique a internet.');
  const papers = mergePapers(lists);
  return { papers: o.oa ? papers.filter((p) => p.oa) : papers, failed };
}

/** Artigos recentes para os temas (OpenAlex dos últimos 4 meses e novidades do arXiv para o primeiro tema). */
export async function recentFor(topics: string[], todayIso: string): Promise<Paper[]> {
  const since = addDaysIso(todayIso, -120);
  const jobs: Promise<Paper[]>[] = [];
  topics.slice(0, 3).forEach((t, i) => {
    jobs.push(getJson(openAlexUrl(t, { since, n: 10 }), { ttlMs: 6 * 3600_000 }).then(parseOpenAlex));
    // O arXiv pede no máximo um pedido a cada 3 segundos: só o primeiro tema vai ao arXiv.
    if (i === 0) jobs.push(arxiv(arxivUrl(t, { n: 8, recent: true })));
  });
  const res = await Promise.allSettled(jobs);
  const lists = res.filter((r): r is PromiseFulfilledResult<Paper[]> => r.status === 'fulfilled').map((r) => r.value);
  if (!lists.length && res.length) {
    const first = res.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    throw first?.reason instanceof Error ? first.reason : new Error('Sem ligação às fontes.');
  }
  return mergePapers(lists);
}

/** Definição rápida na Wikipédia em português (null se não houver página clara). */
export async function wikiDefinition(q: string): Promise<WikiSummary | null> {
  const key = parseWikiSearch(await getJson(wikiSearchUrl(q), { ttlMs: 24 * 3600_000 }));
  if (!key) return null;
  return parseWikiSummary(await getJson(wikiSummaryUrl(key), { ttlMs: 24 * 3600_000 }));
}

/* ---------- texto completo dentro do NOTHING ---------- */

const MAX_PDF_BYTES = 40 * 1024 * 1024;
const PDF_DIR = () => (FileSystem.documentDirectory ? `${FileSystem.documentDirectory}estudo/` : null);
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };

export type OpenResult = 'pdf' | 'page' | 'none';

/**
 * Abre o texto completo sem sair do NOTHING: o PDF de acesso aberto é descarregado para o telefone e
 * aberto no visualizador PDF do NOTHING; se não houver PDF (ou a app autónoma não tiver o visualizador),
 * a página do artigo abre no visualizador interno de páginas.
 */
export async function openFullText(p: Paper, go: (m: string, s?: string, params?: Record<string, unknown>) => void): Promise<OpenResult> {
  const dir = PDF_DIR();
  if (p.pdfUrl && dir && Platform.OS !== 'web' && hasModule('pdf')) {
    try {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
      const file = `${dir}${hash(p.key)}.pdf`;
      const info = await FileSystem.getInfoAsync(file);
      if (!info.exists || !('size' in info) || !info.size) {
        const r = await FileSystem.downloadAsync(p.pdfUrl, file);
        const type = String(r.headers?.['content-type'] ?? r.headers?.['Content-Type'] ?? '');
        const got = await FileSystem.getInfoAsync(file);
        const size = 'size' in got && typeof got.size === 'number' ? got.size : 0;
        // Algumas editoras devolvem uma página HTML em vez do PDF: nesse caso abre-se a página.
        if (r.status !== 200 || size < 1024 || size > MAX_PDF_BYTES || (type && !/pdf|octet-stream/i.test(type))) {
          await FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {});
          throw new Error('sem pdf');
        }
      }
      if (hasModule('pdf')) go('pdf', 'ver', { uri: file, title: p.title, id: `estudo-${hash(p.key)}` });
      return 'pdf';
    } catch {
      // Continua para a página do artigo.
    }
  }
  const target = p.pdfUrl ?? p.url;
  if (target && openInside(target, { title: p.title })) return 'page';
  return 'none';
}
