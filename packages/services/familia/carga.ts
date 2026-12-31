// Família: o que viaja cifrado entre os telefones e a cópia local do que foi recebido (lógica pura, testada em
// __tests__/familia-carga.test.ts). O servidor só vê o tipo (kind), quem enviou e quando; o resto vai na cifra.
import { limitarRaio, pontoValido } from './geo';
import { limparPolitica } from './tempo';
import { CATEGORIAS, FUNCOES, type Categoria, type Funcao, type Lugar, type Papel, type Pedido, type Politica } from './tipos';

export type Kind = 'loc' | 'bat' | 'uso' | 'checkin' | 'sos' | 'pedido' | 'decisao' | 'politica' | 'lugar' | 'alerta' | 'pedir_loc' | 'pedir_checkin' | 'proposta' | 'familia';
export const KINDS: readonly Kind[] = ['loc', 'bat', 'uso', 'checkin', 'sos', 'pedido', 'decisao', 'politica', 'lugar', 'alerta', 'pedir_loc', 'pedir_checkin', 'proposta', 'familia'];

/** Função que o membro tem de ter aceite para enviar cada tipo (o servidor confere o mesmo, migração 010). */
export const FUNCAO_DO_KIND: Partial<Record<Kind, Funcao>> = { loc: 'localizacao', bat: 'bateria', uso: 'uso', alerta: 'lugares' };
/** Só um responsável (organizador ou adulto) envia estes tipos. */
export const SO_RESPONSAVEL: readonly Kind[] = ['decisao', 'politica', 'lugar', 'pedir_loc', 'pedir_checkin', 'proposta', 'familia'];
/** Só uma criança envia pedidos de autorização. */
export const SO_CRIANCA: readonly Kind[] = ['pedido'];

export type Carga =
  | { k: 'loc'; lat: number; lon: number; prec: number | null; t: number }
  | { k: 'bat'; nivel: number; carga: boolean; t: number }
  | { k: 'uso'; dia: string; apps: { p: string; nome: string; cat: Categoria; min: number }[]; t: number }
  | { k: 'checkin'; texto: string; lat: number | null; lon: number | null; t: number }
  | { k: 'sos'; lat: number | null; lon: number | null; prec: number | null; t: number }
  | { k: 'pedido'; id: string; tipo: 'app' | 'tempo'; p: string | null; nome: string | null; cat: Categoria | null; min: number | null; nota: string | null; t: number }
  | { k: 'decisao'; pedido: string; para: string; aprovado: boolean; min: number | null; t: number }
  | { k: 'politica'; politica: Politica; t: number }
  | { k: 'lugar'; lugar: Lugar | null; id: string; t: number }
  | { k: 'alerta'; lugar: string; tipo: 'chegou' | 'saiu'; t: number }
  | { k: 'pedir_loc'; para: string; t: number }
  | { k: 'pedir_checkin'; para: string; t: number }
  | { k: 'proposta'; para: string; funcoes: Funcao[]; retirar: Funcao[]; t: number }
  | { k: 'familia'; nome: string; retencao: number; t: number };

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const txt = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, max) : '');
const idOk = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{4,64}$/.test(x);
const pacote = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(x) && x.length <= 200;
const optNum = (x: unknown) => (num(x) ? x : null);

