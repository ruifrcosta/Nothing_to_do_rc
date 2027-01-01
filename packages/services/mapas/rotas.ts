/*
 * Motores de rotas e leitura das respostas num formato comum (Rota e Manobra).
 *
 * - OSRM da FOSSGIS (routing.openstreetmap.de): carro, a pé e bicicleta, sem chave; no máximo um pedido por
 *   segundo, sem uso intensivo, agente identificado e atribuição com ligação para corrigir o mapa. Alternativas
 *   (até 3, só com dois pontos), passos e faixas. Evitar portagens, auto-estradas e ferries só quando o perfil do
 *   servidor aceita o parâmetro exclude; se recusar, a app repete sem ele e diz que a opção não foi aplicada.
 * - Valhalla e GraphHopper: só por endereço configurado (servidor próprio, VALHALLA_URL e GRAPHHOPPER_URL no
 *   .env), porque não confirmámos que os servidores públicos aceitam uso por apps. O Valhalla evita terra batida.
 */
import { descodificarPolilinha, type LatLon, type Par } from './geo';

export type Modo = 'carro' | 'pe' | 'bicicleta';
export type Evitar = { portagens?: boolean; autoestradas?: boolean; terraBatida?: boolean; ferries?: boolean };
export type Motor = 'osrm' | 'valhalla' | 'graphhopper' | 'local';

export type Faixa = { direccoes: string[]; valida: boolean };
export type Manobra = {
  tipo: string;
  modificador: string;
  /** Nome da via a seguir, se houver. */
  via: string;
  /** Metros e segundos do passo (da manobra até à seguinte). */
  metros: number;
  segundos: number;
  local: LatLon;
  /** Saída da rotunda, se for o caso. */
  saida?: number;
  faixas?: Faixa[];
  /** Instrução pronta, quando o motor já a traz em português (Valhalla). */
  texto?: string;
};
export type Rota = {
  metros: number;
  segundos: number;
  linha: Par[];
  manobras: Manobra[];
  resumo: string;
  motor: Motor;
  /** Evitamentos que o motor aplicou de facto. */
  evitou: Evitar;
};

export const OSRM_FOSSGIS = 'https://routing.openstreetmap.de';
const PERFIL_OSRM: Record<Modo, string> = { carro: 'routed-car', pe: 'routed-foot', bicicleta: 'routed-bike' };

