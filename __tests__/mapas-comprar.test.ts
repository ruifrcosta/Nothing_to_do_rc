// Mapas 2.1, Procurar para comprar (packages/services/mapas): intenção em português, dicionário, horários,
// preços (os mesmos vectores de py/mapas/testes/test_precos.py), ordenação por valor, listas dos comerciantes,
// Open Prices e o modelo dos imóveis.
import V from '../packages/services/mapas/precos-vectores.json';
import { CATEGORIAS, PRODUTOS, categoriaDeTags, categoriasPara, perguntaCategorias, produto } from '../packages/services/mapas/produtos';
import { edicao, fmtKz, fmtQuantidade, lerIntencao, resumoIntencao, validarSugestao } from '../packages/services/mapas/procurarCompra';
import { descreverHorario, estadoAgora, estadoEm, fraseHorario, lerHorario } from '../packages/services/mapas/horario';
import {
  agregar, arred, custoTotal, fmtFrescura, fmtIntervalo, fmtPino, foraDoComum, lerOpenPrices, mad, mediana, ordenar, porLugar, precoDaLista,
  precoPorBase, semAtipicos, validarLista, validarRelato, type Oferta, type RelatoPreco, type Unidade,
} from '../packages/services/mapas/precos';
import { denunciar, estadoActual, filtrar, posicaoPublica, renovar, validarAnuncio, type Anuncio } from '../packages/services/mapas/imoveis';

const IDS = PRODUTOS.map((p) => p.id);

describe('Comprar: dicionário', () => {
  it('ids únicos, categorias existentes e sinónimos sem repetidos entre produtos', () => {
    expect(new Set(IDS).size).toBe(IDS.length);
    expect(new Set(CATEGORIAS.map((c) => c.id)).size).toBe(CATEGORIAS.length);
    for (const p of PRODUTOS) {
      expect(p.onde.length).toBeGreaterThan(0);
      for (const c of p.onde) expect([p.id, CATEGORIAS.some((x) => x.id === c)]).toEqual([p.id, true]);
    }
  });
  it('nomes angolanos e locais', () => {
    for (const [frase, id] of [['fuba', 'fuba'], ['kizaka', 'kizaka'], ['gindungo', 'gindungo'], ['peixe seco', 'peixe-seco'], ['gás butano', 'gas-butano'], ['saldo unitel', 'saldo'], ['ginguba', 'ginguba'], ['múcua', 'fruta'], ['jimboa', 'verduras'], ['dendém', 'oleo-palma'], ['óleo', 'oleo'], ['açúcar', 'acucar']] as const) {
      expect([frase, lerIntencao(frase).produto?.id]).toEqual([frase, id]);
    }
  });
  it('categoria pelas etiquetas do OpenStreetMap e pergunta do Overpass', () => {
    expect(categoriaDeTags({ shop: 'butcher' })?.id).toBe('talho');
    expect(categoriaDeTags({ amenity: 'marketplace' })?.id).toBe('mercado');
    expect(categoriaDeTags({ amenity: 'police' })?.grupo).toBe('seguranca');
    expect(categoriaDeTags({ highway: 'primary' })).toBeNull();
    const q = perguntaCategorias(categoriasPara(produto('carne')!.onde), -8.8383, 13.2344, 3000);
    expect(q).toContain('["shop"="butcher"](around:3000,-8.83830,13.23440)');
    expect(q).toContain('["amenity"="marketplace"]');
    expect(q).toMatch(/^\[out:json\]\[timeout:25\];\(.*\);out center 80;$/);
    expect(perguntaCategorias(categoriasPara(['mercearia']), 0, 0, 100)).toContain('~"^(convenience|general|kiosk)$"');
  });
});

