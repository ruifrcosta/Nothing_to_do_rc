import { fold } from '@nothing/core/texto';
// Ficheiros e Galeria do NOTHING: lógica pura (sem React nem módulos nativos), testada em __tests__/ficheiros*.test.ts.
// Ordenação natural igual a ficheiros/FileRules.kt, nomes válidos, grupos por dia na galeria, tamanhos e durações,
// para onde abre cada ficheiro (PDF do NOTHING, Música do NOTHING, leitor de vídeo interno) e limites da ampliação.

export type Tab = 'galeria' | 'videos' | 'audio' | 'documentos' | 'transferencias' | 'pastas';
export const TABS: { id: Tab; label: string; kind: 'visual' | 'videos' | 'audio' | 'documents' | 'downloads' | null }[] = [
  { id: 'galeria', label: 'Galeria', kind: 'visual' },
  { id: 'videos', label: 'Vídeos', kind: 'videos' },
  { id: 'audio', label: 'Áudio', kind: 'audio' },
  { id: 'documentos', label: 'Documentos', kind: 'documents' },
  { id: 'transferencias', label: 'Transferências', kind: 'downloads' },
  { id: 'pastas', label: 'Pastas', kind: null },
];

export type SortKey = 'data' | 'nome' | 'tamanho';
export const SORT_LABEL: Record<SortKey, string> = { data: 'Data', nome: 'Nome', tamanho: 'Tamanho' };

/** Ordem para o MediaStore (FicheirosModule.kt, função order). */
export function mediaSort(key: SortKey, ascending: boolean): string {
  if (key === 'nome') return ascending ? 'nome' : 'nome-desc';
  if (key === 'tamanho') return ascending ? 'tamanho-asc' : 'tamanho';
  return ascending ? 'data-asc' : 'data';
}


/** Comparação natural: "foto 2" antes de "foto 10", sem distinguir acentos nem maiúsculas (igual a FileRules.naturalCompare). */
export function naturalCompare(a: string, b: string): number {
  const x = fold(a);
  const y = fold(b);
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    const cx = x[i];
    const cy = y[j];
    if (/\d/.test(cx) && /\d/.test(cy)) {
      let ei = i;
      while (ei < x.length && /\d/.test(x[ei])) ei++;
      let ej = j;
      while (ej < y.length && /\d/.test(y[ej])) ej++;
      const nx = x.slice(i, ei).replace(/^0+/, '');
      const ny = y.slice(j, ej).replace(/^0+/, '');
      if (nx.length !== ny.length) return nx.length - ny.length;
      if (nx !== ny) return nx < ny ? -1 : 1;
      i = ei;
      j = ej;
    } else {
      if (cx !== cy) return cx.charCodeAt(0) - cy.charCodeAt(0);
      i++;
      j++;
    }
  }
  const rest = (x.length - i) - (y.length - j);
  return rest !== 0 ? rest : a < b ? -1 : a > b ? 1 : 0;
}

export type Entry = { name: string; size: number; modified: number; dir: boolean };

/** Pastas primeiro; depois por nome, data ou tamanho; empates pelo nome. */
export function sortEntries<T extends Entry>(list: T[], key: SortKey, ascending: boolean): T[] {
  const main = (p: T, q: T) => {
    if (key === 'data') return p.modified - q.modified || naturalCompare(p.name, q.name);
    if (key === 'tamanho') return p.size - q.size || naturalCompare(p.name, q.name);
    return naturalCompare(p.name, q.name);
  };
  return [...list].sort((p, q) => (p.dir === q.dir ? (ascending ? main(p, q) : -main(p, q)) : p.dir ? -1 : 1));
}

export function extension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot <= 0 || dot === name.length - 1 ? '' : name.slice(dot + 1).toLowerCase();
}

/** Bytes em UTF-8 (o limite dos nomes no Android é de 255 bytes). */
export function utf8Length(s: string): number {
  let n = 0;
  for (const ch of s) { const c = ch.codePointAt(0) ?? 0; n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
  return n;
}

/** Nome novo válido ou null (igual a FileRules.cleanName): sem barras, sem controlo, mantém a extensão antiga. */
export function cleanName(input: string, oldName: string): string | null {
  let n = input.replace(/[\u0000-\u001f\u007f/\\]/g, '').trim();
  if (!n || n === '.' || n === '..') return null;
  n = n.replace(/\.+$/, '');
  if (!n) return null;
  const oldExt = extension(oldName);
  if (oldExt && !extension(n)) n = `${n}.${oldExt}`;
  if (utf8Length(n) > 255) return null;
  return n;
}

/** Nome de pasta do NOTHING válido (letras, números, espaços, - e _), ou null. */
export function folderName(input: string): string | null {
  const n = input.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60);
  return n || null;
}

/** 0 B, 812 B, 4,2 KB, 13 MB, 1,5 GB (vírgula decimal). */
export function fmtSize(bytes: number): string {
  if (!(bytes > 0)) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  const s = i === 0 || v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace('.', ',');
  return `${s} ${u[i]}`;
}

/** 0:07, 3:05, 1:02:09. */
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

/** Título do grupo de um dia: Hoje, Ontem, dia da semana (últimos 7 dias), dia e mês, ou mês e ano (anos anteriores). */
export function dayTitle(ms: number, now: number): string {
  const d = new Date(ms);
  const n = new Date(now);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(n) - start(d)) / 86400000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  if (diff > 1 && diff < 7) return WEEKDAYS[d.getDay()][0].toUpperCase() + WEEKDAYS[d.getDay()].slice(1);
  if (d.getFullYear() === n.getFullYear()) return `${d.getDate()} de ${MONTHS[d.getMonth()]}`;
  return `${MONTHS[d.getMonth()][0].toUpperCase()}${MONTHS[d.getMonth()].slice(1)} de ${d.getFullYear()}`;
}