const coord = (p: LatLon) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`;

/** Parâmetro exclude do OSRM (só carro). */
export function excluirOsrm(e: Evitar, modo: Modo): string {
  if (modo !== 'carro') return '';
  return [e.portagens && 'toll', e.autoestradas && 'motorway', e.ferries && 'ferry'].filter(Boolean).join(',');
}

export function urlOsrm(modo: Modo, pontos: LatLon[], o: { alternativas?: boolean; evitar?: Evitar; base?: string; semExcluir?: boolean } = {}): string {
  const base = (o.base ?? OSRM_FOSSGIS).replace(/\/+$/, '');
  const alt = o.alternativas !== false && pontos.length === 2 ? 3 : 'false';
  const ex = o.semExcluir ? '' : excluirOsrm(o.evitar ?? {}, modo);
  const q = `alternatives=${alt}&steps=true&overview=full&geometries=polyline6${ex ? `&exclude=${ex}` : ''}`;
  return `${base}/${PERFIL_OSRM[modo]}/route/v1/driving/${pontos.map(coord).join(';')}?${q}`;
}

/** Tabela de tempos do OSRM para ordenar paragens (segundos entre todos os pares). */
export function urlTabelaOsrm(modo: Modo, pontos: LatLon[], base = OSRM_FOSSGIS): string {
  return `${base.replace(/\/+$/, '')}/${PERFIL_OSRM[modo]}/table/v1/driving/${pontos.map(coord).join(';')}?annotations=duration`;
}

type OsrmStep = {
  distance: number; duration: number; name?: string; ref?: string;
  maneuver: { type: string; modifier?: string; location: [number, number]; exit?: number };
  intersections?: { lanes?: { valid: boolean; indications: string[] }[] }[];
};
type OsrmResp = { code?: string; message?: string; routes?: { distance: number; duration: number; geometry: string; legs: { summary?: string; steps: OsrmStep[] }[] }[] };

/** Rotas de uma resposta do OSRM; lança o código de erro do servidor (por exemplo InvalidValue) quando falha. */
export function lerOsrm(r: OsrmResp, evitar: Evitar = {}, modo: Modo = 'carro'): Rota[] {
  if (r.code && r.code !== 'Ok') throw new Error(r.code);
  const ex = excluirOsrm(evitar, modo);
  const aplicado: Evitar = { portagens: ex.includes('toll'), autoestradas: ex.includes('motorway'), ferries: ex.includes('ferry') };
  return (r.routes ?? []).map((rt) => {
    const manobras: Manobra[] = [];
    for (const leg of rt.legs ?? []) for (const s of leg.steps ?? []) {
      const lanes = s.intersections?.[0]?.lanes;
      manobras.push({
        tipo: s.maneuver.type, modificador: s.maneuver.modifier ?? '', via: [s.name, s.ref].filter(Boolean).join(' ').trim(),
        metros: s.distance, segundos: s.duration, local: { lat: s.maneuver.location[1], lon: s.maneuver.location[0] },
        ...(s.maneuver.exit ? { saida: s.maneuver.exit } : {}),
        ...(lanes?.length ? { faixas: lanes.map((l) => ({ direccoes: l.indications, valida: l.valid })) } : {}),
      });
    }
    return {
      metros: rt.distance, segundos: rt.duration, linha: descodificarPolilinha(rt.geometry, 6), manobras,
      resumo: (rt.legs ?? []).map((l) => l.summary).filter(Boolean).join(', '), motor: 'osrm' as const, evitou: aplicado,
    };
  });
}

/** Pedido ao Valhalla (/route) com evitamentos, alternativas e instruções em português de Portugal. */
export function pedidoValhalla(modo: Modo, pontos: LatLon[], evitar: Evitar = {}) {
  const costing = modo === 'carro' ? 'auto' : modo === 'pe' ? 'pedestrian' : 'bicycle';
  const opcoes: Record<string, number | boolean> = {};
  if (modo === 'carro') {
    if (evitar.portagens) opcoes.use_tolls = 0;
    if (evitar.autoestradas) opcoes.use_highways = 0;
    if (evitar.terraBatida) opcoes.exclude_unpaved = true;
  }
  if (evitar.ferries) opcoes.use_ferry = 0;
  return {
    locations: pontos.map((p) => ({ lat: p.lat, lon: p.lon })),
    costing,
    costing_options: { [costing]: opcoes },
    alternates: pontos.length === 2 ? 2 : 0,
    directions_options: { language: 'pt-PT', units: 'kilometers' },
  };
}

type ValhallaTrip = { summary: { length: number; time: number }; legs: { shape: string; maneuvers: { type: number; instruction: string; street_names?: string[]; length: number; time: number; begin_shape_index: number; roundabout_exit_count?: number }[] }[] };

/** Tipos de manobra do Valhalla para os do OSRM, para a navegação tratar todos da mesma maneira. */
const TIPO_VALHALLA: Record<number, [string, string]> = {
  1: ['depart', ''], 2: ['depart', 'right'], 3: ['depart', 'left'], 4: ['arrive', ''], 5: ['arrive', 'right'], 6: ['arrive', 'left'],
  8: ['continue', 'straight'], 9: ['turn', 'slight right'], 10: ['turn', 'right'], 11: ['turn', 'sharp right'], 12: ['turn', 'uturn'],
  13: ['turn', 'uturn'], 14: ['turn', 'sharp left'], 15: ['turn', 'left'], 16: ['turn', 'slight left'], 17: ['continue', 'straight'],
  18: ['on ramp', 'right'], 19: ['on ramp', 'left'], 20: ['off ramp', 'right'], 21: ['off ramp', 'left'], 22: ['fork', 'straight'],
  23: ['fork', 'right'], 24: ['fork', 'left'], 25: ['merge', 'straight'], 26: ['roundabout', ''], 27: ['exit roundabout', ''],
  28: ['ferry', ''], 29: ['ferry', ''], 37: ['merge', 'right'], 38: ['merge', 'left'],
};

export function lerValhalla(r: { trip?: ValhallaTrip; alternates?: { trip: ValhallaTrip }[] }, evitar: Evitar = {}, modo: Modo = 'carro'): Rota[] {
  const trips = [r.trip, ...(r.alternates ?? []).map((a) => a.trip)].filter(Boolean) as ValhallaTrip[];
  return trips.map((t) => {
    const linha: Par[] = [];
    const manobras: Manobra[] = [];
    for (const leg of t.legs) {
      const shape = descodificarPolilinha(leg.shape, 6);
      const base = linha.length;
      linha.push(...shape);
      for (const m of leg.maneuvers) {
        const [tipo, mod] = TIPO_VALHALLA[m.type] ?? ['continue', ''];
        const p = linha[Math.min(linha.length - 1, base + m.begin_shape_index)] ?? [0, 0];
        manobras.push({ tipo, modificador: mod, via: (m.street_names ?? []).join(', '), metros: m.length * 1000, segundos: m.time, local: { lat: p[0], lon: p[1] }, texto: m.instruction, ...(m.roundabout_exit_count ? { saida: m.roundabout_exit_count } : {}) });
      }
    }
    return { metros: t.summary.length * 1000, segundos: t.summary.time, linha, manobras, resumo: '', motor: 'valhalla' as const, evitou: { ...evitar, terraBatida: modo === 'carro' && !!evitar.terraBatida } };
  });
}

export type Etiqueta = 'Mais rápida' | 'Mais curta' | 'Alternativa';

/** Nomes das alternativas: a mais rápida, a mais curta (se for outra) e as restantes. */
export function etiquetar(rotas: Rota[]): Etiqueta[] {
  if (!rotas.length) return [];
  const rapida = rotas.reduce((b, r, i) => (r.segundos < rotas[b].segundos ? i : b), 0);
  const curta = rotas.reduce((b, r, i) => (r.metros < rotas[b].metros ? i : b), 0);
  return rotas.map((_, i) => (i === rapida ? 'Mais rápida' : i === curta && rotas[curta].metros < rotas[rapida].metros - 200 ? 'Mais curta' : 'Alternativa'));
}

/** Tira alternativas quase iguais (diferença de tempo e distância abaixo de 2%). */
export function semRepetidas(rotas: Rota[]): Rota[] {
  const out: Rota[] = [];
  for (const r of rotas) {
    if (out.some((o) => Math.abs(o.segundos - r.segundos) / Math.max(1, o.segundos) < 0.02 && Math.abs(o.metros - r.metros) / Math.max(1, o.metros) < 0.02)) continue;
    out.push(r);
  }
  return out.slice(0, 3);
}
