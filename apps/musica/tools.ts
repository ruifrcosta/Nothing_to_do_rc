// Ferramentas do FDAIE na Música: procurar e tocar faixas, e controlar o leitor (pausar, retomar, seguinte, anterior).
// O leitor do FDAIE só existe em React (PlayerProvider); os ecrãs da Música passam-no às ferramentas com
// usePlayerBridge. Sem leitor disponível, tocar devolve o ecrã do leitor a abrir com a faixa (data.open).
import { useEffect } from 'react';
import { usePlayerState, type Track } from '@nothing/core/player';
import { getModule } from '@nothing/core/registry';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { searchTracks } from './audius';
import { procurarLetra } from './letraRede';

const APP = 'audio';
const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });

type Player = ReturnType<typeof usePlayerState>;
let player: Player | null = null;

/** Liga o leitor às ferramentas enquanto um ecrã da Música está montado (as acções do leitor são estáveis). */
export function usePlayerBridge() {
  const p = usePlayerState();
  useEffect(() => { player = p; }, [p]);
}
/** Só para testes: substitui o leitor. */
export function setPlayerForTests(p: Player | null) { player = p; }

const NO_PLAYER = 'O leitor ainda não está disponível para o FDAIE. Abra a Música uma vez e tente de novo.';
const nothingPlaying = () => (!player ? NO_PLAYER : !player.track ? 'Não há nada a tocar.' : null);

registerTool({
  name: 'musica.faixa.procurar',
  app: APP,
  description: 'Procura música, álbuns livres e podcasts por nome ou artista.',
  params: {
    pesquisa: { type: 'string', description: 'Nome da faixa, artista ou podcast.', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim();
    if (!q) return fail('Indique o que procurar.');
    const search = getModule(APP)?.search;
    if (!search) return fail('A pesquisa da Música não está disponível.');
    const r = await search(q).catch(() => []);
    if (!r.length) return ok(`Nada encontrado para "${q}".`, { resultados: [] });
    return ok(`${r.length} resultados: ${r.map((x) => `${x.title} (${x.subtitle ?? ''})`).join('; ')}.`, {
      resultados: r.map((x) => ({ titulo: x.title, detalhe: x.subtitle ?? null, open: { module: x.moduleId, screen: x.screen, params: x.params ?? {} } })),
    });
  },
});

registerTool({
  name: 'musica.faixa.tocar',
  app: APP,
  description: 'Toca a primeira faixa encontrada para o nome ou artista pedido (música publicada pelos próprios artistas).',
  params: {
    pesquisa: { type: 'string', description: 'Nome da faixa ou artista.', required: true },
  },
  risk: 'write',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim();
    if (!q) return fail('Indique a faixa.');
    let list: Track[];
    try { list = await searchTracks(q); } catch { return fail('A fonte de música não respondeu. Verifique a ligação à Internet.'); }
    if (!list.length) return fail(`Não encontrei nenhuma faixa com "${q}".`);
    const t = list[0];
    if (!player) return ok(`A abrir o leitor com ${t.title}.`, { faixa: t.title, open: { module: APP, screen: 'player', params: { track: t } } });
    const prev = player.track;
    player.playQueue(list.slice(0, 20), 0);
    return ok(`A tocar ${t.title}, ${t.subtitle}.`, { faixa: t.title, fila: Math.min(20, list.length) }, async () => {
      if (!player) return;
      if (prev) player.play(prev); else player.stop();
    });
  },
});

registerTool({
  name: 'musica.leitor.ver',
  app: APP,
  description: 'O que está a tocar agora no leitor do FDAIE.',
  params: {},
  risk: 'read',
  run: async () => {
    if (!player) return fail(NO_PLAYER);
    if (!player.track) return ok('Não há nada a tocar.', { aTocar: false });
    return ok(`${player.playing ? 'A tocar' : 'Em pausa'}: ${player.track.title}, ${player.track.subtitle}.`, {
      aTocar: player.playing, titulo: player.track.title, detalhe: player.track.subtitle, tipo: player.track.kind, naFila: player.queue.length,
    });
  },
});

registerTool({
  name: 'musica.leitor.pausar',
  app: APP,
  description: 'Pausa o que está a tocar.',
  params: {},
  risk: 'write',
  run: async () => {
    const no = nothingPlaying();
    if (no) return fail(no);
    if (!player!.playing) return ok('Já estava em pausa.');
    player!.toggle();
    return ok(`Pausado: ${player!.track!.title}.`, undefined, async () => { player?.toggle(); });
  },
});