/** Valida uma carga decifrada. Devolve null para qualquer coisa fora do formato (nada estranho chega à app). */
export function validar(o: any): Carga | null {
  if (!o || typeof o !== 'object' || !KINDS.includes(o.k) || !num(o.t)) return null;
  const t = o.t;
  switch (o.k as Kind) {
    case 'loc': return pontoValido({ lat: o.lat, lon: o.lon }) && (o.prec === null || (num(o.prec) && o.prec >= 0)) ? { k: 'loc', lat: o.lat, lon: o.lon, prec: o.prec ?? null, t } : null;
    case 'bat': return num(o.nivel) && o.nivel >= 0 && o.nivel <= 100 ? { k: 'bat', nivel: Math.round(o.nivel), carga: !!o.carga, t } : null;
    case 'uso': {
      if (typeof o.dia !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.dia) || !Array.isArray(o.apps)) return null;
      const apps = o.apps.filter((a: any) => a && pacote(a.p) && num(a.min) && a.min >= 0 && a.min <= 1440)
        .slice(0, 60).map((a: any) => ({ p: a.p, nome: txt(a.nome, 60) || a.p, cat: CATEGORIAS.includes(a.cat) ? a.cat : 'outras', min: Math.round(a.min) }));
      return { k: 'uso', dia: o.dia, apps, t };
    }
    case 'checkin': return { k: 'checkin', texto: txt(o.texto, 140), lat: optNum(o.lat), lon: optNum(o.lon), t };
    case 'sos': return { k: 'sos', lat: optNum(o.lat), lon: optNum(o.lon), prec: optNum(o.prec), t };
    case 'pedido':
      if (!idOk(o.id) || (o.tipo !== 'app' && o.tipo !== 'tempo')) return null;
      if (o.p !== null && o.p !== undefined && !pacote(o.p)) return null;
      return { k: 'pedido', id: o.id, tipo: o.tipo, p: o.p ?? null, nome: txt(o.nome, 60) || null, cat: CATEGORIAS.includes(o.cat) ? o.cat : null, min: num(o.min) ? Math.max(5, Math.min(240, Math.round(o.min))) : null, nota: txt(o.nota, 200) || null, t };
    case 'decisao': return idOk(o.pedido) && typeof o.para === 'string' ? { k: 'decisao', pedido: o.pedido, para: o.para, aprovado: o.aprovado === true, min: num(o.min) ? Math.round(o.min) : null, t } : null;
    case 'politica': { const p = limparPolitica(o.politica, t); return p ? { k: 'politica', politica: p, t } : null; }
    case 'lugar': {
      if (!idOk(o.id)) return null;
      if (o.lugar === null) return { k: 'lugar', lugar: null, id: o.id, t };
      const g = o.lugar;
      if (!g || g.id !== o.id || !pontoValido({ lat: g.lat, lon: g.lon })) return null;
      return { k: 'lugar', id: o.id, t, lugar: { id: o.id, nome: txt(g.nome, 40) || 'Lugar', lat: g.lat, lon: g.lon, raio: limitarRaio(g.raio), chegada: g.chegada !== false, saida: g.saida !== false, membros: Array.isArray(g.membros) ? g.membros.filter((m: unknown) => typeof m === 'string').slice(0, 50) : [] } };
    }
    case 'alerta': return idOk(o.lugar) && (o.tipo === 'chegou' || o.tipo === 'saiu') ? { k: 'alerta', lugar: o.lugar, tipo: o.tipo, t } : null;
    case 'pedir_loc': return typeof o.para === 'string' ? { k: 'pedir_loc', para: o.para, t } : null;
    case 'pedir_checkin': return typeof o.para === 'string' ? { k: 'pedir_checkin', para: o.para, t } : null;
    case 'proposta': {
      if (typeof o.para !== 'string' || !Array.isArray(o.funcoes)) return null;
      const so = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter((f: unknown) => FUNCOES.includes(f as Funcao)))] as Funcao[] : []);
      const funcoes = so(o.funcoes); const retirar = so(o.retirar).filter((f) => !funcoes.includes(f));
      return funcoes.length || retirar.length ? { k: 'proposta', para: o.para, funcoes, retirar, t } : null;
    }
    case 'familia': return { k: 'familia', nome: txt(o.nome, 40) || 'Família', retencao: num(o.retencao) ? Math.max(1, Math.min(30, Math.round(o.retencao))) : 7, t };
  }
}

// ---------------------------------------------------------------- cópia local

