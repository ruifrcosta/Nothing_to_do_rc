// Ferramentas do FDAIE na NOTHING Store: verificar actualizações das apps NOTHING e das apps livres instaladas, e procurar apps.
// Só leitura: instalar ou actualizar continua a ser feito pela pessoa na Store.
import { PontoStore } from '@nothing/native';
import { getJson } from '@nothing/core/http';
import { getModule } from '@nothing/core/registry';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { catalogNow, loadCatalog, refreshInstalled } from './data';
import { updatesFor } from './logic';
import { RELEASES_URL, latestNothingApps, nothingStatus, type NothingRelease } from './nothingApps';

const APP = 'store';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });
/** Espera pela promessa no máximo ms milissegundos (devolve null se o tempo acabar) e limpa o temporizador. */
async function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<null>((res) => { timer = setTimeout(() => res(null), ms); })]);
  } finally { if (timer) clearTimeout(timer); }
}

registerTool({
  name: 'store.actualizacoes.verificar',
  app: APP,
  description: 'Verifica se há versões novas das apps NOTHING e das apps livres instaladas pela Store.',
  params: {},
  risk: 'read',
  run: async () => {
    // Apps NOTHING: lançamentos no GitHub com SHA-256, comparados com a versão instalada.
    const nothing: { app: string; nome: string; de: string; para: string }[] = [];
    let nothingError = false;
    try {
      const rels: NothingRelease[] = latestNothingApps(await getJson<any[]>(RELEASES_URL, { ttlMs: 10 * 60 * 1000, retries: 1 }));
      const pkgs = rels.map((r) => r.pkg);
      const inst = (pkgs.length ? ((await PontoStore?.storeInstalled?.(pkgs)) as Record<string, { vc: number; v: string }> | undefined) : undefined) ?? {};
      for (const r of rels) {
        const st = nothingStatus(r, inst[r.pkg]);
        if (st.kind === 'update') nothing.push({ app: r.app, nome: r.name, de: st.from, para: r.version });
      }
    } catch { nothingError = true; }

    // Apps livres do catálogo (F-Droid e IzzyOnDroid) instaladas no telefone.
    let free: { nome: string; pacote: string; de: string; para: string }[] = [];
    try {
      if (!catalogNow()) await within(loadCatalog().catch(() => {}), 15000);
      const c = catalogNow();
      if (c) {
        const installed = await refreshInstalled();
        free = updatesFor(c.apps, c.alternatives, installed).map((u) => ({ nome: u.app.n, pacote: u.app.p, de: installed[u.app.p]?.v ?? '', para: u.app.v }));
      }
    } catch {}

    const lines: string[] = [];
    if (nothing.length) lines.push(`Apps NOTHING com versão nova: ${nothing.map((x) => `${x.nome} ${x.para}`).join(', ')}.`);
    if (free.length) lines.push(`Apps livres com versão nova: ${free.map((x) => `${x.nome} ${x.para}`).join(', ')}.`);
    if (!lines.length) lines.push(nothingError ? 'Não consegui ver os lançamentos das apps NOTHING. Verifique a ligação à Internet.' : 'Está tudo actualizado.');
    return ok(lines.join(' '), { nothing, livres: free, open: { module: APP, screen: nothing.length ? 'nothing' : 'actualizacoes', params: {} } });
  },
});

registerTool({
  name: 'store.app.procurar',
  app: APP,
  description: 'Procura apps livres no catálogo da Store (F-Droid e IzzyOnDroid).',
  params: {
    pesquisa: { type: 'string', description: 'Nome ou função da app.', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim();
    if (!q) return fail('Indique o que procurar.');
    if (!catalogNow()) await within(loadCatalog().catch(() => {}), 15000);
    const search = getModule(APP)?.search;
    const r = search ? await search(q).catch(() => []) : [];
    if (!r.length) return ok(catalogNow() ? `Nenhuma app com "${q}".` : 'O catálogo da Store ainda não abriu. Tente de novo daqui a pouco.', { apps: [] });
    return ok(`${r.length} apps: ${r.map((x) => x.title).join('; ')}.`, {
      apps: r.map((x) => ({ nome: x.title, detalhe: x.subtitle ?? null, open: { module: x.moduleId, screen: x.screen, params: x.params ?? {} } })),
    });
  },
});
