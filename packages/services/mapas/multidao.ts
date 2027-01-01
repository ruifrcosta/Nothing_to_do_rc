/*
 * Inteligência da multidão, com consentimento primeiro.
 *
 * Amostras de velocidade (desligadas por omissão; só com a pessoa a navegar e o interruptor ligado):
 * - sem identidade: nem conta, nem aparelho, nem viagem. Cada amostra leva o troço (hash de uma grelha de ~25 m e
 *   do rumo em oito sectores), a hora da semana, a velocidade arredondada a 5 km/h e uma chave de contagem
 *   H(token do dia, troço), em que o token do dia é aleatório, fica só no telefone e muda à meia-noite: o servidor
 *   conta pessoas distintas por troço sem conseguir juntar troços da mesma pessoa;
 * - os primeiros e os últimos 300 m de cada viagem não se enviam (perto de casa e do destino);
 * - envio em lotes baralhados, no máximo um por troço e hora.
 * Agregação: um troço e hora só se publica com pelo menos K_ANONIMATO contribuições distintas.
 *
 * Relatos (acidente, obra, buraco, controlo de trânsito, inundação, trânsito parado, perigo): posição arredondada
 * a cerca de 10 m, tipo e hora; expiram sozinhos e somem com votos contra. Sem rede ou sem servidor ficam no
 * telefone.
 */
import { haversineM, rumo, type LatLon } from './geo';

export const K_ANONIMATO = 5;
export const MARGEM_PRIVADA_M = 300;
const SAL = 'fdaie-mapas-v1';

/** FNV-1a de 32 bits em hexadecimal (determinista, igual ao de py/mapas/mapas/privacidade.py). */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Sector do rumo: 0 a 7 (norte, nordeste, ...). */
export const sector = (graus: number) => Math.round((((graus % 360) + 360) % 360) / 45) % 8;

/** Identificador do troço: célula de ~25 m (0,00025 graus) e sector do rumo, com sal. */
export function idTroco(p: LatLon, rumoGraus: number): string {
  const i = Math.floor(p.lat / 0.00025), j = Math.floor(p.lon / 0.00025);
  return fnv1a(`${SAL}|${i}|${j}|${sector(rumoGraus)}`);
}

export type Amostra = { troco: string; hora: number; kmh: number; chave: string };
export type Leitura = { lat: number; lon: number; t: number; velocidadeMs?: number | null };

/**
 * Amostras de uma viagem: tira as pontas privadas, calcula a velocidade entre leituras (ou usa a do GPS),
 * descarta velocidades impossíveis e guarda uma por troço e hora.
 */
