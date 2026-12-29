// PDF nativo do NOTHING: contas puras do leitor que usa o PdfRenderer do Android (PdfNativoModule.kt).
// Disposição das páginas, página visível, largura a pedir ao Android (arredondada, como em PdfMath.kt),
// janela de páginas desenhadas, pesquisa no texto e mensagens de erro. Sem React nem módulos nativos.

export const BUCKET = 128;
export const MAX_PIXELS = 8_000_000;
export const GAP = 12;
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 4;

/** Largura arredondada para cima ao múltiplo de 128 (igual a PdfMath.bucketWidth). */
export const bucketWidth = (w: number) => Math.min(8192, Math.max(BUCKET, Math.ceil(w / BUCKET) * BUCKET));

/** Tamanho em píxeis com limite de memória (igual a PdfMath.fitSize). */
export function fitSize(pw: number, ph: number, targetW: number, maxPixels = MAX_PIXELS): [number, number] {
  if (!(pw > 0) || !(ph > 0) || !(targetW > 0)) return [1, 1];
  let w = targetW;
  let h = (w * ph) / pw;
  if (w * h > maxPixels) { const k = Math.sqrt(maxPixels / (w * h)); w *= k; h *= k; }
  return [Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h))];
}

export type PageBox = { top: number; width: number; height: number };

/** Posição de cada página no ecrã (em pontos do React Native) para a largura disponível e a ampliação. */
export function layoutPages(sizes: [number, number][], viewWidth: number, zoom: number, gap = GAP): { boxes: PageBox[]; total: number } {
  const w = Math.max(40, (viewWidth - gap * 2) * zoom);
  let top = gap;
  const boxes = sizes.map(([pw, ph]) => {
    const height = pw > 0 ? (w * ph) / pw : w * 1.414;
    const b = { top, width: w, height };
    top += height + gap;
    return b;
  });
  return { boxes, total: top };
}

/** Índice (0 a n-1) da página que ocupa a posição y; procura binária. */
export function pageAt(boxes: PageBox[], y: number): number {
  if (!boxes.length) return 0;
  let lo = 0;
  let hi = boxes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (boxes[mid].top <= y) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/** Primeira e última página visíveis (índices) para o deslocamento e a altura do ecrã. */
export function visibleRange(boxes: PageBox[], offset: number, viewport: number): [number, number] {
  if (!boxes.length) return [0, -1];
  const a = pageAt(boxes, Math.max(0, offset));
  const b = pageAt(boxes, Math.max(0, offset + viewport));
  return [a, b];
}

/** Página "actual" para o contador: a que está no meio do ecrã (1 a n). */
export const currentPage = (boxes: PageBox[], offset: number, viewport: number) => pageAt(boxes, offset + viewport / 2) + 1;

/** Páginas (1 a n) a manter desenhadas: as visíveis e duas de cada lado. */
export function windowPages(first: number, last: number, total: number, margin = 2): number[] {
  if (total <= 0) return [];
  const a = Math.max(1, Math.min(first, last) - margin);
  const b = Math.min(total, Math.max(first, last) + margin);
  const out: number[] = [];
  for (let p = a; p <= b; p++) out.push(p);
  return out;
}

/** Largura em píxeis a pedir ao Android para a página na ampliação e densidade do ecrã. */
export const renderWidth = (boxWidth: number, pixelRatio: number) => bucketWidth(Math.round(boxWidth * Math.min(3, Math.max(1, pixelRatio))));

/**
 * A imagem desenhada fica aquém do ecrã (página grande com o limite de memória)? Nesse caso vale a pena desenhar o
 * detalhe da zona visível à parte.
 */
export function needsDetail(pw: number, ph: number, boxWidth: number, pixelRatio: number): boolean {
  const want = boxWidth * Math.min(3, Math.max(1, pixelRatio));
  const [w] = fitSize(pw, ph, bucketWidth(Math.round(want)));
  return w < want * 0.9;
}

/**
 * Zona visível de uma página, em píxeis à escala do detalhe (escala = píxeis por ponto do PDF), para renderRegion.
 * Limita a 2048 x 2048 e à página. null se a página não está visível.
 */
export function detailRegion(box: PageBox, pw: number, offset: number, viewport: number, scrollX: number, viewWidth: number, pixelRatio: number):
  { scale: number; x: number; y: number; w: number; h: number; left: number; top: number; width: number; height: number } | null {
  const visTop = Math.max(box.top, offset);
  const visBottom = Math.min(box.top + box.height, offset + viewport);
  if (visBottom <= visTop || pw <= 0) return null;
  const ratio = Math.min(3, Math.max(1, pixelRatio));
  const pxPerDp = ratio;
  const scale = (box.width * ratio) / pw;
  const left = Math.max(0, scrollX - GAP);
  const width = Math.min(box.width - left, viewWidth);
  if (width <= 0) return null;
  const top = visTop - box.top;
  const height = visBottom - visTop;
  const w = Math.min(2048, Math.round(width * pxPerDp));
  const h = Math.min(2048, Math.round(height * pxPerDp));
  return { scale, x: Math.round(left * pxPerDp), y: Math.round(top * pxPerDp), w, h, left, top, width: w / pxPerDp, height: h / pxPerDp };
}

export const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

/** Desloca a vista para manter o mesmo ponto do documento depois de mudar a ampliação. */
export const keepAnchor = (offset: number, viewport: number, oldZoom: number, newZoom: number) => Math.max(0, (offset + viewport / 2) * (newZoom / oldZoom) - viewport / 2);

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export type TextHit = { page: number; at: number; excerpt: string };

/** Procura no texto das páginas (sem acentos nem maiúsculas). Até max resultados, com um excerto. */
export function searchPages(pages: string[], q: string, max = 200): TextHit[] {
  const needle = fold(q.trim());
  if (needle.length < 2) return [];
  const out: TextHit[] = [];
  pages.forEach((text, i) => {
    if (out.length >= max || !text) return;
    const hay = fold(text);
    let at = hay.indexOf(needle);
    while (at >= 0 && out.length < max) {
      const a = Math.max(0, at - 40);
      const excerpt = `${a > 0 ? '...' : ''}${text.slice(a, at + needle.length + 60).replace(/\s+/g, ' ').trim()}`;
      out.push({ page: i + 1, at, excerpt });
      at = hay.indexOf(needle, at + needle.length);
    }
  });
  return out;
}

/** Mensagem para cada erro do módulo nativo. "compativel" diz se vale a pena abrir no modo compatível (pdf.js). */
export function nativeError(code: string | undefined): { title: string; message: string; compativel: boolean; password: boolean } {
  switch (code) {
    case 'password': return { title: 'Documento protegido', message: 'Este PDF pede uma palavra-passe.', compativel: false, password: true };
    case 'password-wrong': return { title: 'Documento protegido', message: 'A palavra-passe não está certa. Tente de novo.', compativel: false, password: true };
    case 'password-unsupported': return { title: 'Documento protegido', message: 'Esta versão do Android não abre PDF protegidos no leitor nativo. O modo compatível pede a palavra-passe.', compativel: true, password: false };
    case 'memoria': return { title: 'Sem memória', message: 'A página é grande demais para a memória livre. Reduza a ampliação e tente de novo.', compativel: false, password: false };
    default: return { title: 'Não foi possível abrir', message: 'O leitor nativo não abriu este ficheiro. Pode estar danificado, ou tentar no modo compatível.', compativel: true, password: false };
  }
}