/** Junta os itens por dia (a data da fotografia quando existe, senão a da última mudança), pela ordem dada. */
export function groupByDay<T extends { taken: number; modified: number }>(items: T[], now: number): { title: string; items: T[] }[] {
  const out: { title: string; items: T[] }[] = [];
  for (const it of items) {
    const t = dayTitle(it.taken > 0 ? it.taken : it.modified, now);
    const last = out[out.length - 1];
    if (last && last.title === t) last.items.push(it); else out.push({ title: t, items: [it] });
  }
  return out;
}

/** Linhas de uma grelha com n colunas. */
export function rows<T>(items: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n));
  return out;
}

export type OpenTarget = 'imagem' | 'video' | 'pdf-app' | 'pdf-interno' | 'musica' | 'audio-interno' | 'partilhar';

/**
 * Onde abre cada ficheiro, sempre dentro do NOTHING: fotografias no visualizador, vídeos no leitor interno, PDF na
 * app PDF do NOTHING (ou no leitor nativo dos Ficheiros, numa app autónoma), áudio na Música do NOTHING (ou no leitor
 * do próprio NOTHING). O resto vai para a folha de partilha do Android, que a pessoa escolhe.
 */
export function openTarget(item: { mime: string; name: string }, has: (module: string) => boolean): OpenTarget {
  const mime = (item.mime || '').toLowerCase();
  const ext = extension(item.name);
  if (mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'bmp'].includes(ext)) return 'imagem';
  if (mime.startsWith('video/') || ['mp4', 'mkv', 'webm', '3gp', 'mov'].includes(ext)) return 'video';
  if (mime === 'application/pdf' || ext === 'pdf') return has('pdf') ? 'pdf-app' : 'pdf-interno';
  if (mime.startsWith('audio/') || ['mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'flac'].includes(ext)) return has('audio') ? 'musica' : 'audio-interno';
  return 'partilhar';
}

/** Descrição curta da linha: tamanho, data e duração ou dimensões. */
export function itemLine(it: { size: number; modified: number; duration: number; width: number; height: number; mime: string }, now: number): string {
  const parts = [fmtSize(it.size), dayTitle(it.modified, now).toLowerCase()];
  if (it.duration > 0) parts.push(fmtDuration(it.duration));
  else if (it.width > 0 && it.height > 0 && it.mime.startsWith('image/')) parts.push(`${it.width} x ${it.height}`);
  return parts.join(', ');
}

// ------------------------------------------------------------------ ampliação das fotografias

export const ZOOM_MAX = 5;
export const ZOOM_DOUBLE = 2.5;

/** Tamanho da imagem com "contain" dentro da caixa. */
export function containSize(imgW: number, imgH: number, boxW: number, boxH: number): { w: number; h: number } {
  if (!(imgW > 0) || !(imgH > 0)) return { w: boxW, h: boxH };
  const k = Math.min(boxW / imgW, boxH / imgH);
  return { w: imgW * k, h: imgH * k };
}

/** Deslocamento máximo para a imagem ampliada nunca deixar ver o fundo de um lado sem mostrar o outro. */
export function clampPan(scale: number, tx: number, ty: number, contentW: number, contentH: number, boxW: number, boxH: number): { x: number; y: number } {
  const maxX = Math.max(0, (contentW * scale - boxW) / 2);
  const maxY = Math.max(0, (contentH * scale - boxH) / 2);
  return { x: Math.min(maxX, Math.max(-maxX, tx)) || 0, y: Math.min(maxY, Math.max(-maxY, ty)) || 0 };
}

export const clampScale = (s: number) => Math.min(ZOOM_MAX, Math.max(1, s));

// ---------- Libertar espaço (ideia da análise de armazenamento do Fossify File Manager; código próprio) ----------

type ComTamanho = { uri: string; size: number; mime: string };

/** Junta as listas (sem repetidos pelo endereço) e devolve os n ficheiros maiores, do maior para o mais pequeno. */
export function maiores<T extends ComTamanho>(listas: T[][], n = 30): T[] {
  const vistos = new Map<string, T>();
  for (const l of listas) for (const it of l) if (it && it.uri && !vistos.has(it.uri)) vistos.set(it.uri, it);
  return [...vistos.values()].sort((a, b) => (b.size || 0) - (a.size || 0)).slice(0, n);
}

export const somaTamanho = (itens: { size: number }[]) => itens.reduce((s, x) => s + Math.max(0, x.size || 0), 0);

/** Tipo do ficheiro para a linha da lista: Vídeo, Fotografia, Áudio, PDF ou Ficheiro. */
export function tipoDe(mime: string): string {
  if (mime.startsWith('video/')) return 'Vídeo';
  if (mime.startsWith('image/')) return 'Fotografia';
  if (mime.startsWith('audio/')) return 'Áudio';
  if (mime === 'application/pdf') return 'PDF';
  if (/zip|rar|7z|tar|gzip/.test(mime)) return 'Arquivo comprimido';
  if (mime === 'application/vnd.android.package-archive') return 'Instalador de app';
  return 'Ficheiro';
}

/** Escolha múltipla: liga ou desliga um endereço. */
export const alternar = (sel: string[], uri: string) => (sel.includes(uri) ? sel.filter((x) => x !== uri) : [...sel, uri]);
