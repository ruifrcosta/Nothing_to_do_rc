// Família: ligação ao módulo nativo NothingFamilia, com respostas seguras quando ele não existe
// (pré-visualização web, versão antiga da app, outra app autónoma sem o módulo).
import { NothingFamilia, type FamiliaEstadoNativo } from '@nothing/native/familia';
import type { EventoUso } from './tempo';
import type { Categoria, Lugar, Politica } from './tipos';
import { categoriaAndroid } from './tempo';

export const nativoDisponivel = () => !!NothingFamilia;

const SEM: FamiliaEstadoNativo = {
  versao: 0, servico: false, localizacao: 'nao', segundoPlano: false, uso: false, guarda: false, sobrepor: false,
  bateria: { nivel: -1, carga: false }, semOptimizacao: false, fundido: false,
};

export function estadoNativo(): FamiliaEstadoNativo {
  try { return { ...SEM, ...(NothingFamilia?.estado() ?? {}) }; } catch { return SEM; }
}

/** Configuração do serviço em primeiro plano. */
export type ConfigPartilha = {
  localizacao: boolean;
  bateria: boolean;
  lugares: boolean;
  /** Há regras de tempo neste telefone: sem o serviço de acessibilidade, o serviço confirma a app à frente. */
  limites: boolean;
  /** Minutos entre posições (5 a 60). */
  intervaloMin: number;
  lugaresLista: Lugar[];
  /** Conta deste telefone, para os lugares só de alguns membros. */
  eu: string;
  /** Texto da notificação, por exemplo "A partilhar com a família: localização e bateria". */
  texto: string;
};

export function iniciarServico(c: ConfigPartilha): boolean {
  try { return !!NothingFamilia?.iniciar(JSON.stringify({ ...c, intervaloMin: Math.max(5, Math.min(60, Math.round(c.intervaloMin))) })); } catch { return false; }
}
export function pararServico(): boolean {
  try { return !!NothingFamilia?.parar(); } catch { return false; }
}

export type Pendente =
  | { tipo: 'loc'; lat: number; lon: number; prec: number | null; t: number }
  | { tipo: 'bat'; nivel: number; carga: boolean; t: number }
  | { tipo: 'lugar'; lugar: string; evento: 'chegou' | 'saiu'; lat: number; lon: number; t: number }
  | { tipo: 'pausa'; t: number }
  | { tipo: 'pedido_app'; pacote: string; nome: string; t: number };

/** Lê e esvazia a fila do serviço. Deixa de fora entradas estragadas. */
export function lerPendentes(): Pendente[] {
  let raw = '[]';
  try { raw = NothingFamilia?.pendentes() ?? '[]'; } catch { return []; }
  let lista: any[] = [];
  try { lista = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(lista)) return [];
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  return lista.filter((p) => p && num(p.t) && (
    (p.tipo === 'loc' && num(p.lat) && num(p.lon)) || (p.tipo === 'bat' && num(p.nivel)) ||
    (p.tipo === 'lugar' && typeof p.lugar === 'string' && (p.evento === 'chegou' || p.evento === 'saiu')) || p.tipo === 'pausa' ||
    (p.tipo === 'pedido_app' && typeof p.pacote === 'string')
  )).map((p) => (p.tipo === 'loc' ? { ...p, prec: num(p.prec) ? p.prec : null } : p)) as Pendente[];
}

export async function posicaoAgora(timeoutMs = 15000) {
  try { return (await NothingFamilia?.localizacaoAgora(timeoutMs)) ?? null; } catch { return null; }
}

export async function eventosUso(desde: number, ate: number): Promise<EventoUso[]> {
  try {
    const r = JSON.parse((await NothingFamilia?.usoEventos(desde, ate)) ?? '[]');
    return Array.isArray(r) ? r.filter((e) => e && typeof e.p === 'string' && Number.isFinite(e.t) && [1, 2, 3].includes(e.k)) : [];
  } catch { return []; }
}

export type InfoApp = { pacote: string; nome: string; categoria: Categoria };
const info = (raw: string): InfoApp[] => {
  try {
    const r = JSON.parse(raw);
    return Array.isArray(r) ? r.filter((a) => a && typeof a.p === 'string').map((a) => ({ pacote: a.p, nome: String(a.nome || a.p), categoria: categoriaAndroid(Number(a.cat)) })) : [];
  } catch { return []; }
};

export function infoApps(pacotes: string[]): InfoApp[] {
  try { return info(NothingFamilia?.apps(JSON.stringify(pacotes)) ?? '[]'); } catch { return []; }
}
export async function appsInstaladas(): Promise<InfoApp[]> {
  try { return info((await NothingFamilia?.appsInstaladas()) ?? '[]').sort((a, b) => a.nome.localeCompare(b.nome)); } catch { return []; }
}

/** Entrega as regras ao telefone da criança (o serviço de limites decide em Kotlin, FamiliaRegras.kt). */
export function aplicarRegras(p: Politica | null): boolean {
  try { return !!NothingFamilia?.definirRegras(p ? JSON.stringify(p) : ''); } catch { return false; }
}

export type EcraDefinicoes = 'uso' | 'acessibilidade' | 'sobrepor' | 'bateria' | 'localizacao' | 'notificacoes' | 'app';
export function abrirDefinicoes(qual: EcraDefinicoes): boolean {
  try { return !!NothingFamilia?.abrirDefinicoes(qual); } catch { return false; }
}

export function aoPendente(fn: () => void): () => void {
  try {
    const s = NothingFamilia?.addListener('onPendente', () => fn());
    return () => { try { s?.remove(); } catch {} };
  } catch { return () => {}; }
}
