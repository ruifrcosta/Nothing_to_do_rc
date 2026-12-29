/// <reference types="jest" />
import {
  chaveFonte, fontesDe, formatarNumero, intervaloDe, itensDe, lerFontes, numeroDaMetrica, porDia, resolver, rotuloAcessivel, textoData, textoHora, valorDe,
  type Dependencias, type InfoMetrica,
} from '@nothing/services/gerador/ligacoes';
import { comporPorRegras } from '@nothing/services/gerador/compor';
import type { Espec, No } from '@nothing/services/gerador/espec';
import { catTeste, em, METRICAS } from './gerador-fixtures';

const AGORA = em(29, 9, 30);
const info = (id: string): InfoMetrica | undefined => { const m = METRICAS.find((x) => x.id === id); return m && { unit: m.unit, daily: m.daily }; };

function deps(over: Partial<Dependencias> = {}) {
  const lerMetrica = jest.fn(async (id: string) => (id === 'saude.agua.ml'
    ? [{ t: em(27, 10), v: 500 }, { t: em(28, 9), v: 250 }, { t: em(28, 15), v: 750 }, { t: em(29, 8), v: 250 }, { t: em(29, 9), v: 500 }]
    : []));
  const correrLeitura = jest.fn(async (nome: string, args: Record<string, unknown>) => {
    if (nome === 'saude.agua.ver') return { ok: true, text: 'Água hoje: 750 ml de 2 l.', data: { hoje: 750, meta: 2000 } };
    if (nome === 'saude.jejum.ver') return { ok: true, text: 'Jejum em curso há 14 h.', data: { activo: true, disponivel: true, horas: 14.2, metaHoras: 16 } };
    if (nome === 'agenda.eventos.listar') return { ok: true, text: '2 eventos hoje.', data: { eventos: [{ titulo: 'Judo', inicio: new Date(em(29, 18, 30)).toISOString() }, { titulo: 'Feriado', todoODia: true }], periodo: args.periodo } };
    if (nome === 'fdaie.tarefas') return { ok: true, text: 'Tarefas por fazer: 1. Ligar ao banco; 2. Comprar pão.', data: undefined };
    if (nome === 'musica.leitor.ver') return { ok: true, text: 'A tocar: Kizomba, Artista.', data: { aTocar: true, titulo: 'Kizomba', detalhe: 'Artista' } };
    return { ok: false, text: 'Não consegui ler.' };
  });
  return { lerMetrica, correrLeitura, agora: () => AGORA, ...over };
}

describe('leitura das fontes', () => {
  test('cada fonte lê-se uma vez, mesmo usada por várias peças', async () => {
    const r = comporPorRegras('jejum e água lado a lado', catTeste());
    const d = deps();
    const l = await lerFontes(r.espec!, d);
    const nomes = (d.correrLeitura as jest.Mock).mock.calls.map((c: unknown[]) => c[0]).sort();
    expect(nomes).toEqual(['saude.agua.ver', 'saude.jejum.ver']);
    expect(Object.keys(l).sort()).toEqual(fontesDe(r.espec!).map(chaveFonte).sort());
  });

  test('chaves distinguem argumentos, sem depender da ordem', () => {
    expect(chaveFonte({ k: 'ferramenta', nome: 'a', args: { x: 1, y: 2 } })).toBe(chaveFonte({ k: 'ferramenta', nome: 'a', args: { y: 2, x: 1 } }));
    expect(chaveFonte({ k: 'ferramenta', nome: 'a', args: { x: 1 } })).not.toBe(chaveFonte({ k: 'ferramenta', nome: 'a', args: { x: 2 } }));
  });

  test('falhas nunca lançam erro', async () => {
    const e: Espec = { v: 1, titulo: 't', tamanho: { w: 2, h: 1 }, raiz: { t: 'linha', filhos: [{ t: 'numero', fonte: { k: 'metrica', id: 'saude.passos' } }, { t: 'texto', fonte: { k: 'ferramenta', nome: 'x' } }] } };
    const l = await lerFontes(e, deps({ lerMetrica: async () => { throw new Error('x'); }, correrLeitura: async () => { throw new Error('y'); } }));
    expect(l['m:saude.passos']).toEqual({ k: 'metrica', pontos: [] });
    expect(Object.values(l).find((x) => x.k === 'ferramenta')).toMatchObject({ ok: false });
  });

  test('histórico pedido conforme a peça (barras de 14 dias leem 14)', async () => {
    const e: Espec = { v: 1, titulo: 't', tamanho: { w: 2, h: 1 }, raiz: { t: 'linha', filhos: [{ t: 'barras', fonte: { k: 'metrica', id: 'saude.agua.ml' }, dias: 14 }, { t: 'numero', fonte: { k: 'metrica', id: 'saude.agua.ml' } }] } };
    const d = deps();
    await lerFontes(e, d);
    expect(d.lerMetrica).toHaveBeenCalledWith('saude.agua.ml', 14);
  });
});

