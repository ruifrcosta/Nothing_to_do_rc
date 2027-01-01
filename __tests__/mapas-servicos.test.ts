// Mapas 2.0 (packages/services/mapas): lógica pura no telefone. Os vectores vêm de py/mapas (mesmo resultado nos dois
// lados): grafo construído do mesmo extracto, caminhos, ordem das paragens, polilinhas, limites, hash e agregação.
import V from '../packages/services/mapas/vectores.json';
import { codificarPolilinha, descodificarPolilinha, destino, difRumo, fmtDistancia, fmtEscala, haversineM, metrosPorPixel, mosaicosNaCaixa, projectar, rumo, type Par } from '../packages/services/mapas/geo';
import { aEstrela, aEstrelaBidireccional, construirGrafo, dijkstra, indiceEspacial, type GrafoJson } from '../packages/services/mapas/grafo';
import { grafoDeElementos, perguntaGrafo } from '../packages/services/mapas/grafoOsm';
import { custoRota, doisOpt, matrizHaversine, optimizarParagens } from '../packages/services/mapas/tsp';
import { classeDeHighway, etaDeDuracao, etaPorTrocos, fmtHora, horaSemana, lerPerfil, perfilPorOmissao, type Classe } from '../packages/services/mapas/eta';
import { excesso, lerMaxspeed, limiteDaVia } from '../packages/services/mapas/velocidade';
import { etiquetar, excluirOsrm, lerOsrm, lerValhalla, pedidoValhalla, semRepetidas, urlOsrm, urlTabelaOsrm, type Rota } from '../packages/services/mapas/rotas';
import { acumulados, chegou, deveRecalcular, falarDistancia, fraseVoz, instrucao, limiaresAviso, mensagemChegada, posicoesManobras, progresso, setaFaixa } from '../packages/services/mapas/navegacao';
import { chaveRota, cobre, estimar, fmtBytes, guardarRota, LIMITE_BYTES, LIMITE_MOSAICOS, linhaTms, mosaicosDaParte, niveisPorOmissao, planear, ZONAS, MAX_ROTAS_GUARDADAS, type PacoteGuardado } from '../packages/services/mapas/offline';
import { criarIndice, perguntaOverpass, pertoLocal, procurarLocal } from '../packages/services/mapas/pesquisaLocal';
import { activo, agregar, amostrasDaViagem, baralhar, fnv1a, idTroco, K_ANONIMATO, novoRelato, relatosNaRota, TIPOS_RELATO, votar } from '../packages/services/mapas/multidao';
import { detalhe, FONTES_SATELITE, SATELITE_EOX, VECTOR, ZOOM_MAX, atribuicoes } from '../packages/services/mapas/fontes';
import { camadasDe, estiloMarca, misturar } from '../packages/services/mapas/estilo';
import { lerParagens, minutosAPe, perguntaParagens } from '../packages/services/mapas/transportes';

const amostra = require('../py/mapas/dados/amostra_overpass.json');

