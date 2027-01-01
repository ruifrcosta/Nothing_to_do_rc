/** PDF: a página do visualizador a correr num DOM simulado (jsdom), com um pdf.js falso. */
// O jsdom vem com o jest-expo; sem ele, estes testes ficam por correr em vez de falhar.
let JSDOM: any = null;
// eslint-disable-next-line @typescript-eslint/no-var-requires
try { JSDOM = require('jsdom').JSDOM; } catch { JSDOM = null; }
import { PDFJS_SRI, viewerHtml } from '@nothing/app-pdf/viewer';

type Msg = { type: string; [k: string]: any };

async function boot(opts: { password?: string; pages?: number; workerDigest?: 'certo' | 'errado' } = {}) {
  const posted: Msg[] = [];
  const got: Uint8Array[] = [];
  const pages = opts.pages ?? 3;
  const page = (n: number) => ({
    getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale, transform: [1, 0, 0, 1, 0, 0] }),
    render: () => ({ promise: Promise.resolve(), cancel() {} }),
    getTextContent: () => Promise.resolve({ items: [{ str: `Texto da página ${n}.`, hasEOL: true, transform: [1, 0, 0, 1, 0, 0], width: 10 }] }),
    cleanup() {},
  });
  const dom = new JSDOM('<!doctype html><html><body><div id="pages"></div><div id="thumbs"></div></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const window = dom.window as any;
  window.ReactNativeWebView = { postMessage: (s: string) => posted.push(JSON.parse(s)) };
  window.pdfjsLib = {
    GlobalWorkerOptions: {},
    Util: { transform: (a: number[]) => a },
    getDocument: (o: { data: Uint8Array; password?: string }) => {
      got.push(o.data);
      if (opts.password && o.password !== opts.password) {
        const e: any = new Error('pw'); e.name = 'PasswordException'; e.code = o.password === undefined ? 1 : 2;
        return { promise: Promise.reject(e) };
      }
      return { promise: Promise.resolve({ numPages: pages, getPage: (n: number) => Promise.resolve(page(n)), destroy() {} }) };
    },
  };
  // Worker do pdf.js: a página descarrega-o, confirma o SHA-384 e só então diz que está pronta.
  const certo = Buffer.from(PDFJS_SRI.worker.replace(/^sha384-/, ''), 'base64');
  window.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
  Object.defineProperty(window, 'crypto', { value: { subtle: { digest: async () => (opts.workerDigest === 'errado' ? new Uint8Array(48).buffer : certo.buffer.slice(certo.byteOffset, certo.byteOffset + certo.length)) } } });
  window.URL.createObjectURL = () => 'blob:worker';
  window.HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {} });
  window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,AAAA';
  const html = viewerHtml('ver', { bg: '#000', ink: '#fff', muted: '#888', line: '#222', accent: '#E5322D' });
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])[1];
  window.eval(script);
  const document = window.document as Document;
  const nd = (cmd: object) => window.__nd(cmd);
  for (let i = 0; i < 5; i++) await flush();
  return { posted, got, nd, document, window };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

(JSDOM ? describe : describe.skip)('PDF: página do visualizador a correr', () => {
  test('o worker só arranca com o SHA-384 publicado; outro ficheiro dá erro de leitor', async () => {
    const bom = await boot();
    expect(bom.posted[0]).toEqual({ type: 'ready' });
    expect(bom.window.pdfjsLib.GlobalWorkerOptions.workerSrc).toBe('blob:worker');
    const mau = await boot({ workerDigest: 'errado' });
    expect(mau.posted).toEqual([{ type: 'error', code: 'lib' }]);
    expect(mau.window.pdfjsLib.GlobalWorkerOptions.workerSrc).toBeUndefined();
  });
  test('o script principal leva integrity e crossorigin', () => {
    const html = viewerHtml('ver', { bg: '#000', ink: '#fff', muted: '#888', line: '#222', accent: '#E5322D' });
    expect(html).toContain(`integrity="${PDFJS_SRI.lib}" crossorigin="anonymous"`);
    expect(html).not.toMatch(/workerSrc='https:/);
  });

  test('recebe o ficheiro aos pedaços, confirma cada um e abre com os bytes certos', async () => {
    const { posted, got, nd, document } = await boot();
    expect(posted[0]).toEqual({ type: 'ready' });
    const bytes = Buffer.from(Array.from({ length: 30 }, (_, i) => i));
    nd({ c: 'begin' });
    nd({ c: 'part', i: 0, part: bytes.subarray(0, 12).toString('base64') });
    nd({ c: 'part', i: 1, part: bytes.subarray(12, 30).toString('base64') });
    expect(posted.filter((m) => m.type === 'got').map((m) => m.i)).toEqual([0, 1]);
    nd({ c: 'end' });
    await flush(); await flush();
    expect(Buffer.from(got[0]).equals(bytes)).toBe(true);
    expect(posted).toContainEqual({ type: 'loaded', pages: 3 });
    expect(document.querySelectorAll('.pg')).toHaveLength(3);
  });
  test('pede a palavra-passe e avisa quando está errada', async () => {
    const { posted, nd } = await boot({ password: 'certa' });
    const part = Buffer.from('%PDF-1.7').toString('base64');
    nd({ c: 'begin' }); nd({ c: 'part', i: 0, part }); nd({ c: 'end' });
    await flush();
    expect(posted).toContainEqual({ type: 'error', code: 'password' });
    nd({ c: 'begin' }); nd({ c: 'part', i: 0, part }); nd({ c: 'end', password: 'errada' });
    await flush();
    expect(posted).toContainEqual({ type: 'error', code: 'password-wrong' });
    nd({ c: 'begin' }); nd({ c: 'part', i: 0, part }); nd({ c: 'end', password: 'certa' });
    await flush(); await flush();
    expect(posted).toContainEqual({ type: 'loaded', pages: 3 });
  });
  test('extrai o texto das páginas com limite e responde ao pedido de uma página', async () => {
    const { posted, nd } = await boot({ pages: 5 });
    nd({ c: 'begin' }); nd({ c: 'part', i: 0, part: 'JVBERi0x' }); nd({ c: 'end' });
    for (let i = 0; i < 4; i++) await flush();
    nd({ c: 'text', maxPages: 3, maxChars: 100000 });
    for (let i = 0; i < 20; i++) await flush();
    expect(posted.filter((m) => m.type === 'text').map((m) => m.n)).toEqual([1, 2, 3]);
    expect(posted).toContainEqual({ type: 'textDone', pages: 5, read: 3, truncated: true });
    nd({ c: 'pageText', n: 5 });
    for (let i = 0; i < 6; i++) await flush();
    expect(posted.find((m) => m.type === 'pageText')).toMatchObject({ n: 5, s: expect.stringContaining('página 5') });
  });
  test('comandos antes de o documento abrir não rebentam a página', async () => {
    const { posted, nd } = await boot();
    nd({ c: 'zoom', by: 2 });
    nd({ c: 'search', q: 'x' });
    nd({ c: 'text', maxPages: 1, maxChars: 10 });
    expect(posted.some((m) => m.type === 'error')).toBe(false);
  });
});