describe('métricas: agregação por dia local', () => {
  const pts = [{ t: em(27, 10), v: 500 }, { t: em(28, 9), v: 250 }, { t: em(28, 15), v: 750 }, { t: em(29, 8), v: 250 }, { t: em(29, 9), v: 500 }];
  test('soma de hoje, último valor e média dos dias com dados', () => {
    expect(numeroDaMetrica(pts, AGORA, 'hoje', 'sum')).toBe(750);
    expect(numeroDaMetrica(pts, AGORA, 'ultimo', 'sum')).toBe(500);
    expect(numeroDaMetrica(pts, AGORA, 'media7', 'sum')).toBeCloseTo((500 + 1000 + 750) / 3);
    expect(numeroDaMetrica([], AGORA)).toBeNull();
    expect(numeroDaMetrica([{ t: em(27, 10), v: 1 }], AGORA, 'hoje', 'sum')).toBe(0);
    expect(numeroDaMetrica([{ t: em(27, 10), v: 80 }], AGORA, 'hoje', 'last')).toBeNull();
  });
  test('série por dia, mais antiga primeiro, dias sem dados a zero', () => {
    expect(porDia(pts, AGORA, 4)).toEqual([0, 500, 1000, 750]);
    expect(porDia(pts, AGORA, 3, 'max')).toEqual([500, 750, 500]);
    expect(porDia(pts, AGORA, 3, 'last')).toEqual([500, 750, 500]);
  });
});

