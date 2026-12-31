// Família: tempo de ecrã e limites (lógica pura, testada em __tests__/familia-tempo.test.ts).
// A decisão de bloquear corre também em Kotlin (FamiliaRegras.kt), no telefone da criança, com a mesma regra.
import { CATEGORIAS, type Categoria, type Deitar, type Politica } from './tipos';

/** Evento de uso lido do UsageStatsManager: 1 app à frente, 2 app atrás, 3 ecrã desligado. */
export type EventoUso = { p: string; t: number; k: 1 | 2 | 3 };

/** Dia local "AAAA-MM-DD" de uma hora (ms). */
export function diaDe(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Início do dia local (ms). */
export function inicioDoDia(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Tempo à frente por app entre desde e ate. Uma app sai da frente quando outra entra, quando ela própria vai para
 * trás ou quando o ecrã desliga. Uma app que já estava à frente antes de desde (só aparece o fim) conta a partir de desde.
 */
export function agregar(eventos: EventoUso[], desde: number, ate: number): Record<string, number> {
  const out: Record<string, number> = {};
  const soma = (p: string, a: number, b: number) => {
    const x = Math.max(a, desde), y = Math.min(b, ate);
    if (y > x) out[p] = (out[p] ?? 0) + (y - x);
  };
  const lista = eventos.filter((e) => e && typeof e.p === 'string' && Number.isFinite(e.t)).sort((a, b) => a.t - b.t);
  let actual: string | null = null;
  let inicio = desde;
  let visto = false;
  for (const e of lista) {
    if (e.k === 1) {
      if (actual && actual !== e.p) soma(actual, inicio, e.t);
      if (actual !== e.p) { actual = e.p; inicio = e.t; }
    } else if (e.k === 2) {
      if (actual === e.p) { soma(actual, inicio, e.t); actual = null; }
      else if (!actual && !visto && e.p) soma(e.p, desde, e.t);
    } else if (e.k === 3) {
      if (actual) { soma(actual, inicio, e.t); actual = null; }
    }
    visto = true;
  }
  if (actual) soma(actual, inicio, ate);
  return out;
}

/** Converte a categoria do Android (ApplicationInfo.category) para as do NOTHING. */
export function categoriaAndroid(c: number | null | undefined): Categoria {
  switch (c) {
    case 0: return 'jogos';
    case 1: return 'musica';
    case 2: return 'video';
    case 3: return 'fotografia';
    case 4: return 'social';
    case 5: return 'noticias';
    case 6: return 'mapas';
    case 7: return 'produtividade';
    default: return 'outras';
  }
}

export type UsoApp = { pacote: string; nome: string; categoria: Categoria; ms: number };

/** Resumo do dia: por app (do maior para o menor), por categoria e total. */
export function resumo(apps: UsoApp[]): { apps: UsoApp[]; porCategoria: Record<Categoria, number>; total: number } {
  const porCategoria = Object.fromEntries(CATEGORIAS.map((c) => [c, 0])) as Record<Categoria, number>;
  let total = 0;
  for (const a of apps) { porCategoria[a.categoria] += a.ms; total += a.ms; }
  return { apps: [...apps].filter((a) => a.ms >= 30_000).sort((a, b) => b.ms - a.ms), porCategoria, total };
}

export const textoMinutos = (ms: number) => {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'menos de 1 min';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
};

// ---------------------------------------------------------------- hora de deitar

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutos = (s: string) => { const m = HHMM.exec(s); return m ? +m[1] * 60 + +m[2] : null; };

/** Está dentro da hora de deitar? A janela pode passar a meia-noite; os dias contam pelo dia em que começa. */
export function dentroDeitar(d: Deitar | null, t: number): boolean {
  if (!d) return false;
  const a = minutos(d.inicio), b = minutos(d.fim);
  if (a === null || b === null || a === b) return false;
  const dt = new Date(t);
  const m = dt.getHours() * 60 + dt.getMinutes();
  const dia = dt.getDay();
  const ontem = (dia + 6) % 7;
  if (a < b) return m >= a && m < b && d.dias.includes(dia);
  if (m >= a) return d.dias.includes(dia);
  if (m < b) return d.dias.includes(ontem);
  return false;
}

/** Hora (ms) em que acaba a hora de deitar que está a decorrer. */
export function fimDeitar(d: Deitar, t: number): number {
  const b = minutos(d.fim) ?? 0;
  const dt = new Date(t);
  const fim = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), Math.floor(b / 60), b % 60, 0, 0).getTime();
  return fim > t ? fim : fim + 86400_000;
}