export function amostrasDaViagem(leituras: Leitura[], tokenDia: string, horaSemanaDe: (t: number) => number): Amostra[] {
  if (leituras.length < 3) return [];
  const acc = [0];
  for (let i = 1; i < leituras.length; i++) acc.push(acc[i - 1] + haversineM(leituras[i - 1], leituras[i]));
  const total = acc[acc.length - 1];
  const vistos = new Set<string>();
  const out: Amostra[] = [];
  for (let i = 1; i < leituras.length; i++) {
    if (acc[i] < MARGEM_PRIVADA_M || total - acc[i] < MARGEM_PRIVADA_M) continue;
    const a = leituras[i - 1], b = leituras[i];
    const dt = (b.t - a.t) / 1000;
    const d = acc[i] - acc[i - 1];
    if (dt <= 0 || d < 3) continue;
    const ms = b.velocidadeMs != null && b.velocidadeMs >= 0 ? b.velocidadeMs : d / dt;
    const kmh = Math.round((ms * 3.6) / 5) * 5;
    if (kmh > 180) continue;
    const troco = idTroco(b, rumo(a, b));
    const hora = horaSemanaDe(b.t);
    const k = `${troco}|${hora}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push({ troco, hora, kmh, chave: fnv1a(`${tokenDia}|${troco}`) });
  }
  return out;
}

/** Baralha um lote (Fisher e Yates), para a ordem não revelar o caminho. */
export function baralhar<T>(xs: T[], rand: () => number = Math.random): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export type Agregado = { troco: string; hora: number; kmhMediana: number; contribuicoes: number };

/** Mediana por troço e hora, só com K_ANONIMATO contribuições distintas ou mais (o mesmo que o Python e o SQL). */
export function agregar(amostras: Amostra[], k = K_ANONIMATO): Agregado[] {
  const grupos = new Map<string, { chaves: Set<string>; v: number[] }>();
  for (const a of amostras) {
    const g = `${a.troco}|${a.hora}`;
    const x = grupos.get(g) ?? { chaves: new Set(), v: [] };
    if (!x.chaves.has(a.chave)) { x.chaves.add(a.chave); x.v.push(a.kmh); }
    grupos.set(g, x);
  }
  const out: Agregado[] = [];
  for (const [g, x] of grupos) {
    if (x.chaves.size < k) continue;
    const v = [...x.v].sort((p, q) => p - q);
    const m = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
    const [troco, hora] = g.split('|');
    out.push({ troco, hora: Number(hora), kmhMediana: m, contribuicoes: x.chaves.size });
  }
  return out.sort((a, b) => (a.troco < b.troco ? -1 : a.troco > b.troco ? 1 : a.hora - b.hora));
}

/** Token do dia: 128 bits aleatórios em hexadecimal, novo a cada dia do calendário do telefone. */
export function novoToken(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// ------------------------------------------------------------------ relatos

export type TipoRelato = 'acidente' | 'obra' | 'buraco' | 'controlo' | 'inundacao' | 'parado' | 'perigo';
export const TIPOS_RELATO: { id: TipoRelato; nome: string; validadeMin: number }[] = [
  { id: 'acidente', nome: 'Acidente', validadeMin: 120 },
  { id: 'parado', nome: 'Trânsito parado', validadeMin: 60 },
  { id: 'obra', nome: 'Obra na via', validadeMin: 14 * 24 * 60 },
  { id: 'buraco', nome: 'Buraco', validadeMin: 30 * 24 * 60 },
  { id: 'inundacao', nome: 'Inundação', validadeMin: 12 * 60 },
  { id: 'controlo', nome: 'Controlo de trânsito', validadeMin: 60 },
  { id: 'perigo', nome: 'Perigo na via', validadeMin: 180 },
];

export type Relato = { id: string; tipo: TipoRelato; lat: number; lon: number; criado: number; expira: number; sim: number; nao: number; meu?: boolean };

/** Arredonda a cerca de 10 m (4 casas decimais). */
export const arredondar = (x: number) => Math.round(x * 1e4) / 1e4;

export function novoRelato(tipo: TipoRelato, p: LatLon, agora = Date.now(), id = `l-${agora.toString(36)}`): Relato {
  const t = TIPOS_RELATO.find((x) => x.id === tipo) ?? TIPOS_RELATO[TIPOS_RELATO.length - 1];
  return { id, tipo: t.id, lat: arredondar(p.lat), lon: arredondar(p.lon), criado: agora, expira: agora + t.validadeMin * 60_000, sim: 1, nao: 0, meu: true };
}

/** Ainda conta: dentro da validade e sem mais votos contra do que a favor (com pelo menos dois contra). */
export const activo = (r: Relato, agora = Date.now()) => r.expira > agora && !(r.nao >= 2 && r.nao > r.sim);

/** Confirmar prolonga a validade a metade do prazo original; negar conta um voto contra. */
export function votar(r: Relato, sim: boolean, agora = Date.now()): Relato {
  if (!sim) return { ...r, nao: r.nao + 1 };
  const t = TIPOS_RELATO.find((x) => x.id === r.tipo)!;
  return { ...r, sim: r.sim + 1, expira: Math.max(r.expira, agora + (t.validadeMin * 60_000) / 2) };
}

/** Relatos activos perto de uma linha de rota (para avisar durante a navegação). */
export function relatosNaRota(rs: Relato[], linha: [number, number][], raioM = 40, agora = Date.now()): Relato[] {
  return rs.filter((r) => activo(r, agora) && linha.some((p, i) => i % 3 === 0 && haversineM(r, { lat: p[0], lon: p[1] }) < raioM));
}
