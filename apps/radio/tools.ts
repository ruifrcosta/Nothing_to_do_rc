// Ferramentas do FDAIE na Rádio: procurar e tocar estações, e pausar o leitor.
// O leitor do FDAIE só existe em React (PlayerProvider); os ecrãs da Rádio passam-no às ferramentas com
// usePlayerBridge. Sem leitor disponível, tocar devolve o ecrã da Rádio a abrir com a estação (data.open).
import { useEffect } from 'react';
import { usePlayerState, type Track } from '@nothing/core/player';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { load } from '@nothing/core/storage';
import { searchStations, toTrack } from './index';
import { escolherAoAcaso } from './logica';

const APP = 'music';
const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });

type Player = ReturnType<typeof usePlayerState>;
let player: Player | null = null;

/** Liga o leitor às ferramentas enquanto um ecrã da Rádio está montado (as acções do leitor são estáveis). */
export function usePlayerBridge() {
  const p = usePlayerState();
  useEffect(() => { player = p; }, [p]);
}
/** Só para testes: substitui o leitor. */
export function setPlayerForTests(p: Player | null) { player = p; }

const NO_PLAYER = 'O leitor ainda não está disponível para o FDAIE. Abra a Rádio uma vez e tente de novo.';

/** Repõe o que tocava antes (ou pára), para desfazer. */
function restoreOf(prev: Track | null, wasPlaying: boolean): () => Promise<void> {
  return async () => {
    if (!player) return;
    if (prev) { player.play(prev); if (!wasPlaying) setTimeout(() => player?.toggle(), 300); }
    else player.stop();
  };
}

registerTool({
  name: 'radio.estacao.procurar',
  app: APP,
  description: 'Procura estações de rádio por nome, país ou género (kizomba, semba, notícias, futebol).',
  params: {
    pesquisa: { type: 'string', description: 'Nome da estação ou género.', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim();
    if (!q) return fail('Indique o que procurar.');
    let list;
    try {
      list = await searchStations({ name: q }, 8);
      if (!list.length) list = await searchStations({ tag: q.toLowerCase() }, 8);
    } catch { return fail('O directório de rádios não respondeu. Verifique a ligação à Internet.'); }
    if (!list.length) return ok(`Nenhuma estação com "${q}".`, { estacoes: [] });
    return ok(`${list.length} estações: ${list.map((s) => s.name.trim()).join('; ')}.`, {
      estacoes: list.map((s) => ({ id: s.stationuuid, nome: s.name.trim(), pais: s.country, generos: s.tags, open: { module: APP, screen: 'index', params: { station: s } } })),
    });
  },
});

registerTool({
  name: 'radio.estacao.tocar',
  app: APP,
  description: 'Toca a estação de rádio mais ouvida que corresponde ao nome ou ao género pedido.',
  params: {
    pesquisa: { type: 'string', description: 'Nome da estação ou género.', required: true },
  },
  risk: 'write',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim();
    if (!q) return fail('Indique a estação.');
    let st;
    try {
      st = (await searchStations({ name: q }, 1))[0] ?? (await searchStations({ tag: q.toLowerCase() }, 1))[0];
    } catch { return fail('O directório de rádios não respondeu. Verifique a ligação à Internet.'); }
    if (!st) return fail(`Não encontrei nenhuma estação com "${q}".`);
    const name = st.name.trim();
    if (!player) return ok(`A abrir a Rádio com ${name}.`, { estacao: name, open: { module: APP, screen: 'index', params: { station: st } } });
    const prev = player.track;
    const was = player.playing;
    player.play(toTrack(st));
    return ok(`A tocar ${name}.`, { estacao: name }, restoreOf(prev, was));
  },
});

registerTool({
  name: 'radio.leitor.pausar',
  app: APP,
  description: 'Pausa ou retoma o que está a tocar.',
  params: {},
  risk: 'write',
  run: async () => {
    if (!player) return fail(NO_PLAYER);
    if (!player.track) return fail('Não há nada a tocar.');
    const was = player.playing;
    player.toggle();
    return ok(was ? `Pausado: ${player.track.title}.` : `A retomar ${player.track.title}.`, { aTocar: !was }, async () => { player?.toggle(); });
  },
});

type Guardada = { stationuuid: string; name: string; country?: string; url_resolved: string };

registerTool({
  name: 'radio.favoritas.listar',
  app: APP,
  description: 'Lista as estações de rádio guardadas nas favoritas (ficam no telefone e abrem sem procurar).',
  params: {},
  risk: 'read',
  run: async () => {
    const favs = (await load<Guardada[]>('music:favs', []).catch(() => [] as Guardada[])).filter((s) => s?.stationuuid);
    if (!favs.length) return ok('Ainda não há estações favoritas. Na Rádio, toque no círculo ao lado de uma estação para a guardar.', { estacoes: [] });
    return ok(`${favs.length} ${favs.length === 1 ? 'favorita' : 'favoritas'}: ${favs.map((s) => s.name.trim()).join('; ')}.`, {
      estacoes: favs.map((s) => ({ id: s.stationuuid, nome: s.name.trim(), pais: s.country, open: { module: APP, screen: 'index', params: { station: s } } })),
    });
  },
});

registerTool({
  name: 'radio.estacao.acaso',
  app: APP,
  description: 'Toca uma estação ao acaso de um país (código de duas letras, por exemplo AO, PT, BR) ou de um género.',
  params: {
    pais: { type: 'string', description: 'Código do país, por exemplo AO. Por omissão, Angola.' },
    genero: { type: 'string', description: 'Género em inglês, como no directório (kizomba, jazz, news).' },
  },
  risk: 'write',
  run: async (a) => {
    const pais = String(a.pais ?? '').trim().toUpperCase();
    const genero = String(a.genero ?? '').trim().toLowerCase();
    const q: Record<string, string> = genero ? { tag: genero } : { countrycode: /^[A-Z]{2}$/.test(pais) ? pais : 'AO' };
    let lista;
    try { lista = await searchStations(q, 30); } catch { return fail('O directório de rádios não respondeu. Verifique a ligação à Internet.'); }
    const st = escolherAoAcaso(lista, player?.track?.id);
    if (!st) return fail('Não encontrei estações para essa escolha.');
    const name = st.name.trim();
    if (!player) return ok(`A abrir a Rádio com ${name}.`, { estacao: name, open: { module: APP, screen: 'index', params: { station: st } } });
    const prev = player.track;
    const was = player.playing;
    player.play(toTrack(st));
    return ok(`A tocar ${name}, escolhida ao acaso.`, { estacao: name }, restoreOf(prev, was));
  },
});
