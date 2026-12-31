import { alternarGuardado, detalhesDeTags, estaGuardado, fmtMin, geoUri, idLugar, limparGuardados, routeUrl, MAX_GUARDADOS } from '../apps/mapas/logica';

const A = { lat: -8.8383, lon: 13.2344 };
const B = { lat: -8.9, lon: 13.3 };

describe('Mapas: rotas', () => {
  it('carro no OSRM de demonstração, a pé e de bicicleta na FOSSGIS', () => {
    expect(routeUrl('carro', A, B)).toBe('https://router.project-osrm.org/route/v1/driving/13.2344,-8.8383;13.3,-8.9?overview=simplified&geometries=geojson');
    expect(routeUrl('pe', A, B)).toContain('https://routing.openstreetmap.de/routed-foot/route/v1/driving/13.2344,-8.8383;13.3,-8.9');
    expect(routeUrl('bicicleta', A, B)).toContain('/routed-bike/');
  });
  it('durações legíveis', () => {
    expect(fmtMin(0.2)).toBe('1 min');
    expect(fmtMin(8.4)).toBe('8 min');
    expect(fmtMin(60)).toBe('1 h');
    expect(fmtMin(80)).toBe('1 h 20 min');
    expect(fmtMin(NaN)).toBe('');
  });
});

describe('Mapas: detalhes do lugar', () => {
  it('lê telefone, site e horário das etiquetas', () => {
    expect(detalhesDeTags({ phone: '+244 923 000 000; +244 222 000 000', website: 'exemplo.ao', opening_hours: 'Mo-Fr 08:00-18:00' }))
      .toEqual({ telefone: '+244923000000', site: 'https://exemplo.ao', horario: 'Mo-Fr 08:00-18:00' });
    expect(detalhesDeTags({ 'contact:phone': '222 333 444', opening_hours: '24/7' })).toEqual({ telefone: '222333444', site: null, horario: 'Aberto 24 horas' });
  });
  it('ignora valores estragados', () => {
    expect(detalhesDeTags({ phone: '12', website: 'sem ponto' })).toEqual({ telefone: null, site: null, horario: null });
    expect(detalhesDeTags(null)).toEqual({ telefone: null, site: null, horario: null });
  });
  it('geo: com nome', () => {
    expect(geoUri(-8.8, 13.2, 'Farmácia Central')).toBe('geo:-8.8,13.2?q=-8.8,13.2(Farm%C3%A1cia%20Central)');
  });
});

describe('Mapas: guardados', () => {
  it('guarda, não repete e retira', () => {
    let l = alternarGuardado([], { name: 'Casa', addr: 'Kilamba', ...A }, 1);
    expect(l).toHaveLength(1);
    expect(estaGuardado(l, A.lat, A.lon)).toBe(true);
    l = alternarGuardado(l, { name: 'Escola', addr: '', ...B }, 2);
    expect(l.map((g) => g.name)).toEqual(['Escola', 'Casa']);
    l = alternarGuardado(l, { name: 'Casa outra vez', addr: '', lat: A.lat + 0.000001, lon: A.lon }, 3);
    expect(l.map((g) => g.name)).toEqual(['Escola']);
  });
  it('nome vazio e coordenadas inválidas', () => {
    expect(alternarGuardado([], { name: '  ', addr: '', ...A })[0].name).toBe('Lugar sem nome');
    expect(alternarGuardado([], { name: 'X', addr: '', lat: NaN, lon: 1 })).toEqual([]);
  });
  it('limite e limpeza', () => {
    let l: ReturnType<typeof limparGuardados> = [];
    for (let i = 0; i < MAX_GUARDADOS + 5; i++) l = alternarGuardado(l, { name: `L${i}`, addr: '', lat: i / 100, lon: 1 }, i);
    expect(l).toHaveLength(MAX_GUARDADOS);
    expect(limparGuardados([{ name: 'A', lat: 1, lon: 2 }, { name: 3 }, null, 'x'])).toEqual([{ name: 'A', lat: 1, lon: 2, id: idLugar(1, 2), addr: '', at: 0 }]);
    expect(limparGuardados('nada')).toEqual([]);
  });
});