describe('resolver o que cada peça mostra', () => {
  const ler = (e: No) => lerFontes({ raiz: e }, deps());
  test('número de métrica com unidade', async () => {
    const n: No = { t: 'numero', fonte: { k: 'metrica', id: 'saude.agua.ml' }, rotulo: 'Água' };
    const v = resolver(n, await ler(n), AGORA, info);
    expect(v).toEqual({ k: 'numero', valor: 750, texto: '750', unidade: 'ml' });
    expect(rotuloAcessivel(n, v)).toBe('Água 750 ml');
  });
  test('anel com meta do próprio resultado', async () => {
    const n: No = { t: 'anel', fonte: { k: 'ferramenta', nome: 'saude.jejum.ver', campo: 'horas' }, metaCampo: 'metaHoras', rotulo: 'Jejum', unidade: 'h' };
    const v = resolver(n, await ler(n), AGORA, info);
    expect(v).toMatchObject({ k: 'progresso', valor: 14.2, meta: 16, texto: '14', unidade: 'h' });
    expect((v as any).fraccao).toBeCloseTo(14.2 / 16);
    expect(rotuloAcessivel(n, v)).toBe('Jejum 14 de 16 h, 89 por cento');
  });
  test('anel com meta fixa nunca passa de 100%', async () => {
    const n: No = { t: 'anel', fonte: { k: 'metrica', id: 'saude.agua.ml' }, meta: 500 };
    expect(resolver(n, await ler(n), AGORA, info)).toMatchObject({ k: 'progresso', fraccao: 1 });
  });
  test('lista de eventos com hora e todo o dia', async () => {
    const n: No = { t: 'lista', fonte: { k: 'ferramenta', nome: 'agenda.eventos.listar', args: { periodo: 'hoje' }, campo: 'eventos' }, max: 3 };
    const v = resolver(n, await ler(n), AGORA, info);
    expect(v).toEqual({ k: 'itens', itens: [{ titulo: 'Judo', detalhe: '18:30' }, { titulo: 'Feriado', detalhe: 'todo o dia' }], vazio: '2 eventos hoje.' });
  });
  test('lista sem dados estruturados lê o texto', async () => {
    const n: No = { t: 'lista', fonte: { k: 'ferramenta', nome: 'fdaie.tarefas', campo: '' }, max: 5 };
    expect((resolver(n, await ler(n), AGORA, info) as any).itens).toEqual([{ titulo: 'Ligar ao banco' }, { titulo: 'Comprar pão' }]);
    expect(itensDe(['a', 'b', 'c'], '', 2)).toEqual([{ titulo: 'a' }, { titulo: 'b' }]);
    expect(itensDe({ x: [{ nome: 'n', hora: '09:00' }, 3, {}] }, '', 5, 'x')).toEqual([{ titulo: 'n', detalhe: '09:00' }]);
  });
  test('interruptor lê o estado; indisponível quando a app o diz', async () => {
    const n: No = { t: 'interruptor', rotulo: 'Em jejum', fonte: { k: 'ferramenta', nome: 'saude.jejum.ver', campo: 'activo' }, ligar: { ferramenta: 'a' }, desligar: { ferramenta: 'b' } };
    expect(resolver(n, await ler(n), AGORA, info)).toMatchObject({ k: 'estado', ligado: true, disponivel: true });
    const l = { [chaveFonte((n as any).fonte)]: { k: 'ferramenta' as const, ok: true, texto: 'O Jejum está desligado para si.', data: { activo: false, disponivel: false } } };
    expect(resolver(n, l, AGORA, info)).toMatchObject({ ligado: false, disponivel: false, texto: 'O Jejum está desligado para si.' });
  });
  test('texto da música junta título e detalhe; ferramenta em falha mostra o seu texto', async () => {
    const n: No = { t: 'texto', fonte: { k: 'ferramenta', nome: 'musica.leitor.ver' } };
    expect(resolver(n, await ler(n), AGORA, info)).toEqual({ k: 'texto', texto: 'Kizomba, Artista' });
    const m: No = { t: 'numero', fonte: { k: 'ferramenta', nome: 'desconhecida' } };
    expect(resolver(m, await ler(m), AGORA, info)).toMatchObject({ k: 'numero', valor: null, texto: 'Indisponível' });
  });
  test('hora e data em português', async () => {
    const n: No = { t: 'numero', fonte: { k: 'hora' } };
    expect(resolver(n, await ler(n), AGORA, info)).toEqual({ k: 'texto', texto: '09:30' });
    expect(textoHora(em(29, 7, 5))).toBe('07:05');
    expect(textoData(AGORA)).toBe('terça, 29 de dezembro');
  });
  test('barras devolvem a série dos últimos dias', async () => {
    const n: No = { t: 'barras', fonte: { k: 'metrica', id: 'saude.agua.ml' }, dias: 7 };
    const v = resolver(n, await ler(n), AGORA, info) as any;
    expect(v.k).toBe('serie');
    expect(v.valores).toHaveLength(7);
    expect(v.valores.slice(-3)).toEqual([500, 1000, 750]);
    expect(rotuloAcessivel(n, v)).toBe('últimos 7 dias, hoje 750');
  });
});

describe('formatos e actualização', () => {
  test('números em português', () => {
    expect(formatarNumero(1234567)).toBe('1 234 567');
    expect(formatarNumero(3.25, 1)).toBe('3,3');
    expect(formatarNumero(-12.5, 1)).toBe('-12,5');
    expect(formatarNumero(150.6, 1)).toBe('151');
  });
  test('campos com caminho', () => {
    expect(valorDe({ a: { b: 2 } }, 'a.b')).toBe(2);
    expect(valorDe({ a: 1 }, 'a.b')).toBeUndefined();
    expect(valorDe(5, '')).toBe(5);
  });
  test('relógio ao minuto só com hora, data ou temporizador; dados de 5 em 5 minutos', () => {
    expect(intervaloDe({ raiz: { t: 'numero', fonte: { k: 'hora' } } })).toEqual({ tique: 60000, dados: null });
    expect(intervaloDe({ raiz: { t: 'numero', fonte: { k: 'metrica', id: 'x' } } })).toEqual({ tique: null, dados: 300000 });
    expect(intervaloDe({ raiz: { t: 'temporizador', minutos: 5 } }).tique).toBe(60000);
  });
});