describe('Mapas: geometria', () => {
  it('haversine igual ao Python', () => {
    for (const h of V.haversine) expect(haversineM({ lat: h.a[0], lon: h.a[1] }, { lat: h.b[0], lon: h.b[1] })).toBeCloseTo(h.m, 1);
  });
  it('polilinha: exemplo da Google e os vectores do Python', () => {
    expect(codificarPolilinha([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]])).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(descodificarPolilinha('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
    expect(codificarPolilinha(V.polilinha.pontos as Par[], 5)).toBe(V.polilinha.p5);
    expect(codificarPolilinha(V.polilinha.pontos as Par[], 6)).toBe(V.polilinha.p6);
    const d6 = descodificarPolilinha(V.polilinha.p6, 6);
    d6.forEach((p, i) => { expect(p[0]).toBeCloseTo(V.polilinha.pontos[i][0], 6); expect(p[1]).toBeCloseTo(V.polilinha.pontos[i][1], 6); });
    expect(descodificarPolilinha('')).toEqual([]);
    expect(descodificarPolilinha('_p~iF~ps|U_ul')).toEqual([[38.5, -120.2]]);
  });
  it('rumo, destino e projecção na linha', () => {
    const a = { lat: -8.8, lon: 13.2 };
    expect(rumo(a, { lat: -8.7, lon: 13.2 })).toBeCloseTo(0, 5);
    expect(rumo(a, { lat: -8.8, lon: 13.3 })).toBeCloseTo(90, 0);
    expect(difRumo(350, 10)).toBe(20);
    const b = destino(a, 90, 1000);
    expect(haversineM(a, b)).toBeCloseTo(1000, 0);
    const linha: Par[] = [[-8.8, 13.2], [-8.8, 13.21]];
    const p = projectar({ lat: -8.8009, lon: 13.205 }, linha)!;
    expect(p.distM).toBeGreaterThan(90);
    expect(p.distM).toBeLessThan(110);
    expect(p.t).toBeCloseTo(0.5, 2);
    expect(projectar(a, [])).toBeNull();
  });
  it('mosaicos e escala', () => {
    expect(mosaicosNaCaixa([-180, -85, 180, 85], 0).total).toBe(1);
    expect(mosaicosNaCaixa([-180, -85, 180, 85], 2).total).toBe(16);
    expect(metrosPorPixel(0, 0)).toBeCloseTo(156543, -1);
    expect(metrosPorPixel(0, 24)).toBeLessThan(0.01);
    expect(fmtEscala(0.02)).toBe('1 px = 2 cm');
    expect(fmtEscala(2.34)).toBe('1 px = 2,3 m');
    expect(fmtDistancia(347)).toBe('350 m');
    expect(fmtDistancia(1234)).toBe('1,2 km');
    expect(fmtDistancia(23456)).toBe('23 km');
  });
});

describe('Mapas: grafo e rotas sem rede', () => {
  const j = grafoDeElementos(amostra.elements, 'carro');
  it('constrói do Overpass o mesmo grafo que o Python', () => {
    expect(j.nos).toEqual(V.grafoCarro.nos);
    expect(j.arestas).toEqual(V.grafoCarro.arestas);
    expect(j.vmaxKmh).toBe(V.grafoCarro.vmaxKmh);
    const pe = grafoDeElementos(amostra.elements, 'pe');
    expect(pe.nos.length).toBe(V.grafoPe.nos);
    expect(pe.arestas.length).toBe(V.grafoPe.arestas);
    expect(perguntaGrafo([13.2, -8.9, 13.3, -8.8])).toContain('(-8.9,13.2,-8.8,13.3)');
  });
  it('Dijkstra, A* e A* bidireccional dão os custos do Python (e da contracção)', () => {
    const g = construirGrafo(V.grafoCarro as GrafoJson);
    for (const c of V.caminhos) {
      const d = dijkstra(g, c.s, c.t), a = aEstrela(g, c.s, c.t), b = aEstrelaBidireccional(g, c.s, c.t);
      if (c.custo === null) { expect(d).toBeNull(); continue; }
      expect(d!.custo).toBeCloseTo(c.custo, 2);
      expect(a!.custo).toBeCloseTo(c.custo, 2);
      expect(b!.custo).toBeCloseTo(c.custo, 2);
      expect(c.ch).toBeCloseTo(c.custo, 2);
      expect(b!.nos[0]).toBe(c.s);
      expect(b!.nos[b!.nos.length - 1]).toBe(c.t);
    }
    const gp = construirGrafo(grafoDeElementos(amostra.elements, 'pe'));
    for (const c of V.caminhosPe) expect(dijkstra(gp, c.s, c.t)!.custo).toBeCloseTo(c.custo!, 2);
  });
  it('os três concordam num grafo aleatório maior', () => {
    let s = 7;
    const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
    const nos: [number, number][] = Array.from({ length: 150 }, () => [-8.8 - rnd() * 0.1, 13.2 + rnd() * 0.1]);
    const arestas: GrafoJson['arestas'] = [];
    nos.forEach((_, a) => { for (let k = 0; k < 3; k++) { const b = Math.floor(rnd() * 150); if (b !== a) { const m = haversineM({ lat: nos[a][0], lon: nos[a][1] }, { lat: nos[b][0], lon: nos[b][1] }); arestas.push([a, b, m / (30 / 3.6), m, 'local']); } } });
    const g = construirGrafo({ versao: 1, nos, arestas, vmaxKmh: 30 });
    for (let a = 0; a < 150; a += 13) for (let b = 5; b < 150; b += 17) {
      const d = dijkstra(g, a, b), x = aEstrela(g, a, b), y = aEstrelaBidireccional(g, a, b);
      if (!d) { expect(x).toBeNull(); expect(y).toBeNull(); continue; }
      expect(x!.custo).toBeCloseTo(d.custo, 6);
      expect(y!.custo).toBeCloseTo(d.custo, 6);
      expect(x!.visitados).toBeLessThanOrEqual(d.visitados);
    }
  });
  it('nó mais próximo pelo índice espacial', () => {
    const g = construirGrafo(V.grafoCarro as GrafoJson);
    const perto = indiceEspacial(g);
    expect(perto({ lat: g.lat[5] + 0.0001, lon: g.lon[5] })).toBe(5);
  });
});

describe('Mapas: várias paragens', () => {
  it('mesma ordem e custo que o Python', () => {
    const pts = V.tsp.pontos.map(([lat, lon]) => ({ lat, lon }));
    const m = matrizHaversine(pts);
    const o = optimizarParagens(m, true);
    expect(o.ordem).toEqual(V.tsp.fimFixo.ordem);
    expect(o.custo).toBeCloseTo(V.tsp.fimFixo.custo, 0);
    expect(optimizarParagens(m, false).ordem).toEqual(V.tsp.livre.ordem);
    expect(o.custo).toBeLessThanOrEqual(o.custoOriginal);
  });
  it('2-opt desfaz cruzamentos e mantém as pontas', () => {
    const q = matrizHaversine([{ lat: 0, lon: 0 }, { lat: 0, lon: 0.01 }, { lat: 0.01, lon: 0 }, { lat: 0.01, lon: 0.01 }]);
    expect(custoRota(q, doisOpt(q, [0, 3, 1, 2]))).toBeLessThan(custoRota(q, [0, 3, 1, 2]));
    const r = doisOpt(q, [0, 2, 1, 3], true);
    expect(r[0]).toBe(0);
    expect(r[3]).toBe(3);
  });
});

describe('Mapas: tempo de chegada', () => {
  const p = perfilPorOmissao();
  it('perfil por omissão igual ao do Python e marcado como estimativa', () => {
    expect(p.fonte).toBe('omissao');
    expect(p.classes.principal.factores[8]).toBe(V.perfil.principal8);
    expect(p.classes.local.factores[8]).toBe(V.perfil.local8);
    expect(p.classes.principal.factores[6 * 24 + 10]).toBe(V.perfil.domingo);
    expect(lerPerfil(p)).not.toBeNull();
    expect(lerPerfil({ versao: 1, classes: {} })).toBeNull();
  });
  it('hora da partida muda a chegada, como no Python', () => {
    const trocos = V.eta.trocos.map(([m, c]) => ({ metros: m as number, classe: c as Classe }));
    expect(etaPorTrocos(trocos, new Date(2027, 0, 4, 7, 30).getTime(), p)).toBeCloseTo(V.eta.segunda730, 1);
    expect(etaPorTrocos(trocos, new Date(2027, 0, 10, 7, 30).getTime(), p)).toBeCloseTo(V.eta.domingo730, 1);
    expect(etaDeDuracao(1800, new Date(2027, 0, 4, 7, 30).getTime(), p)).toBeCloseTo(V.eta.duracao1800Segunda, 1);
    expect(etaDeDuracao(3600, new Date(2027, 0, 4, 2, 0).getTime(), p)).toBeCloseTo(3600, 0);
  });
  it('classes, hora da semana e relógio', () => {
    expect(classeDeHighway('trunk_link')).toBe('autoestrada');
    expect(classeDeHighway('tertiary')).toBe('secundaria');
    expect(classeDeHighway(undefined)).toBe('local');
    expect(horaSemana(new Date(2027, 0, 4, 0, 10))).toBe(0);
    expect(horaSemana(new Date(2027, 0, 10, 23, 0))).toBe(167);
    expect(fmtHora(new Date(2027, 0, 4, 14, 5).getTime())).toBe('14:05');
    expect(fmtHora(new Date(2027, 0, 4, 14, 5).getTime(), false)).toBe('2:05 da tarde');
  });
});

describe('Mapas: limites de velocidade', () => {
  it('lê maxspeed como o Python', () => {
    for (const c of V.maxspeed) expect(lerMaxspeed(c.v)?.kmh ?? null).toBe(c.kmh);
  });
  it('sentido da via, zona e excesso', () => {
    expect(limiteDaVia({ maxspeed: '60', 'maxspeed:backward': '40' }, 'tras')).toEqual({ kmh: 40, fonte: 'sinal' });
    expect(limiteDaVia({ maxspeed: 'PT:urban' })).toEqual({ kmh: 50, fonte: 'zona' });
    expect(limiteDaVia({ maxspeed: 'AO:urban' })).toBeNull();
    expect(excesso(56, { kmh: 50, fonte: 'sinal' })).toBe(true);
    expect(excesso(54, { kmh: 50, fonte: 'sinal' })).toBe(false);
    expect(excesso(99, null)).toBe(false);
  });
});

const osrmResp = {
  code: 'Ok',
  routes: [
    { distance: 5200, duration: 720, geometry: codificarPolilinha([[-8.8383, 13.2344], [-8.84, 13.24], [-8.85, 13.25]], 6), legs: [{ summary: 'Avenida 4 de Fevereiro', steps: [
      { distance: 300, duration: 40, name: 'Rua da Missão', maneuver: { type: 'depart', location: [13.2344, -8.8383] } },
      { distance: 4000, duration: 600, name: 'Avenida 4 de Fevereiro', maneuver: { type: 'turn', modifier: 'right', location: [13.24, -8.84] }, intersections: [{ lanes: [{ valid: false, indications: ['left'] }, { valid: true, indications: ['straight', 'right'] }] }] },
      { distance: 900, duration: 80, name: '', maneuver: { type: 'roundabout', modifier: 'right', exit: 2, location: [13.245, -8.845] } },
      { distance: 0, duration: 0, name: '', maneuver: { type: 'arrive', modifier: 'left', location: [13.25, -8.85] } },
    ] }] },
    { distance: 4800, duration: 900, geometry: codificarPolilinha([[-8.8383, 13.2344], [-8.85, 13.25]], 6), legs: [{ steps: [] }] },
    { distance: 4805, duration: 905, geometry: codificarPolilinha([[-8.8383, 13.2344], [-8.85, 13.25]], 6), legs: [{ steps: [] }] },
  ],
};

describe('Mapas: motores de rotas', () => {
  const A = { lat: -8.8383, lon: 13.2344 }, B = { lat: -8.9, lon: 13.3 }, C = { lat: -8.85, lon: 13.25 };
  it('endereço do OSRM da FOSSGIS com alternativas, passos e evitamentos', () => {
    const u = urlOsrm('carro', [A, B], { evitar: { portagens: true, autoestradas: true, terraBatida: true } });
    expect(u).toBe('https://routing.openstreetmap.de/routed-car/route/v1/driving/13.234400,-8.838300;13.300000,-8.900000?alternatives=3&steps=true&overview=full&geometries=polyline6&exclude=toll,motorway');
    expect(urlOsrm('pe', [A, C, B])).toContain('/routed-foot/route/v1/driving/13.234400,-8.838300;13.250000,-8.850000;13.300000,-8.900000?alternatives=false');
    expect(urlOsrm('carro', [A, B], { evitar: { portagens: true }, semExcluir: true })).not.toContain('exclude');
    expect(excluirOsrm({ ferries: true }, 'bicicleta')).toBe('');
    expect(urlTabelaOsrm('carro', [A, B])).toContain('/table/v1/driving/');
  });
  it('lê rotas, manobras e faixas; tira repetidas e dá nomes', () => {
    const rotas = lerOsrm(osrmResp as any, { portagens: true });
    expect(rotas).toHaveLength(3);
    expect(rotas[0].linha[0][0]).toBeCloseTo(-8.8383, 5);
    expect(rotas[0].manobras[1].faixas).toEqual([{ direccoes: ['left'], valida: false }, { direccoes: ['straight', 'right'], valida: true }]);
    expect(rotas[0].evitou.portagens).toBe(true);
    const unicas = semRepetidas(rotas);
    expect(unicas).toHaveLength(2);
    expect(etiquetar(unicas)).toEqual(['Mais rápida', 'Mais curta']);
    expect(() => lerOsrm({ code: 'InvalidValue' })).toThrow('InvalidValue');
  });
  it('Valhalla: pedido com terra batida e leitura em português', () => {
    const p = pedidoValhalla('carro', [A, B], { terraBatida: true, portagens: true });
    expect(p.costing).toBe('auto');
    expect(p.costing_options.auto).toEqual({ use_tolls: 0, exclude_unpaved: true });
    expect(p.directions_options.language).toBe('pt-PT');
    const r = lerValhalla({ trip: { summary: { length: 2.5, time: 300 }, legs: [{ shape: codificarPolilinha([[-8.8, 13.2], [-8.81, 13.21]], 6), maneuvers: [{ type: 1, instruction: 'Siga para leste.', length: 2.5, time: 300, begin_shape_index: 0 }, { type: 4, instruction: 'Chegou ao destino.', length: 0, time: 0, begin_shape_index: 1 }] }] } }, { terraBatida: true });
    expect(r[0].metros).toBe(2500);
    expect(r[0].manobras[0].tipo).toBe('depart');
    expect(instrucao(r[0].manobras[1])).toBe('Chegou ao destino.');
    expect(r[0].evitou.terraBatida).toBe(true);
  });
});

describe('Mapas: navegação curva a curva', () => {
  const rota: Rota = lerOsrm(osrmResp as any)[0];
  it('instruções e frases em português', () => {
    expect(instrucao(rota.manobras[0])).toBe('Siga por Rua da Missão');
    expect(instrucao(rota.manobras[1])).toBe('Vire à direita para Avenida 4 de Fevereiro');
    expect(instrucao(rota.manobras[2])).toBe('Na rotunda, saia na 2.ª saída');
    expect(instrucao(rota.manobras[3])).toBe('Chegou. O destino fica à esquerda');
    expect(fraseVoz(rota.manobras[1], 312)).toBe('Daqui a 300 metros, vire à direita para Avenida 4 de Fevereiro');
    expect(fraseVoz(rota.manobras[1], 20)).toBe('Vire à direita para Avenida 4 de Fevereiro');
    expect(falarDistancia(1000)).toBe('1 quilómetro');
    expect(falarDistancia(2540)).toBe('2,5 quilómetros');
    expect(setaFaixa({ direccoes: ['straight', 'right'], valida: true })).toEqual(['frente', 'direita']);
    expect(limiaresAviso(30)[0]).toBe(2000);
  });
  it('progresso, saída da rota e chegada', () => {
    const acc = acumulados(rota.linha);
    const pos = posicoesManobras(rota, acc);
    expect(pos[0]).toBe(0);
    const noInicio = progresso(rota, { lat: -8.8384, lon: 13.2346, precisaoM: 5 }, acc, pos);
    expect(noInicio.foraDaRota).toBe(false);
    expect(noInicio.proxima).toBe(1);
    expect(noInicio.metrosRestantes).toBeGreaterThan(1000);
    const longe = progresso(rota, { lat: -8.83, lon: 13.26, precisaoM: 5 }, acc, pos);
    expect(longe.foraDaRota).toBe(true);
    const contra = progresso(rota, { lat: -8.8384, lon: 13.2346, precisaoM: 5, rumo: 315, velocidadeMs: 10 }, acc, pos);
    expect(contra.foraDaRota).toBe(true);
    expect(deveRecalcular(3, 12000)).toBe(true);
    expect(deveRecalcular(2, 12000)).toBe(false);
    expect(deveRecalcular(5, 3000)).toBe(false);
    const fim = progresso(rota, { lat: -8.85, lon: 13.25 }, acc, pos);
    expect(chegou(fim, { lat: -8.85, lon: 13.25 }, { lat: -8.85, lon: 13.25 })).toBe(true);
    expect(mensagemChegada('Kilamba', '18:40', 3200)).toBe('Vou a caminho de Kilamba. Chegada prevista às 18:40, faltam 3,2 km.');
  });
});

describe('Mapas: sem rede', () => {
  it('cada parte cumpre os limites do OpenFreeMap', () => {
    for (const z of ZONAS) {
      const [z0, z1] = niveisPorOmissao(z.caixa);
      const partes = planear(z.caixa, z0, z1);
      expect(partes.length).toBeGreaterThan(0);
      for (const p of partes) { expect(p.mosaicos).toBeLessThanOrEqual(LIMITE_MOSAICOS); expect(p.bytes).toBeLessThanOrEqual(LIMITE_BYTES); }
      const soma = partes.reduce((s, p) => s + p.mosaicos, 0);
      expect(soma).toBeGreaterThanOrEqual(estimar(z.caixa, z0, z1).mosaicos);
    }
  });
  it('Luanda cabe numa parte; Angola até ao nível 12 divide-se', () => {
    const l = ZONAS.find((z) => z.id === 'luanda')!;
    const e = estimar(l.caixa, 0, 14);
    expect(e.mosaicos).toBeGreaterThan(50);
    expect(planear(l.caixa, 0, 14)).toHaveLength(1);
    const angola = ZONAS.find((z) => z.id === 'angola')!;
    expect(estimar(angola.caixa, 0, 12).mosaicos).toBeGreaterThan(LIMITE_MOSAICOS);
    const partes = planear(angola.caixa, 0, 12);
    expect(partes.length).toBeGreaterThan(5);
    const p = partes[partes.length - 1];
    expect([...mosaicosDaParte(p)].length).toBe(p.mosaicos);
    expect(linhaTms(0, 1)).toBe(1);
    expect(fmtBytes(12.4 * 1024 * 1024)).toBe('12 MB');
    expect(fmtBytes(1.44 * 1024 ** 3)).toBe('1,4 GB');
  });
  it('cobertura e rotas guardadas', () => {
    const pk: PacoteGuardado = { id: 'x', nome: 'X', caixa: [13, -9, 13.5, -8.5], zMin: 0, zMax: 14, mosaicos: 1, bytes: 1, criado: 0, partesFeitas: 2, partesTotal: 2, comPesquisa: true, comRotas: true };
    expect(cobre(pk, { lat: -8.8, lon: 13.2 }, 18)).toBe(true);
    expect(cobre({ ...pk, partesFeitas: 1 }, { lat: -8.8, lon: 13.2 }, 12)).toBe(false);
    const k = chaveRota('carro', [{ lat: -8.83831, lon: 13.23441 }], { portagens: true, ferries: false });
    expect(k).toBe('carro|portagens|-8.838,13.234');
    let l = guardarRota([], k, [1]);
    l = guardarRota(l, k, [2]);
    expect(l).toHaveLength(1);
    for (let i = 0; i < 40; i++) l = guardarRota(l, `k${i}`, [i]);
    expect(l).toHaveLength(MAX_ROTAS_GUARDADAS);
  });
  it('pesquisa local por palavras, prefixos e distância', () => {
    const ind = criarIndice([
      { type: 'node', lat: -8.91, lon: 13.19, tags: { name: 'Farmácia Talatona', amenity: 'pharmacy', phone: '+244 923 000 000' } },
      { type: 'node', lat: -8.83, lon: 13.23, tags: { name: 'Farmácia Central', amenity: 'pharmacy' } },
      { type: 'way', center: { lat: -8.84, lon: 13.24 }, tags: { name: 'Mercado do São Paulo', amenity: 'marketplace' } },
      { type: 'node', lat: -8.85, lon: 13.25, tags: { 'addr:street': 'Rua Rainha Ginga', 'addr:housenumber': '12' } },
      { type: 'node', lat: -8.83, lon: 13.23, tags: { name: 'Farmácia Central', amenity: 'pharmacy' } },
      { type: 'node', lat: -8.86, lon: 13.26, tags: { amenity: 'bench' } },
    ], [13, -9, 13.5, -8.5], 1);
    expect(ind.lugares).toHaveLength(4);
    expect(procurarLocal(ind, 'farm tal')[0].n).toBe('Farmácia Talatona');
    expect(procurarLocal(ind, 'farmacia', { lat: -8.83, lon: 13.23 })[0].n).toBe('Farmácia Central');
    expect(procurarLocal(ind, 'sao paulo')[0].c).toBe('mercado');
    expect(procurarLocal(ind, 'ginga 12')[0].c).toBe('morada');
    expect(procurarLocal(ind, 'xyz')).toEqual([]);
    expect(pertoLocal(ind, 'farmácia', { lat: -8.83, lon: 13.23 }, 5000).map((l) => l.n)).toEqual(['Farmácia Central']);
    expect(perguntaOverpass([13, -9, 13.5, -8.5])).toContain('(-9,13,-8.5,13.5)');
  });
});

describe('Mapas: multidão com privacidade', () => {
  it('hash e troço iguais ao Python', () => {
    for (const c of V.fnv1a) expect(fnv1a(c.s)).toBe(c.h);
    for (const c of V.idTroco) expect(idTroco({ lat: c.lat, lon: c.lon }, c.rumo)).toBe(c.id);
  });
  it('k-anonimato igual ao Python', () => {
    expect(agregar(V.amostras as any)).toEqual(V.agregar);
    expect(K_ANONIMATO).toBe(5);
  });
  it('amostras sem as pontas da viagem e sem identidade', () => {
    const leituras = Array.from({ length: 60 }, (_, i) => ({ lat: -8.8 - i * 0.0002, lon: 13.2, t: i * 2000 }));
    const am = amostrasDaViagem(leituras, 'token-do-dia', () => 8);
    expect(am.length).toBeGreaterThan(0);
    expect(am.length).toBeLessThan(60 - 20);
    for (const a of am) { expect(Object.keys(a).sort()).toEqual(['chave', 'hora', 'kmh', 'troco']); expect(a.kmh % 5).toBe(0); }
    expect(amostrasDaViagem(leituras.slice(0, 2), 't', () => 0)).toEqual([]);
    expect(baralhar([1, 2, 3, 4], () => 0).sort()).toEqual([1, 2, 3, 4]);
  });
  it('relatos expiram, votam e aparecem na rota', () => {
    const r = novoRelato('acidente', { lat: -8.838312, lon: 13.234467 }, 0);
    expect(r.lat).toBe(-8.8383);
    expect(activo(r, 60 * 60_000)).toBe(true);
    expect(activo(r, 3 * 60 * 60_000)).toBe(false);
    const negado = votar(votar(r, false), false);
    expect(activo(negado, 1000)).toBe(false);
    expect(votar(r, true, 100 * 60_000).expira).toBeGreaterThan(r.expira);
    expect(relatosNaRota([r], [[-8.8383, 13.2344]], 40, 1000)).toHaveLength(1);
    expect(TIPOS_RELATO.map((t) => t.nome)).not.toContain('Polícia');
  });
});

describe('Mapas: fontes, estilo e transportes', () => {
  it('pormenor máximo: vectores até 14, ampliação até 24', () => {
    expect(ZOOM_MAX).toBeGreaterThanOrEqual(22);
    expect(detalhe(12, -8.8).ampliado).toBe(false);
    const d = detalhe(20, -8.8);
    expect(d.ampliado).toBe(true);
    expect(d.texto).toContain('Pormenor máximo disponível');
    expect(detalhe(12, -8.8, FONTES_SATELITE[0]).ampliado).toBe(true);
    expect(SATELITE_EOX.naoComercial).toBe(true);
    expect(atribuicoes([VECTOR, VECTOR])).toBe(VECTOR.atribuicao);
    expect(FONTES_SATELITE.some((f) => /arcgis|esri/i.test(f.url))).toBe(false);
  });
  it('estilo da marca: nomes em português, vermelho fora do mapa e 3D no motor nativo', () => {
    const cores = { bg: '#0A0A0A', ink: '#F2EFEA', muted: '#8A8A8A', line: '#222222', accent: '#E10600', dark: true };
    const s = estiloMarca(cores);
    expect(JSON.stringify(s)).toContain('name:pt');
    expect(JSON.stringify(s).toLowerCase()).not.toContain('#e10600');
    expect(camadasDe(s)).toContain('edificios');
    expect(camadasDe(estiloMarca(cores, { tresD: true }))).toContain('edificios-3d');
    expect((estiloMarca(cores, { tiles: ['nothing://t/{z}/{x}/{y}'] }).sources.omt as any).tiles[0]).toBe('nothing://t/{z}/{x}/{y}');
    expect(misturar('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
  it('paragens de autocarro e de candongueiro do OpenStreetMap', () => {
    const p = { lat: -8.83, lon: 13.23 };
    const r = lerParagens({ elements: [
      { type: 'node', id: 1, lat: -8.831, lon: 13.23, tags: { highway: 'bus_stop', name: 'Paragem do Largo' } },
      { type: 'node', id: 2, lat: -8.835, lon: 13.23, tags: { share_taxi: 'yes' } },
      { type: 'relation', id: 9, tags: { route: 'share_taxi', ref: 'T1', name: 'Mutamba - Kilamba' }, members: [{ type: 'node', ref: 2 }] },
    ] }, p);
    expect(r[0].nome).toBe('Paragem do Largo');
    expect(r[1].tipos).toContain('candongueiro');
    expect(r[1].linhas).toEqual(['T1 Mutamba - Kilamba']);
    expect(minutosAPe(400)).toBe(7);
    expect(perguntaParagens(p)).toContain('share_taxi');
  });
});