registerTool({
  name: 'musica.leitor.retomar',
  app: APP,
  description: 'Retoma o que estava em pausa.',
  params: {},
  risk: 'write',
  run: async () => {
    const no = nothingPlaying();
    if (no) return fail(no);
    if (player!.playing) return ok('Já está a tocar.');
    player!.toggle();
    return ok(`A retomar ${player!.track!.title}.`, undefined, async () => { player?.toggle(); });
  },
});

registerTool({
  name: 'musica.leitor.seguinte',
  app: APP,
  description: 'Passa para a faixa seguinte da fila.',
  params: {},
  risk: 'write',
  run: async () => {
    const no = nothingPlaying();
    if (no) return fail(no);
    if (player!.index >= player!.queue.length - 1) return fail('Não há mais faixas na fila.');
    player!.next();
    return ok('Faixa seguinte.', undefined, async () => { player?.previous(); });
  },
});

registerTool({
  name: 'musica.leitor.anterior',
  app: APP,
  description: 'Volta à faixa anterior (ou ao início da actual).',
  params: {},
  risk: 'write',
  run: async () => {
    const no = nothingPlaying();
    if (no) return fail(no);
    player!.previous();
    return ok('Faixa anterior.');
  },
});

/** Primeiras linhas da letra: o FDAIE mostra um excerto e abre a folha da letra para o resto. */
const EXCERTO_LINHAS = 8;

registerTool({
  name: 'musica.letra.ver',
  app: APP,
  description: 'Letra da faixa a tocar (ou de outra, pelo título e artista), do LRCLIB. Devolve um excerto e abre o leitor para ler o resto.',
  params: {
    titulo: { type: 'string', description: 'Título da faixa. Sem título, usa a que está a tocar.' },
    artista: { type: 'string', description: 'Artista da faixa.' },
  },
  risk: 'read',
  run: async (a) => {
    const titulo = String(a.titulo ?? '').trim();
    const artista = String(a.artista ?? '').trim();
    const t = titulo ? { title: titulo, subtitle: artista } : player?.track ?? null;
    if (!t) return fail(player ? 'Não há nada a tocar. Diga o título e o artista.' : NO_PLAYER);
    if (!t.subtitle) return fail('Indique também o artista.');
    let letra;
    try { letra = await procurarLetra(t); } catch { return fail('O serviço de letras não respondeu. Verifique a ligação.'); }
    if (!letra) return ok(`Não encontrei a letra de ${t.title}.`, { encontrada: false });
    if (letra.instrumental && !letra.linhas.length) return ok(`${t.title} é instrumental.`, { encontrada: true, instrumental: true });
    const linhas = (letra.linhas.length ? letra.linhas.map((l) => l.texto) : letra.simples).filter(Boolean);
    const excerto = linhas.slice(0, EXCERTO_LINHAS);
    return ok(`Início da letra de ${t.title}:\n${excerto.join('\n')}`, {
      encontrada: true, sincronizada: letra.linhas.length > 0, linhas: linhas.length, excerto,
      open: { module: APP, screen: 'player', params: {} },
    });
  },
});

registerTool({
  name: 'musica.temporizador.definir',
  app: APP,
  description: 'Pára a música sozinha daqui a uns minutos, ou no fim da faixa. Minutos 0 desliga o temporizador.',
  params: {
    minutos: { type: 'number', description: 'Minutos até parar (1 a 180). 0 desliga.' },
    fimDaFaixa: { type: 'boolean', description: 'Parar no fim da faixa a tocar.' },
  },
  risk: 'write',
  run: async (a) => {
    const no = nothingPlaying();
    if (no) return fail(no);
    const p = player!;
    const antes = { at: p.sleepAt, fim: p.sleepEndOfTrack };
    const desfazer = async () => {
      if (!player) return;
      player.setSleepEndOfTrack(antes.fim);
      player.setSleep(antes.at ? Math.max(1, Math.round((antes.at - Date.now()) / 60000)) : null);
    };
    if (a.fimDaFaixa === true) {
      if (p.track?.kind === 'radio') return fail('A rádio não tem fim de faixa. Indique os minutos.');
      p.setSleep(null); p.setSleepEndOfTrack(true);
      return ok('A música pára no fim desta faixa.', { fimDaFaixa: true }, desfazer);
    }
    const m = Math.round(Number(a.minutos));
    if (!Number.isFinite(m) || m < 0 || m > 180) return fail('Indique entre 1 e 180 minutos, ou 0 para desligar.');
    if (m === 0) { p.setSleep(null); p.setSleepEndOfTrack(false); return ok('Temporizador desligado.', { minutos: 0 }, desfazer); }
    p.setSleepEndOfTrack(false); p.setSleep(m);
    return ok(`A música pára daqui a ${m} minutos.`, { minutos: m }, desfazer);
  },
});