export type Local = { lat: number; lon: number; prec: number | null; t: number };
export type Dados = {
  nome: string;
  retencao: number;
  ultimas: Record<string, Local>;
  historico: Record<string, { lat: number; lon: number; t: number }[]>;
  bateria: Record<string, { nivel: number; carga: boolean; t: number }>;
  uso: Record<string, { dia: string; apps: { p: string; nome: string; cat: Categoria; min: number }[]; t: number }>;
  checkins: { de: string; texto: string; lat: number | null; lon: number | null; t: number }[];
  sos: { de: string; lat: number | null; lon: number | null; prec: number | null; t: number }[];
  pedidos: Pedido[];
  lugares: Record<string, { lugar: Lugar | null; t: number }>;
  politicas: Record<string, Politica>;
  alertas: { de: string; lugar: string; tipo: 'chegou' | 'saiu'; t: number }[];
  /** Pedidos dirigidos a mim: localização agora, "cheguei bem" e propostas de partilha. */
  pedidosLoc: { de: string; t: number }[];
  pedidosCheckin: { de: string; t: number }[];
  propostas: { de: string; funcoes: Funcao[]; t: number }[];
  /** Funções que um responsável deixou de pedir, por aplicar no meu consentimento. */
  retiradas: { de: string; funcoes: Funcao[]; t: number }[];
};

export const dadosVazios = (): Dados => ({
  nome: 'Família', retencao: 7, ultimas: {}, historico: {}, bateria: {}, uso: {}, checkins: [], sos: [], pedidos: [], lugares: {}, politicas: {}, alertas: [], pedidosLoc: [], pedidosCheckin: [], propostas: [], retiradas: [],
});

export type Recebido = { de: string; papelDe: Papel; carga: Carga };
export type Efeito =
  | { tipo: 'sos'; de: string }
  | { tipo: 'alerta'; de: string; lugar: string; evento: 'chegou' | 'saiu' }
  | { tipo: 'checkin'; de: string }
  | { tipo: 'pedido'; de: string; id: string }
  | { tipo: 'decisao'; aprovado: boolean; pedido: string }
  | { tipo: 'pedir_loc'; de: string }
  | { tipo: 'pedir_checkin'; de: string }
  | { tipo: 'proposta'; de: string }
  | { tipo: 'retirada'; de: string }
  | { tipo: 'politica' };

const ultimos = <T,>(a: T[], n: number) => (a.length > n ? a.slice(-n) : a);
const DIA = 86400_000;

/**
 * Junta uma carga recebida à cópia local. Recusa o que o remetente não pode enviar (por exemplo uma política vinda
 * de uma criança). euId: a conta deste telefone, para os pedidos dirigidos a mim. Devolve os efeitos para avisos.
 */