describe('Comprar: intenção', () => {
  it('quero comprar carne', () => {
    const i = lerIntencao('Quero comprar carne');
    expect(i.tipo).toBe('produto');
    expect(i.produto?.id).toBe('carne');
    expect(i.comprar).toBe(true);
    expect(i.categorias.slice(0, 2)).toEqual(['talho', 'supermercado']);
    expect(i.resto).toBe('');
  });
  it('onde há pão barato', () => {
    const i = lerIntencao('onde há pão barato?');
    expect([i.produto?.id, i.restricoes.barato, i.restricoes.abertoAgora]).toEqual(['pao', true, false]);
    expect(i.categorias[0]).toBe('padaria');
  });
  it('farmácia aberta agora e cabeleireiro perto são lugares', () => {
    const f = lerIntencao('farmácia aberta agora');
    expect([f.tipo, f.lugar, f.restricoes.abertoAgora]).toEqual(['lugar', 'farmacia', true]);
    const c = lerIntencao('cabeleireiro perto');
    expect([c.tipo, c.lugar, c.restricoes.perto]).toEqual(['lugar', 'cabeleireiro', true]);
    expect(lerIntencao('multicaixa').categorias).toEqual(['multicaixa']);
  });
  it('quantidades e unidades', () => {
    expect(lerIntencao('arroz 25 kg').quantidade).toEqual({ valor: 25, unidade: 'kg' });
    expect(lerIntencao('arroz 25kg').quantidade).toEqual({ valor: 25, unidade: 'kg' });
    expect(lerIntencao('meio quilo de carne moída').quantidade).toEqual({ valor: 0.5, unidade: 'kg' });
    expect(lerIntencao('1,5 litros de óleo').quantidade).toEqual({ valor: 1.5, unidade: 'l' });
    expect(lerIntencao('uma dúzia de ovos').quantidade).toEqual({ valor: 12, unidade: 'un' });
    expect(lerIntencao('uma grade de cuca').quantidade).toEqual({ valor: 24, unidade: 'un' });
    expect(lerIntencao('um saco de arroz').quantidade).toEqual({ valor: 25, unidade: 'kg' });
    expect(lerIntencao('3 pães').quantidade).toEqual({ valor: 3, unidade: 'un' });
    expect(lerIntencao('gasolina').quantidade).toBeNull();
  });
  it('preço máximo e entrega', () => {
    const i = lerIntencao('botija de gás até 12 mil kz com entrega');
    expect([i.produto?.id, i.precoMax, i.restricoes.entrega]).toEqual(['gas-butano', 12000, true]);
    expect(lerIntencao('frango no máximo 3.500 kz').precoMax).toBe(3500);
    expect(lerIntencao('arroz até 25 kg').precoMax).toBeNull();
  });
  it('vários produtos, erros de uma letra e plurais', () => {
    const i = lerIntencao('preciso de arroz e feijão');
    expect([i.produto?.id, i.outros.map((p) => p.id)]).toEqual(['arroz', ['feijao']]);
    expect(lerIntencao('carnne').produto?.id).toBe('carne');
    expect(lerIntencao('tomates').produto?.id).toBe('tomate');
    expect(edicao('farmacai', 'farmacia')).toBe(1);
    expect(edicao('abc', 'xyz', 1)).toBe(2);
  });
  it('produto numa loja: a loja manda nas categorias', () => {
    const i = lerIntencao('carne no shoprite');
    expect([i.produto?.id, i.lugar, i.categorias]).toEqual(['carne', 'supermercado', ['supermercado']]);
  });
  it('frases desconhecidas ficam para a pesquisa normal e o modelo só ajuda se bater com o dicionário', () => {
    const i = lerIntencao('Rua Rainha Ginga 24');
    expect(i.tipo).toBe('desconhecido');
    expect(validarSugestao(i, { produto: 'unicórnio', categoria: null })).toBeNull();
    expect(validarSugestao(i, { produto: null, categoria: 'inventada' })).toBeNull();
    expect(validarSugestao(lerIntencao('xpto'), { produto: 'Carne', categoria: null })?.produto?.id).toBe('carne');
    expect(validarSugestao(lerIntencao('xpto'), { produto: null, categoria: 'praia' })?.categorias).toEqual(['praia']);
  });
  it('resumos e kwanzas', () => {
    expect(resumoIntencao(lerIntencao('arroz 25 kg barato aberto agora'))).toBe('Arroz, 25 kg, mais barato, aberto agora');
    expect(fmtQuantidade({ valor: 1.5, unidade: 'l' })).toBe('1,5 l');
    expect(fmtKz(1234567)).toBe('1 234 567 Kz');
    expect(fmtKz(880.5, 2)).toBe('880,50 Kz');
  });
});

