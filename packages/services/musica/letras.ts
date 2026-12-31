/*
 * Letras da Música: leitura de ficheiros LRC (letra com tempos) e pedido ao LRCLIB.
 * Ideia vista no Void Player (MIT) e no PixelPlayer (GPL-3.0, só ideia): letra sincronizada que rola sozinha,
 * tocar numa linha salta para esse momento, pesquisa opcional no LRCLIB e cópia no telefone para ouvir sem rede.
 * Código escrito de raiz. Lógica pura (sem rede) para testar; o pedido usa packages/core/http.
 */
import { foldTrim as fold } from '@nothing/core/texto';

export type LinhaLetra = { t: number; texto: string };
export type Letra = {
  /** Linhas com tempo, por ordem. Vazio quando só há letra simples. */
  linhas: LinhaLetra[];
  /** Letra simples, sem tempos (por linha). */
  simples: string[];
  instrumental: boolean;
  fonte: 'lrclib';
  id?: number;
};

const TAG_TEMPO = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

/** Segundos de uma etiqueta [mm:ss.xx]; centésimos e milésimos aceites. */
function segundos(m: string, s: string, frac?: string): number {
  const f = frac ? Number(frac) / 10 ** frac.length : 0;
  return Number(m) * 60 + Number(s) + f;
}

/**
 * Lê um texto LRC. Aceita várias etiquetas na mesma linha ([00:12.00][01:30.50]texto), a etiqueta [offset:+/-ms]
 * e ignora as de metadados ([ar:], [ti:]). Linhas vazias ficam como pausas (texto vazio).
 */
export function lerLrc(lrc: string | null | undefined): LinhaLetra[] {
  if (!lrc || typeof lrc !== 'string') return [];
  let desvio = 0;
  const off = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(lrc);
  if (off) desvio = Number(off[1]) / 1000;
  const out: LinhaLetra[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const tempos: number[] = [];
    TAG_TEMPO.lastIndex = 0;
    let m: RegExpExecArray | null;
    let fim = 0;
    while ((m = TAG_TEMPO.exec(raw)) && m.index === fim) {
      tempos.push(segundos(m[1], m[2], m[3]));
      fim = m.index + m[0].length;
    }
    if (!tempos.length) continue;
    // Etiquetas de palavra (<00:12.30>) do LRC alargado saem do texto.
    const texto = raw.slice(fim).replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').trim();
    // O desvio do LRC adianta a letra quando é positivo.
    for (const t of tempos) out.push({ t: Math.max(0, Math.round((t - desvio) * 1000) / 1000), texto });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

/** Índice da linha a cantar no segundo dado (-1 antes da primeira). Procura binária: corre a cada actualização. */
export function linhaActiva(linhas: LinhaLetra[], posicao: number): number {
  if (!linhas.length || !(posicao >= linhas[0].t)) return -1;
  let lo = 0;
  let hi = linhas.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (linhas[mid].t <= posicao) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/** Partes entre parênteses que não fazem parte do nome da canção (vídeo oficial, letra, remasterização). */
const EXTRA_TITULO = /[^a-zà-ú](official|oficial|lyrics?|letra|audio|áudio|video|vídeo|clip|hd|hq|remaster(ed|izado|izada)?)[^a-zà-ú]/i;

/** Artista e título limpos a partir da faixa do leitor (o subtítulo traz o artista primeiro). */
export function pedidoLetra(t: { title: string; subtitle?: string; duration?: number }): { artista: string; titulo: string; duracao?: number } | null {
  const titulo = (t.title ?? '')
    .replace(/\s*[([]([^)\]]*)[)\]]/g, (todo, dentro: string) => (EXTRA_TITULO.test(` ${dentro} `) ? '' : todo))
    .replace(/\s+/g, ' ')
    .trim();
  const artista = (t.subtitle ?? '').split(/,|·| - /)[0].replace(/^(rádio|podcast|audiolivro)$/i, '').trim();
  if (!titulo || !artista) return null;
  const duracao = t.duration && t.duration > 0 ? Math.round(t.duration) : undefined;
  return { artista, titulo, ...(duracao ? { duracao } : {}) };
}

export const LRCLIB = 'https://lrclib.net/api';

const consulta = (o: Record<string, string | number | undefined>) =>
  Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');

export function lrclibUrl(p: { artista: string; titulo: string; duracao?: number }): string {
  return `${LRCLIB}/get?${consulta({ artist_name: p.artista, track_name: p.titulo, duration: p.duracao })}`;
}

export function lrclibPesquisaUrl(p: { artista: string; titulo: string }): string {
  return `${LRCLIB}/search?${consulta({ track_name: p.titulo, artist_name: p.artista })}`;
}

type LrclibItem = { id?: number; trackName?: string; artistName?: string; duration?: number; instrumental?: boolean; plainLyrics?: string | null; syncedLyrics?: string | null };

/** Converte a resposta do LRCLIB; nulo quando não traz letra nem a marca de instrumental. */
export function deLrclib(x: unknown): Letra | null {
  const r = x as LrclibItem | null;
  if (!r || typeof r !== 'object') return null;
  const linhas = lerLrc(r.syncedLyrics);
  const simples = (r.plainLyrics ?? '').split(/\r?\n/).map((l) => l.trim());
  while (simples.length && !simples[simples.length - 1]) simples.pop();
  const instrumental = !!r.instrumental;
  if (!linhas.length && !simples.some(Boolean) && !instrumental) return null;
  return {
    linhas,
    simples: simples.length ? simples : linhas.map((l) => l.texto),
    instrumental,
    fonte: 'lrclib',
    ...(typeof r.id === 'number' ? { id: r.id } : {}),
  };
}

/**
 * Melhor resultado de uma pesquisa: mesmo artista (sem acentos), duração a menos de 3 segundos quando se sabe,
 * e preferência pela letra com tempos.
 */
export function escolherLetra(lista: unknown, p: { artista: string; titulo: string; duracao?: number }): Letra | null {
  if (!Array.isArray(lista)) return null;
  const art = fold(p.artista);
  const tit = fold(p.titulo);
  const pontos = (r: LrclibItem) => {
    let s = 0;
    if (fold(r.artistName ?? '') === art) s += 4; else if (fold(r.artistName ?? '').includes(art)) s += 2;
    if (fold(r.trackName ?? '') === tit) s += 3;
    if (p.duracao && r.duration) s += Math.abs(r.duration - p.duracao) <= 3 ? 3 : Math.abs(r.duration - p.duracao) <= 10 ? 1 : -3;
    if (r.syncedLyrics) s += 2;
    return s;
  };
  const ordem = (lista as LrclibItem[]).filter((r) => r && typeof r === 'object').map((r) => ({ r, s: pontos(r) })).filter((x) => x.s >= 4).sort((a, b) => b.s - a.s);
  for (const { r } of ordem) {
    const l = deLrclib(r);
    if (l) return l;
  }
  return null;
}