export function aplicar(d: Dados, r: Recebido, euId: string): { dados: Dados; efeitos: Efeito[] } {
  const c = r.carga;
  const responsavel = r.papelDe === 'organizador' || r.papelDe === 'adulto';
  if (SO_RESPONSAVEL.includes(c.k) && !responsavel) return { dados: d, efeitos: [] };
  if (SO_CRIANCA.includes(c.k) && r.papelDe !== 'crianca') return { dados: d, efeitos: [] };
  const n: Dados = { ...d };
  const ef: Efeito[] = [];
  switch (c.k) {
    case 'loc': {
      const antes = d.ultimas[r.de];
      if (!antes || antes.t <= c.t) n.ultimas = { ...d.ultimas, [r.de]: { lat: c.lat, lon: c.lon, prec: c.prec, t: c.t } };
      n.historico = { ...d.historico, [r.de]: ultimos([...(d.historico[r.de] ?? []), { lat: c.lat, lon: c.lon, t: c.t }].sort((a, b) => a.t - b.t), 2000) };
      break;
    }
    case 'bat': if (!d.bateria[r.de] || d.bateria[r.de].t <= c.t) n.bateria = { ...d.bateria, [r.de]: { nivel: c.nivel, carga: c.carga, t: c.t } }; break;
    case 'uso': if (!d.uso[r.de] || d.uso[r.de].t <= c.t) n.uso = { ...d.uso, [r.de]: { dia: c.dia, apps: c.apps, t: c.t } }; break;
    case 'checkin': n.checkins = ultimos([...d.checkins, { de: r.de, texto: c.texto, lat: c.lat, lon: c.lon, t: c.t }], 100); ef.push({ tipo: 'checkin', de: r.de }); break;
    case 'sos':
      n.sos = ultimos([...d.sos, { de: r.de, lat: c.lat, lon: c.lon, prec: c.prec, t: c.t }], 50);
      if (c.lat !== null && c.lon !== null) n.ultimas = { ...d.ultimas, [r.de]: { lat: c.lat, lon: c.lon, prec: c.prec, t: c.t } };
      ef.push({ tipo: 'sos', de: r.de });
      break;
    case 'pedido':
      if (d.pedidos.some((p) => p.id === c.id)) break;
      n.pedidos = ultimos([...d.pedidos, { id: c.id, de: r.de, tipo: c.tipo, pacote: c.p, nomeApp: c.nome, minutos: c.min, nota: c.nota, em: c.t, aprovado: null, categoria: c.cat }], 200);
      ef.push({ tipo: 'pedido', de: r.de, id: c.id });
      break;
    case 'decisao': {
      const i = d.pedidos.findIndex((p) => p.id === c.pedido && p.de === c.para);
      if (i < 0 || d.pedidos[i].aprovado !== null) break;
      n.pedidos = d.pedidos.map((p, k) => (k === i ? { ...p, aprovado: c.aprovado, decididoPor: r.de, minutos: c.min ?? p.minutos } : p));
      if (c.para === euId) ef.push({ tipo: 'decisao', aprovado: c.aprovado, pedido: c.pedido });
      break;
    }
    case 'politica': {
      const antes = d.politicas[c.politica.crianca];
      if (antes && antes.actualizada > c.politica.actualizada) break;
      n.politicas = { ...d.politicas, [c.politica.crianca]: c.politica };
      if (c.politica.crianca === euId) ef.push({ tipo: 'politica' });
      break;
    }
    case 'lugar': {
      const antes = d.lugares[c.id];
      if (antes && antes.t > c.t) break;
      n.lugares = { ...d.lugares, [c.id]: { lugar: c.lugar, t: c.t } };
      break;
    }
    case 'alerta': n.alertas = ultimos([...d.alertas, { de: r.de, lugar: c.lugar, tipo: c.tipo, t: c.t }], 200); ef.push({ tipo: 'alerta', de: r.de, lugar: c.lugar, evento: c.tipo }); break;
    case 'pedir_loc': if (c.para === euId) { n.pedidosLoc = ultimos([...d.pedidosLoc, { de: r.de, t: c.t }], 20); ef.push({ tipo: 'pedir_loc', de: r.de }); } break;
    case 'pedir_checkin': if (c.para === euId) { n.pedidosCheckin = ultimos([...d.pedidosCheckin, { de: r.de, t: c.t }], 20); ef.push({ tipo: 'pedir_checkin', de: r.de }); } break;
    case 'proposta':
      if (c.para !== euId) break;
      if (c.funcoes.length) { n.propostas = ultimos([...d.propostas.filter((p) => p.de !== r.de), { de: r.de, funcoes: c.funcoes, t: c.t }], 20); ef.push({ tipo: 'proposta', de: r.de }); }
      if (c.retirar.length) {
        n.propostas = n.propostas.map((p) => ({ ...p, funcoes: p.funcoes.filter((f) => !c.retirar.includes(f)) })).filter((p) => p.funcoes.length);
        n.retiradas = ultimos([...(d.retiradas ?? []), { de: r.de, funcoes: c.retirar, t: c.t }], 20);
        ef.push({ tipo: 'retirada', de: r.de });
      }
      break;
    case 'familia': n.nome = c.nome; n.retencao = c.retencao; break;
  }
  return { dados: n, efeitos: ef };
}