describe('Comprar: horário do OpenStreetMap', () => {
  // Segunda 0 a domingo 6; minutos desde a meia-noite.
  it('formas comuns', () => {
    const s = lerHorario('Mo-Fr 08:00-18:00; Sa 08:00-13:00; Su off')!;
    expect(s[0]).toEqual([[480, 1080]]);
    expect(s[5]).toEqual([[480, 780]]);
    expect(s[6]).toEqual([]);
    expect(lerHorario('Mo,We,Fr 09:00-12:00,14:00-17:00')![2]).toEqual([[540, 720], [840, 1020]]);
    expect(lerHorario('08:00-20:00')![3]).toEqual([[480, 1200]]);
    expect(lerHorario('Mo-Sa 08:00-20:00, Su 09:00-13:00')![6]).toEqual([[540, 780]]);
    expect(lerHorario('Mo-Su 08:00-20:00; Su 10:00-14:00')![6]).toEqual([[600, 840]]);
    expect(lerHorario('Mo-Fr 08:00-17:00; PH off')![0]).toEqual([[480, 1020]]);
  });
  it('desconhecido em vez de adivinhar', () => {
    for (const t of ['', 'sunrise-sunset', 'Jan-Mar Mo 10:00-12:00', 'por marcação', 'Mo-Fr 8h-17h']) expect([t, lerHorario(t)]).toEqual([t, null]);
    expect(estadoAgora('seg a sex').estado).toBe('desconhecido');
  });
  it('aberto, fechado e a próxima mudança', () => {
    const s = lerHorario('Mo-Fr 08:00-18:00; Sa 08:00-13:00')!;
    expect(estadoEm(s, 0, 600)).toEqual({ estado: 'aberto', fechaEm: 480, sempre: false });
    expect(estadoEm(s, 0, 1100)).toEqual({ estado: 'fechado', abreEm: 1440 + 480 - 1100 });
    expect(estadoEm(s, 5, 800)).toEqual({ estado: 'fechado', abreEm: 1440 - 800 + 1440 + 480 });
    expect(estadoEm(lerHorario('24/7')!, 3, 3)).toEqual({ estado: 'aberto', fechaEm: null, sempre: true });
  });
  it('passa a meia-noite, também de domingo para segunda', () => {
    const s = lerHorario('Mo-Su 18:00-02:00')!;
    expect(estadoEm(s, 1, 60)).toEqual({ estado: 'aberto', fechaEm: 60, sempre: false });
    expect(estadoEm(s, 0, 30)).toEqual({ estado: 'aberto', fechaEm: 90, sempre: false });
    expect(estadoEm(s, 2, 600)).toEqual({ estado: 'fechado', abreEm: 480 });
  });
  it('descrição em português', () => {
    expect(descreverHorario('Mo-Sa 07:00-19:00; Su off')).toBe('seg a sáb, 07:00 às 19:00; dom, fechado');
    expect(descreverHorario('Mo,We,Fr 09:00-12:00,14:00-17:00')).toBe('seg,qua,sex, 09:00 às 12:00,14:00 às 17:00');
    expect(descreverHorario('24/7')).toBe('Aberto 24 horas');
    expect(descreverHorario('')).toBe('');
  });
  it('frases', () => {
    const segunda10 = new Date(2027, 0, 4, 10, 0);
    const segunda19 = new Date(2027, 0, 4, 19, 0);
    const sabado14 = new Date(2027, 0, 9, 14, 0);
    const h = 'Mo-Fr 08:00-18:00; Sa 08:00-13:00';
    expect(fraseHorario(estadoAgora(h, segunda10), segunda10)).toBe('Aberto até às 18:00');
    expect(fraseHorario(estadoAgora(h, segunda19), segunda19)).toBe('Fechado, abre amanhã às 08:00');
    expect(fraseHorario(estadoAgora(h, sabado14), sabado14)).toBe('Fechado, abre segunda às 08:00');
    expect(fraseHorario(estadoAgora('Mo-Su 08:00-10:15', segunda10), segunda10)).toBe('Aberto, fecha dentro de 15 min');
    expect(fraseHorario(estadoAgora('24/7', segunda10), segunda10)).toBe('Aberto 24 horas');
  });
});