// ---------------------------------------------------------------- decisão

/** Pacotes que nunca se bloqueiam: telefone, mensagens de emergência, definições do sistema, o próprio NOTHING. */
export const NUNCA_BLOQUEAR = [
  'com.osam.nothing.familia', 'com.osam.nothingapp', 'com.android.phone', 'com.android.dialer', 'com.google.android.dialer',
  'com.samsung.android.dialer', 'com.huawei.contacts', 'com.android.emergency', 'com.android.settings', 'com.android.systemui',
  'com.android.server.telecom', 'com.android.incallui',
];

export type Motivo = 'livre' | 'sempre' | 'deitar' | 'bloqueada' | 'limite_app' | 'limite_categoria' | 'limite_total';
export type Decisao = { permitido: boolean; motivo: Motivo; restanteMs: number | null; ate?: number };

const extraDe = (p: Politica, alvo: string, dia: string) => p.extra.filter((e) => e.alvo === alvo && e.dia === dia).reduce((n, e) => n + Math.max(0, e.minutos), 0);

/**
 * Decide se a app pode estar aberta agora. uso: milissegundos de hoje por pacote; categorias: categoria de cada
 * pacote. Ordem: nunca bloquear e sempre permitidas; hora de deitar; precisa de autorização; limite da app, da
 * categoria e total (com o tempo extra aprovado para hoje). Devolve também quanto falta no limite mais apertado.
 */
export function decidir(i: { pacote: string; categoria: Categoria; uso: Record<string, number>; categorias: Record<string, Categoria>; politica: Politica | null; agora: number }): Decisao {
  const p = i.politica;
  if (!p || NUNCA_BLOQUEAR.includes(i.pacote) || p.sempre.includes(i.pacote)) return { permitido: true, motivo: p ? 'sempre' : 'livre', restanteMs: null };
  if (dentroDeitar(p.deitar, i.agora)) return { permitido: false, motivo: 'deitar', restanteMs: 0, ate: fimDeitar(p.deitar!, i.agora) };
  if (p.bloqueadas.includes(i.pacote) && !p.autorizadas.includes(i.pacote)) return { permitido: false, motivo: 'bloqueada', restanteMs: 0 };
  const dia = diaDe(i.agora);
  const limites: { motivo: Motivo; restante: number }[] = [];
  const lApp = p.porApp[i.pacote];
  if (typeof lApp === 'number') limites.push({ motivo: 'limite_app', restante: (lApp + extraDe(p, i.pacote, dia)) * 60000 - (i.uso[i.pacote] ?? 0) });
  const lCat = p.porCategoria[i.categoria];
  if (typeof lCat === 'number') {
    const usado = Object.entries(i.uso).filter(([k]) => (i.categorias[k] ?? 'outras') === i.categoria && !p.sempre.includes(k) && !NUNCA_BLOQUEAR.includes(k)).reduce((n, [, v]) => n + v, 0);
    limites.push({ motivo: 'limite_categoria', restante: (lCat + extraDe(p, i.categoria, dia)) * 60000 - usado });
  }
  if (typeof p.total === 'number') {
    const usado = Object.entries(i.uso).filter(([k]) => !p.sempre.includes(k) && !NUNCA_BLOQUEAR.includes(k)).reduce((n, [, v]) => n + v, 0);
    limites.push({ motivo: 'limite_total', restante: (p.total + extraDe(p, 'total', dia)) * 60000 - usado });
  }
  if (!limites.length) return { permitido: true, motivo: 'livre', restanteMs: null };
  const pior = limites.reduce((a, b) => (b.restante < a.restante ? b : a));
  return pior.restante <= 0 ? { permitido: false, motivo: pior.motivo, restanteMs: 0 } : { permitido: true, motivo: 'livre', restanteMs: pior.restante };
}

export function textoMotivo(d: Decisao, nomeApp: string): string {
  switch (d.motivo) {
    case 'deitar': return 'Está na hora de deitar. Só as apps sempre permitidas ficam abertas.';
    case 'bloqueada': return `${nomeApp} precisa de autorização. Pode pedir à família.`;
    case 'limite_app': return `Acabou o tempo de hoje para ${nomeApp}.`;
    case 'limite_categoria': return 'Acabou o tempo de hoje para este tipo de apps.';
    case 'limite_total': return 'Acabou o tempo de ecrã de hoje.';
    default: return d.restanteMs !== null ? `Faltam ${textoMinutos(d.restanteMs)} hoje.` : 'Sem limite.';
  }
}

