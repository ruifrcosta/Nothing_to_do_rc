// Ferramentas do FDAIE no Navegador: abrir uma página ou pesquisa dentro do FDAIE e ver o estado do bloqueio de anúncios.
// Só leitura: abrir devolve o ecrã a abrir em data.open; o estado do bloqueio não muda nada.
import { PontoAdBlock } from '@nothing/native/adblock';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { getMeta, getPrefs, ready, systemWideAvailable } from '@nothing/services/adblock/store';
import { listById } from '@nothing/services/adblock/lists';
import { hostOf, toUrl } from '@nothing/services/web/engine';
import { favourites, history, prefs } from './store';

const APP = 'browser';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });
const fmtInt = (n: number) => Math.round(n).toLocaleString('pt-PT');

registerTool({
  name: 'navegador.pagina.abrir',
  app: APP,
  description: 'Abre um endereço ou uma pesquisa na Web dentro do Navegador do FDAIE.',
  params: {
    endereco: { type: 'string', description: 'Endereço (por exemplo jornaldeangola.ao) ou palavras a pesquisar.', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const input = String(a.endereco ?? '').trim();
    if (!input) return fail('Indique o endereço ou a pesquisa.');
    let url: string;
    try { url = toUrl(input, prefs.get().engine); } catch { url = toUrl(input); }
    if (!/^https?:\/\//i.test(url)) return fail('Esse endereço não abre no Navegador.');
    return ok(`A abrir ${hostOf(url) || url}.`, { url, open: { module: APP, screen: 'index', params: { url } } });
  },
});

registerTool({
  name: 'navegador.anuncios.ver',
  app: APP,
  description: 'Estado do bloqueio de anúncios: nas páginas do FDAIE e em todo o telefone, listas activas e domínios bloqueados.',
  params: {},
  risk: 'read',
  run: async () => {
    try { await ready; } catch {}
    const p = getPrefs();
    const meta = getMeta();
    const lists = p.lists.map((id) => ({ id, nome: listById(id)?.name ?? id, dominios: meta[id]?.domains ?? null, actualizada: meta[id]?.updatedAt ?? null, erro: meta[id]?.error ?? null }));
    let system: { disponivel: boolean; ligado: boolean; dominios: number | null; hoje: number | null; erro: string | null } = { disponivel: false, ligado: false, dominios: null, hoje: null, erro: null };
    if (systemWideAvailable() && PontoAdBlock) {
      try {
        const st = PontoAdBlock.status();
        let today: number | null = null;
        try { today = PontoAdBlock.stats(0).today; } catch {}
        system = { disponivel: true, ligado: !!st.running, dominios: st.domains, hoje: today, erro: st.error };
      } catch { system = { ...system, disponivel: true }; }
    }
    const parts = [
      `Nas páginas do FDAIE: ${p.inApp ? 'ligado' : 'desligado'}.`,
      system.disponivel
        ? `Em todo o telefone: ${system.ligado ? `ligado${system.dominios ? `, ${fmtInt(system.dominios)} domínios` : ''}${system.hoje !== null ? `, ${fmtInt(system.hoje)} pedidos bloqueados hoje` : ''}` : 'desligado'}.`
        : 'Bloqueio em todo o telefone indisponível nesta versão.',
      lists.length ? `Listas: ${lists.map((l) => l.nome).join(', ')}.` : 'Sem listas escolhidas.',
    ];
    if (system.erro) parts.push(`Aviso: ${system.erro}`);
    return ok(parts.join(' '), { nasPaginas: p.inApp, telefone: system, listas: lists, permitidos: p.allow.length });
  },
});

registerTool({
  name: 'navegador.favoritos.listar',
  app: APP,
  description: 'Os favoritos do Navegador e as páginas visitadas há pouco (o histórico fica no telefone e o modo privado não o grava).',
  params: {
    historico: { type: 'boolean', description: 'Devolver também as últimas páginas visitadas.' },
  },
  risk: 'read',
  run: async (a) => {
    await Promise.all([favourites.ready, history.ready]).catch(() => {});
    const favs = favourites.get().slice(0, 20);
    const vis = a.historico === true ? history.get().slice(0, 10) : [];
    const abrir = (url: string) => ({ module: APP, screen: 'index', params: { url } });
    const partes = [
      favs.length ? `Favoritos: ${favs.map((f) => f.title).join('; ')}.` : 'Sem favoritos.',
      vis.length ? `Visitadas há pouco: ${vis.map((v) => v.title || hostOf(v.url)).join('; ')}.` : '',
    ].filter(Boolean);
    return ok(partes.join(' '), {
      favoritos: favs.map((f) => ({ titulo: f.title, endereco: f.url, open: abrir(f.url) })),
      historico: vis.map((v) => ({ titulo: v.title, endereco: v.url, open: abrir(v.url) })),
    });
  },
});