describe('Comprar: preços iguais ao Python', () => {
  const rel = V.relatos as RelatoPreco[];
  it('arredondamento, normalização, mediana e MAD', () => {
    for (const a of V.arred) expect([a.x, arred(a.x, a.c)]).toEqual([a.x, a.r]);
    for (const p of V.porBase) expect(precoPorBase(p.p, p.q, p.u as Unidade)).toEqual(p.r);
    for (const m of V.mediana) { expect(mediana(m.xs)).toBe(m.m); expect(mad(m.xs)).toBe(m.mad); }
    for (const a of V.atipicos) expect(semAtipicos(a.xs)).toEqual({ mantidos: a.mantidos, rejeitados: a.rejeitados });
  });
  it('agregação por lugar, recentes, antigos, comerciante e futuro de fora', () => {
    expect(Object.fromEntries(porLugar(rel, 'carne', V.agora))).toEqual(V.porLugar);
    expect(agregar(rel.filter((r) => r.produto === 'arroz'), V.agora)).toEqual(V.arroz);
    expect(agregar(rel.filter((r) => r.lugar === 'w2'), V.agora, 3)).toEqual(V.minRelatores);
  });
  it('custo total e ordenação', () => {
    const ofertas = V.ofertas as Oferta[];
    for (const o of ofertas) expect([o.id, custoTotal(o, V.custos)]).toEqual([o.id, (V.custoTotal as Record<string, number | null>)[o.id]]);
    for (const m of ['barato', 'perto', 'valor'] as const) expect(ordenar(ofertas, m, V.custos).map((o) => o.id)).toEqual((V.ordem as Record<string, string[]>)[m]);
  });
  it('texto dos preços', () => {
    const a = (V.porLugar as any).n1;
    expect(fmtIntervalo(a)).toBe('2 500 a 3 200 Kz/kg');
    expect(fmtIntervalo({ min: 150, max: 150, base: 'un' })).toBe('150 Kz/unidade');
    expect(fmtPino(a)).toBe('2 500 a 3 200 Kz');
    expect(fmtFrescura(a, V.agora)).toBe('Há 2 dias, 5 relatos de 4 pessoas');
    expect(fmtFrescura((V.porLugar as any).w2, V.agora)).toBe('Há 45 dias, 2 relatos de 2 pessoas, antigo');
  });
  it('validação de um relato e valores fora do comum', () => {
    const base: Partial<RelatoPreco> = { produto: 'carne', preco: 2500, quantidade: 1, unidade: 'kg', lugar: 'n1', lat: -8.9, lon: 13.2, data: V.agora };
    expect(validarRelato(base, V.agora, IDS)).toEqual([]);
    expect(validarRelato({ ...base, produto: 'unicórnio', preco: -1 }, V.agora, IDS)).toHaveLength(2);
    expect(validarRelato({ ...base, data: V.agora + 86_400_000 }, V.agora, IDS)).toEqual(['A data não pode ser no futuro.']);
    expect(validarRelato({ ...base, data: V.agora - 200 * 86_400_000 }, V.agora, IDS)).toEqual(['Só se aceitam preços dos últimos 6 meses.']);
    const zona = (V.porLugar as any).n1;
    expect(foraDoComum(25000, zona)).toBe(true);
    expect(foraDoComum(3000, zona)).toBe(false);
    expect(foraDoComum(25000, null)).toBe(false);
  });
});