// ---------------------------------------------------------------- política

export const politicaVazia = (crianca: string, agora = Date.now()): Politica => ({
  v: 1, crianca, actualizada: agora, porApp: {}, porCategoria: {}, total: null, deitar: null, sempre: [], bloqueadas: [], extra: [], autorizadas: [],
});

const minutosValidos = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 24 * 60;
const pacote = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(s) && s.length <= 200;

/** Lê uma política vinda da rede, deixando de fora o que não for válido. Tempo extra com mais de 2 dias sai. */
export function limparPolitica(v: unknown, agora = Date.now()): Politica | null {
  const o = v as any;
  if (!o || o.v !== 1 || typeof o.crianca !== 'string') return null;
  const porApp: Record<string, number> = {};
  for (const [k, n] of Object.entries(o.porApp ?? {})) if (pacote(k) && minutosValidos(n)) porApp[k] = Math.round(n as number);
  const porCategoria: Partial<Record<Categoria, number>> = {};
  for (const [k, n] of Object.entries(o.porCategoria ?? {})) if (CATEGORIAS.includes(k as Categoria) && minutosValidos(n)) porCategoria[k as Categoria] = Math.round(n as number);
  const deitar = o.deitar && HHMM.test(o.deitar.inicio) && HHMM.test(o.deitar.fim) && Array.isArray(o.deitar.dias)
    ? { inicio: o.deitar.inicio, fim: o.deitar.fim, dias: [...new Set((o.deitar.dias as unknown[]).filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))].sort() }
    : null;
  const lista = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter(pacote))].slice(0, 300) : []);
  const hoje = diaDe(agora), ontem = diaDe(agora - 86400_000);
  const extra = Array.isArray(o.extra)
    ? o.extra.filter((e: any) => e && typeof e.alvo === 'string' && minutosValidos(e.minutos) && (e.dia === hoje || e.dia === ontem)).map((e: any) => ({ alvo: e.alvo, minutos: Math.round(e.minutos), dia: e.dia })).slice(0, 50)
    : [];
  return {
    v: 1, crianca: o.crianca, actualizada: Number.isFinite(o.actualizada) ? o.actualizada : 0, porApp, porCategoria,
    total: minutosValidos(o.total) ? Math.round(o.total) : null, deitar, sempre: lista(o.sempre), bloqueadas: lista(o.bloqueadas), extra, autorizadas: lista(o.autorizadas),
  };
}

/** Junta um pedido aprovado à política: autoriza a app ou soma tempo a hoje. */
export function aplicarAprovacao(p: Politica, pedido: { tipo: 'app' | 'tempo'; pacote: string | null; minutos: number | null; categoria?: Categoria | null }, agora = Date.now()): Politica {
  if (pedido.tipo === 'app' && pedido.pacote) return { ...p, actualizada: agora, autorizadas: [...new Set([...p.autorizadas, pedido.pacote])] };
  const m = Math.max(5, Math.min(240, Math.round(pedido.minutos ?? 15)));
  const dia = diaDe(agora);
  // O tempo extra vale para o limite que está a travar: o da app, o da categoria e o total, quando existem.
  const alvos: string[] = [];
  if (pedido.pacote && p.porApp[pedido.pacote] !== undefined) alvos.push(pedido.pacote);
  if (pedido.categoria && p.porCategoria[pedido.categoria] !== undefined) alvos.push(pedido.categoria);
  if (p.total !== null || !alvos.length) alvos.push('total');
  return { ...p, actualizada: agora, extra: [...p.extra, ...alvos.map((alvo) => ({ alvo, minutos: m, dia }))] };
}

/**
 * Parte da política que a criança aceitou: limites (por app, categoria e total), hora de deitar e apps que precisam
 * de autorização valem cada uma só com a sua função aceite. Sem nenhuma, não há regras (null).
 */
export function politicaEfectiva(p: Politica | null, aceites: { limites: boolean; deitar: boolean; aprovacoes: boolean }): Politica | null {
  if (!p || (!aceites.limites && !aceites.deitar && !aceites.aprovacoes)) return null;
  return {
    ...p,
    porApp: aceites.limites ? p.porApp : {},
    porCategoria: aceites.limites ? p.porCategoria : {},
    total: aceites.limites ? p.total : null,
    deitar: aceites.deitar ? p.deitar : null,
    bloqueadas: aceites.aprovacoes ? p.bloqueadas : [],
  };
}
