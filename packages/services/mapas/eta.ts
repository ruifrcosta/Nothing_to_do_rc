/*
 * Hora de chegada com a hora de partida: perfis de velocidade por classe de estrada e hora da semana (168 horas,
 * segunda às 0 h é a hora 0). O perfil por omissão é uma estimativa escrita à mão para Luanda (horas de ponta das
 * 6 às 9 e das 16 às 19 nos dias úteis), marcado como tal; o perfil medido vem da agregação da multidão
 * (py/mapas/mapas/transito.py) quando houver amostras suficientes. Igual a py/mapas/mapas/eta.py.
 */

export type Classe = 'autoestrada' | 'principal' | 'secundaria' | 'local' | 'servico';
export const CLASSES: Classe[] = ['autoestrada', 'principal', 'secundaria', 'local', 'servico'];

export type Perfil = {
  versao: 1;
  /** 'omissao': estimativa sem medições; 'multidao': agregado de amostras anónimas. */
  fonte: 'omissao' | 'multidao';
  regiao: string;
  classes: Record<Classe, { livreKmh: number; factores: number[] }>;
};

/** Classe da app a partir da etiqueta highway do OpenStreetMap. */
export function classeDeHighway(h: string | undefined | null): Classe {
  const v = String(h ?? '').replace(/_link$/, '');
  if (v === 'motorway' || v === 'trunk') return 'autoestrada';
  if (v === 'primary') return 'principal';
  if (v === 'secondary' || v === 'tertiary') return 'secundaria';
  if (v === 'service' || v === 'track' || v === 'path') return 'servico';
  return 'local';
}

/** Hora da semana de uma data no fuso do telefone: segunda 0 h é 0, domingo 23 h é 167. */
export function horaSemana(d: Date): number {
  return ((d.getDay() + 6) % 7) * 24 + d.getHours();
}

const LIVRE: Record<Classe, number> = { autoestrada: 90, principal: 60, secundaria: 45, local: 30, servico: 15 };
/** Quanto cada classe sente a hora de ponta (as vias principais sentem mais). */
const SENSIBILIDADE: Record<Classe, number> = { autoestrada: 1, principal: 1, secundaria: 0.8, local: 0.5, servico: 0.2 };

/** Factor de um dia útil, hora a hora, para a sensibilidade 1. */
const UTIL = [1, 1, 1, 1, 1, 0.9, 0.65, 0.5, 0.5, 0.65, 0.8, 0.8, 0.75, 0.75, 0.8, 0.75, 0.6, 0.5, 0.5, 0.6, 0.8, 0.9, 0.95, 1];
const SABADO = [1, 1, 1, 1, 1, 1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.75, 0.75, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.85, 0.9, 0.9, 0.95, 1];
const DOMINGO = [1, 1, 1, 1, 1, 1, 1, 0.95, 0.95, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.95, 0.95, 1, 1];

const arred = (x: number) => Math.round(x * 1000) / 1000;

/** Perfil por omissão (estimativa): o mesmo que py/mapas gera em perfil_por_omissao(). */
export function perfilPorOmissao(regiao = 'Luanda'): Perfil {
  const dias = [UTIL, UTIL, UTIL, UTIL, UTIL, SABADO, DOMINGO];
  const classes = {} as Perfil['classes'];
  for (const c of CLASSES) {
    const s = SENSIBILIDADE[c];
    classes[c] = { livreKmh: LIVRE[c], factores: dias.flatMap((d) => d.map((f) => arred(1 - (1 - f) * s))) };
  }
  return { versao: 1, fonte: 'omissao', regiao, classes };
}

/** Perfil válido lido de um ficheiro ou do servidor, ou null. */
export function lerPerfil(v: unknown): Perfil | null {
  const p = v as Perfil;
  if (!p || p.versao !== 1 || !p.classes) return null;
  for (const c of CLASSES) {
    const k = p.classes[c];
    if (!k || !(k.livreKmh > 0) || !Array.isArray(k.factores) || k.factores.length !== 168 || k.factores.some((f) => !(f > 0 && f <= 1.5))) return null;
  }
  return p;
}

export type Troco = { metros: number; classe: Classe };

/** Segundos de viagem por troços, a avançar o relógio a partir da partida (ms desde 1970). */
export function etaPorTrocos(trocos: Troco[], partidaMs: number, perfil: Perfil): number {
  let t = partidaMs;
  for (const tr of trocos) {
    const k = perfil.classes[tr.classe] ?? perfil.classes.local;
    const v = (k.livreKmh * k.factores[horaSemana(new Date(t))]) / 3.6;
    t += (tr.metros / Math.max(0.5, v)) * 1000;
  }
  return (t - partidaMs) / 1000;
}

/**
 * Segundos de viagem a partir da duração em trânsito livre dada pelo motor de rotas (o OSRM não conhece o
 * trânsito). Em cada hora, um segundo real gasta `factor` segundos de trânsito livre.
 */
export function etaDeDuracao(livreS: number, partidaMs: number, perfil: Perfil, classe: Classe = 'principal'): number {
  const k = perfil.classes[classe] ?? perfil.classes.principal;
  let resta = Math.max(0, livreS), t = partidaMs, guarda = 0;
  while (resta > 1e-6 && guarda++ < 24 * 14) {
    const d = new Date(t);
    const fimHora = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
    const f = Math.max(0.05, k.factores[horaSemana(d)]);
    const realDisponivel = (fimHora - t) / 1000;
    const gasto = realDisponivel * f;
    if (gasto >= resta) { t += (resta / f) * 1000; resta = 0; } else { resta -= gasto; t = fimHora; }
  }
  return (t - partidaMs) / 1000;
}

/** "14:35" (24 horas) ou "2:35" com a marca da tarde, conforme o relógio da pessoa. */
export function fmtHora(ms: number, relogio24 = true): string {
  const d = new Date(ms);
  const h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
  if (relogio24) return `${String(h).padStart(2, '0')}:${m}`;
  const h12 = h % 12 || 12;
  return `${h12}:${m} ${h < 12 ? 'da manhã' : h < 19 ? 'da tarde' : 'da noite'}`;
}