describe('Comprar: listas dos comerciantes e Open Prices', () => {
  const lista = {
    versao: 1, moeda: 'AOA', actualizado: '2027-01-01', validade: '2027-01-08',
    comerciante: { nome: ' Talho Exemplo ', osm: 'n123', lat: -8.9, lon: 13.2 },
    itens: [
      { produto: 'carne', nome: 'Carne de vaca para guisar', preco: 2600, quantidade: 1, unidade: 'kg' },
      { produto: 'carne', nome: 'Bife do lombo', preco: 2400, quantidade: 500, unidade: 'g', promocao: true },
      { produto: 'frango', nome: 'Frango inteiro', preco: 3000, quantidade: 1.5, unidade: 'kg', stock: 'esgotado' },
    ],
  };
  it('valida e lê o melhor preço por produto', () => {
    const r = validarLista(lista, IDS);
    expect(r.erros).toEqual([]);
    expect(r.lista!.comerciante.nome).toBe('Talho Exemplo');
    expect(precoDaLista(r.lista!, 'carne', '2027-01-02')).toEqual({ valor: 2600, base: 'kg', nome: 'Carne de vaca para guisar', promocao: false, esgotado: false });
    expect(precoDaLista(r.lista!, 'frango', '2027-01-02')?.esgotado).toBe(true);
    expect(precoDaLista(r.lista!, 'carne', '2027-02-01')).toBeNull();
  });
  it('recusa listas mal formadas', () => {
    expect(validarLista(null, IDS).erros).toEqual(['A lista não é um objecto JSON.']);
    const m = validarLista({ ...lista, moeda: 'USD', itens: [{ produto: 'carne', nome: '', preco: 0, quantidade: 1, unidade: 'kg' }] }, IDS);
    expect(m.lista).toBeNull();
    expect(m.erros).toEqual(['moeda tem de ser AOA (kwanzas).', 'itens[0] inválido.']);
  });
  it('Open Prices: só kwanzas com data e posição', () => {
    const r = lerOpenPrices({ items: [
      { id: 1, price: 1200, currency: 'AOA', date: '2026-12-20', location_osm_id: 55, location_osm_type: 'NODE', location: { osm_name: 'Loja', osm_lat: -8.9, osm_lon: 13.2 } },
      { id: 2, price: 3, currency: 'EUR', date: '2026-12-20', location: { osm_lat: 1, osm_lon: 1 } },
      { id: 3, price: 900, currency: 'AOA', date: 'x', location: { osm_lat: 1, osm_lon: 1 } },
    ] }, 'leite', '5601234567890');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ lugar: 'n55', preco: 1200, unidade: 'un', fonte: 'openprices', codigoBarras: '5601234567890' });
    expect(lerOpenPrices(null, 'leite', '1')).toEqual([]);
  });
});

describe('Comprar: imóveis (protótipo local)', () => {
  const agora = Date.UTC(2027, 0, 1);
  const a: Anuncio = {
    id: 'i1', negocio: 'arrendamento', imovel: 'apartamento', titulo: 'T2 no Kilamba, bloco Q', preco: 250000, porMes: true, quartos: 2,
    bairro: 'Kilamba', municipio: 'Belas', lat: -8.99123, lon: 13.26789, pontoExacto: false, descricao: '', fotos: [],
    consentimento: { proprietario: true, autorizacao: false, data: agora }, estado: 'publicado', denuncias: [], criado: agora, expira: agora + 60 * 86_400_000,
  };
  it('validação pede consentimento do proprietário', () => {
    expect(validarAnuncio(a)).toEqual([]);
    expect(validarAnuncio({ ...a, consentimento: null })).toContain('Só o proprietário, ou quem tem autorização escrita dele, pode anunciar.');
  });
  it('posição pública arredondada', () => {
    expect(posicaoPublica(a)).toEqual({ lat: -8.991, lon: 13.268 });
    expect(posicaoPublica({ ...a, pontoExacto: true })).toEqual({ lat: -8.99123, lon: 13.26789 });
  });
  it('denúncias de pessoas diferentes escondem; expira e renova', () => {
    let b = a;
    for (const p of ['x', 'x', 'y']) b = denunciar(b, p, 'fraude', agora);
    expect(b.denuncias).toHaveLength(2);
    expect(estadoActual(b, agora)).toBe('publicado');
    b = denunciar(b, 'z', 'nao_existe', agora);
    expect(estadoActual(b, agora)).toBe('oculto');
    expect(estadoActual(a, a.expira + 1)).toBe('expirado');
    expect(renovar({ ...a, estado: 'expirado' }, agora).estado).toBe('em_revisao');
    expect(filtrar([a, { ...a, id: 'i2', preco: 100000, estado: 'rascunho' }, b], { negocio: 'arrendamento', quartosMin: 2 }, agora).map((x) => x.id)).toEqual(['i1']);
  });
});