/** Lugares em vigor (sem os apagados), por nome. */
export const lugaresActivos = (d: Dados): Lugar[] => Object.values(d.lugares).map((x) => x.lugar).filter((g): g is Lugar => !!g).sort((a, b) => a.nome.localeCompare(b.nome));

/**
 * Retenção: a localização (última e histórico) guarda `retencao` dias (7 por omissão); avisos, check-ins, SOS e
 * pedidos guardam 30 dias; o uso só o de hoje e de ontem; pedidos de localização e check-in, 1 dia.
 */
export function podar(d: Dados, agora = Date.now()): Dados {
  const dias = Math.max(1, Math.min(30, d.retencao || 7));
  const limLoc = agora - dias * DIA;
  const lim30 = agora - 30 * DIA;
  const historico: Dados['historico'] = {};
  for (const [k, v] of Object.entries(d.historico)) { const f = v.filter((x) => x.t >= limLoc); if (f.length) historico[k] = f; }
  const ultimas: Dados['ultimas'] = {};
  for (const [k, v] of Object.entries(d.ultimas)) if (v.t >= limLoc) ultimas[k] = v;
  const uso: Dados['uso'] = {};
  for (const [k, v] of Object.entries(d.uso)) if (v.t >= agora - 2 * DIA) uso[k] = v;
  return {
    ...d, historico, ultimas, uso,
    checkins: d.checkins.filter((x) => x.t >= lim30), sos: d.sos.filter((x) => x.t >= lim30), alertas: d.alertas.filter((x) => x.t >= lim30),
    pedidos: d.pedidos.filter((p) => p.em >= lim30), pedidosLoc: d.pedidosLoc.filter((x) => x.t >= agora - DIA), pedidosCheckin: d.pedidosCheckin.filter((x) => x.t >= agora - DIA),
    propostas: d.propostas.filter((x) => x.t >= lim30), retiradas: (d.retiradas ?? []).filter((x) => x.t >= lim30),
  };
}

/** Apaga tudo o que veio de um membro (quando sai ou é removido). */
export function esquecer(d: Dados, userId: string): Dados {
  const tira = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== userId));
  return {
    ...d, ultimas: tira(d.ultimas), historico: tira(d.historico), bateria: tira(d.bateria), uso: tira(d.uso), politicas: tira(d.politicas),
    checkins: d.checkins.filter((x) => x.de !== userId), sos: d.sos.filter((x) => x.de !== userId), alertas: d.alertas.filter((x) => x.de !== userId),
    pedidos: d.pedidos.filter((x) => x.de !== userId), pedidosLoc: d.pedidosLoc.filter((x) => x.de !== userId), pedidosCheckin: d.pedidosCheckin.filter((x) => x.de !== userId),
    propostas: d.propostas.filter((x) => x.de !== userId), retiradas: (d.retiradas ?? []).filter((x) => x.de !== userId),
  };
}

/** Lê a cópia local guardada, completando o que faltar. */
export function limparDados(v: unknown): Dados {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Dados>;
  const base = dadosVazios();
  const obj = <K extends keyof Dados>(k: K) => (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? o[k] : base[k]) as Dados[K];
  const arr = <K extends keyof Dados>(k: K) => (Array.isArray(o[k]) ? o[k] : base[k]) as Dados[K];
  return {
    nome: typeof o.nome === 'string' ? o.nome : base.nome, retencao: num(o.retencao) ? o.retencao : 7,
    ultimas: obj('ultimas'), historico: obj('historico'), bateria: obj('bateria'), uso: obj('uso'), lugares: obj('lugares'), politicas: obj('politicas'),
    checkins: arr('checkins'), sos: arr('sos'), pedidos: arr('pedidos'), alertas: arr('alertas'), pedidosLoc: arr('pedidosLoc'), pedidosCheckin: arr('pedidosCheckin'), propostas: arr('propostas'), retiradas: arr('retiradas'),
  };
}