describe('Comprar: lista de ofertas', () => {
  const { montar, quantidadeBase } = require('../packages/services/mapas/ofertas') as typeof import('../packages/services/mapas/ofertas');
  const agora = V.agora;
  const segunda10 = new Date(2027, 0, 4, 10, 0);
  const me = { lat: -8.9, lon: 13.2 };
  const L = (id: string, dLat: number, h?: string, extra: Record<string, string> = {}) => ({ id, lat: -8.9 + dLat, lon: 13.2, tags: { ...(h ? { opening_hours: h } : {}), ...extra } });
  const lugares = [L('n1', 0.02, 'Mo-Sa 08:00-18:00'), L('w2', 0.005, 'Mo-Fr 14:00-18:00'), L('n3', 0.01), L('n4', 0.002, undefined, { delivery: 'yes' })];
  const rel = V.relatos as RelatoPreco[];
  it('quantidade na base do preço', () => {
    expect(quantidadeBase({ valor: 500, unidade: 'g' }, 'kg')).toBe(0.5);
    expect(quantidadeBase({ valor: 2, unidade: 'l' }, 'kg')).toBe(1);
    expect(quantidadeBase(null, 'un')).toBe(1);
  });
  it('junta preços do telefone, horário, entregas e ordena por valor', () => {
    const r = montar(lugares, { perto: me, intencao: lerIntencao('quero comprar 2 kg de carne'), relatos: rel, remotos: new Map(), agora, quando: segunda10, custoKm: 100, ordem: 'valor' });
    expect(r.linhas.map((l) => l.lugar.id)).toEqual(['n3', 'n1', 'w2', 'n4']);
    const n1 = r.linhas.find((l) => l.lugar.id === 'n1')!;
    expect([n1.preco?.mediana, n1.precoLocal, n1.horario.estado]).toEqual([2700, true, 'aberto']);
    expect(n1.custo).toBe(Math.round(2700 * 2 + 2 * (n1.distM / 1000) * 100));
    expect(r.linhas.find((l) => l.lugar.id === 'n4')!.entrega).toBe(true);
    expect(r.semHorario).toBe(2);
    expect(r.zona).toEqual({ min: 1450, max: 3200, base: 'kg', lojas: 2 });
  });
  it('aberto agora tira os fechados; o preço do servidor manda no do telefone; preço máximo', () => {
    const remoto = { base: 'kg' as const, n: 9, relatores: 7, min: 2000, max: 2400, mediana: 2200, recente: agora, antigo: false, rejeitados: 0 };
    const r = montar(lugares, { perto: me, intencao: lerIntencao('carne aberto agora'), relatos: rel, remotos: new Map([['n1', remoto]]), agora, quando: segunda10, custoKm: 100, ordem: 'barato' });
    expect(r.fechados).toBe(1);
    expect(r.linhas.map((l) => l.horario.estado).indexOf('desconhecido')).toBeGreaterThan(r.linhas.map((l) => l.horario.estado).lastIndexOf('aberto'));
    expect(r.linhas.find((l) => l.lugar.id === 'n1')!.preco).toEqual(remoto);
    const caro = montar(lugares, { perto: me, intencao: lerIntencao('carne até 2000 kz'), relatos: rel, remotos: new Map(), agora, quando: segunda10, custoKm: 100, ordem: 'barato' });
    expect(caro.acimaDoLimite).toBe(2);
    expect(caro.linhas.map((l) => l.lugar.id)).toEqual(['n3', 'n4']);
  });
  it('tempo de carro do motor de rotas quando existe', () => {
    const r = montar(lugares, { perto: me, intencao: lerIntencao('farmácia'), relatos: [], remotos: new Map(), minutos: new Map([['n1', 7]]), agora, quando: segunda10, custoKm: 100, ordem: 'perto' });
    expect(r.linhas.map((l) => l.lugar.id)).toEqual(['n4', 'w2', 'n3', 'n1']);
    expect(r.linhas[3]).toMatchObject({ minutos: 7, minutosDaRota: true, preco: null });
  });
});
