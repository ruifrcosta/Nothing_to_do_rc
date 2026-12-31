// Família: máquina de estados do consentimento (lógica pura, testada em __tests__/familia-consentimento.test.ts).
//
// Regras (docs/FAMILIA.md, secção Consentimento):
// * Só o próprio membro passa uma função a "aceite", no seu telefone. Um responsável só pode pedir ou deixar de pedir.
// * A um adulto só se pedem as funções de FUNCOES_ADULTO, e só o organizador pede. Um adulto pode oferecer-se.
// * O membro pode pausar, parar ou sair a qualquer momento. Numa criança, pausar, parar e sair avisam sempre os
//   responsáveis (nunca é bloqueado em silêncio, nunca é escondido). Num adulto não há aviso.
// * Depois de uma recusa, o mesmo pedido só volta a poder ser feito passadas 24 horas (para não insistir).
// * Uma pausa com hora de fim volta a "aceite" sozinha quando a hora passa.
import { FUNCOES, FUNCOES_ADULTO, type Consentimento, type EstadoConsentimento, type Funcao, type Papel } from './tipos';

export const ESPERA_NOVO_PEDIDO_MS = 24 * 3600_000;
/** A pausa mais longa que se pode marcar com hora de fim (7 dias). Sem hora de fim, dura até retomar. */
export const PAUSA_MAX_MS = 7 * 86400_000;

/** Quem faz a acção: o próprio membro ou um responsável (organizador ou adulto) da família. */
export type Actor = { userId: string; papel: Papel };

export type Accao =
  | { tipo: 'pedir'; por: Actor }
  | { tipo: 'retirar_pedido'; por: Actor }
  | { tipo: 'aceitar' }
  | { tipo: 'oferecer' }
  | { tipo: 'recusar' }
  | { tipo: 'pausar'; ate?: number | null }
  | { tipo: 'retomar' }
  | { tipo: 'parar' }
  | { tipo: 'sair' };

export type Aviso = { para: 'responsaveis' | 'membro'; tipo: 'pedido' | 'aceitou' | 'recusou' | 'pausou' | 'retomou' | 'parou' | 'saiu' | 'retirado'; funcao: Funcao };

export type Resultado =
  | { ok: true; consentimento: Consentimento; avisos: Aviso[] }
  | { ok: false; erro: string };

export const novo = (funcao: Funcao, em = 0): Consentimento => ({ funcao, estado: 'nao_pedido', em });

/** A função pode ser pedida a alguém com este papel? */
export function funcaoPermitida(papel: Papel, funcao: Funcao): boolean {
  return papel === 'crianca' ? FUNCOES.includes(funcao) : FUNCOES_ADULTO.includes(funcao);
}

/** Pode este actor pedir esta função a este membro? */
export function podePedir(actor: Actor, membro: { userId: string; papel: Papel }, funcao: Funcao): string | null {
  if (actor.userId === membro.userId) return 'Para partilhar algo seu, use Oferecer.';
  if (actor.papel === 'crianca') return 'Uma criança não pode pedir partilhas a outras pessoas.';
  if (!funcaoPermitida(membro.papel, funcao)) return 'Esta função é só para crianças.';
  if (membro.papel !== 'crianca' && actor.papel !== 'organizador') return 'Só o organizador pode pedir partilhas a um adulto.';
  if (membro.papel === 'organizador') return 'O organizador decide sozinho o que partilha.';
  return null;
}

/** Estado efectivo agora: uma pausa com hora de fim já passada conta como aceite. */
export function efectivo(c: Consentimento, agora = Date.now()): EstadoConsentimento {
  if (c.estado === 'pausado' && typeof c.ate === 'number' && c.ate <= agora) return 'aceite';
  return c.estado;
}

const aviso = (papel: Papel, tipo: Aviso['tipo'], funcao: Funcao): Aviso[] => (papel === 'crianca' ? [{ para: 'responsaveis', tipo, funcao }] : []);

/**
 * Aplica uma acção. membro: o dono do consentimento. As acções do membro (aceitar, oferecer, recusar, pausar,
 * retomar, parar, sair) só podem vir do telefone dele; quem chama garante isso (o servidor também, pela RLS).
 */
export function aplicar(c: Consentimento, accao: Accao, membro: { userId: string; papel: Papel }, agora = Date.now()): Resultado {
  const estado = efectivo(c, agora);
  const ok = (estadoNovo: EstadoConsentimento, avisos: Aviso[], extra: Partial<Consentimento> = {}): Resultado => ({
    ok: true, consentimento: { funcao: c.funcao, estado: estadoNovo, em: agora, ate: null, pedidoPor: null, ...extra }, avisos,
  });
  if (estado === 'terminado' && accao.tipo !== 'pedir') return { ok: false, erro: 'Esta pessoa saiu da família.' };
  switch (accao.tipo) {
    case 'pedir': {
      const e = podePedir(accao.por, membro, c.funcao);
      if (e) return { ok: false, erro: e };
      if (estado === 'aceite' || estado === 'pausado') return { ok: false, erro: 'Já está a ser partilhado ou em pausa por decisão da pessoa.' };
      if (estado === 'pedido') return { ok: false, erro: 'Já foi pedido. Espere pela resposta.' };
      if (estado === 'recusado' && agora - c.em < ESPERA_NOVO_PEDIDO_MS) return { ok: false, erro: 'Esta pessoa recusou há pouco tempo. Pode voltar a pedir amanhã.' };
      return ok('pedido', [{ para: 'membro', tipo: 'pedido', funcao: c.funcao }], { pedidoPor: accao.por.userId });
    }
    case 'retirar_pedido': {
      if (accao.por.papel === 'crianca' || accao.por.userId === membro.userId) return { ok: false, erro: 'Só um responsável pode deixar de pedir.' };
      if (estado === 'nao_pedido') return { ok: false, erro: 'Nada a retirar.' };
      // Um responsável pode sempre reduzir o que vê: deixa de pedir, e a partilha pára no telefone do membro.
      return ok('nao_pedido', [{ para: 'membro', tipo: 'retirado', funcao: c.funcao }]);
    }
    case 'aceitar':
      if (estado !== 'pedido' && estado !== 'recusado') return { ok: false, erro: 'Não há nenhum pedido para aceitar.' };
      if (!funcaoPermitida(membro.papel, c.funcao)) return { ok: false, erro: 'Esta função não se aplica a si.' };
      return ok('aceite', aviso(membro.papel, 'aceitou', c.funcao));
    case 'oferecer':
      if (!funcaoPermitida(membro.papel, c.funcao)) return { ok: false, erro: 'Esta função não se aplica a si.' };
      if (estado === 'aceite') return { ok: false, erro: 'Já está a partilhar.' };
      return ok('aceite', aviso(membro.papel, 'aceitou', c.funcao));
    case 'recusar':
      if (estado !== 'pedido') return { ok: false, erro: 'Não há nenhum pedido para recusar.' };
      return ok('recusado', aviso(membro.papel, 'recusou', c.funcao));
    case 'pausar': {
      if (estado !== 'aceite') return { ok: false, erro: 'Só se pausa o que está a ser partilhado.' };
      const ate = typeof accao.ate === 'number' ? accao.ate : null;
      if (ate !== null && (ate <= agora || ate - agora > PAUSA_MAX_MS)) return { ok: false, erro: 'Escolha uma pausa entre agora e 7 dias.' };
      return ok('pausado', aviso(membro.papel, 'pausou', c.funcao), { ate });
    }
    case 'retomar':
      if (estado !== 'pausado') return { ok: false, erro: 'Não está em pausa.' };
      return ok('aceite', aviso(membro.papel, 'retomou', c.funcao));
    case 'parar':
      if (estado !== 'aceite' && estado !== 'pausado') return { ok: false, erro: 'Não está a ser partilhado.' };
      return ok('recusado', aviso(membro.papel, 'parou', c.funcao));
    case 'sair':
      return ok('terminado', aviso(membro.papel, 'saiu', c.funcao));
  }
}

/** Dependências: avisos de lugares precisam da localização. */
const PRECISA: Partial<Record<Funcao, Funcao>> = { lugares: 'localizacao' };

/** A função está activa (aceite, não em pausa, e com as funções de que depende também activas)? */
export function activa(lista: Consentimento[], funcao: Funcao, agora = Date.now()): boolean {
  const c = lista.find((x) => x.funcao === funcao);
  if (!c || efectivo(c, agora) !== 'aceite') return false;
  const dep = PRECISA[funcao];
  return dep ? activa(lista, dep, agora) : true;
}

/** Funções activas agora, por ordem. */
export const activas = (lista: Consentimento[], agora = Date.now()): Funcao[] => FUNCOES.filter((f) => activa(lista, f, agora));

/** Pedidos à espera de resposta do membro. */
export const pendentes = (lista: Consentimento[], agora = Date.now()): Consentimento[] => lista.filter((c) => efectivo(c, agora) === 'pedido');

/** Sair da família: todas as funções terminam; avisos (de uma criança) juntos num só por função. */
export function sairDeTudo(lista: Consentimento[], membro: { userId: string; papel: Papel }, agora = Date.now()): { lista: Consentimento[]; avisos: Aviso[] } {
  const out: Consentimento[] = [];
  const avisos: Aviso[] = [];
  for (const f of FUNCOES) {
    const c = lista.find((x) => x.funcao === f) ?? novo(f, agora);
    const r = aplicar(c, { tipo: 'sair' }, membro, agora);
    if (r.ok) {
      out.push(r.consentimento);
      if (efectivo(c, agora) === 'aceite' || efectivo(c, agora) === 'pausado') avisos.push(...r.avisos);
    } else out.push(c);
  }
  if (membro.papel === 'crianca' && !avisos.length) avisos.push({ para: 'responsaveis', tipo: 'saiu', funcao: 'localizacao' });
  return { lista: out, avisos };
}

/** Lê uma lista vinda do servidor ou do armazenamento, deixando de fora o que não for válido. */
export function limparLista(v: unknown): Consentimento[] {
  if (!Array.isArray(v)) return [];
  const estados: EstadoConsentimento[] = ['nao_pedido', 'pedido', 'aceite', 'recusado', 'pausado', 'terminado'];
  const out = new Map<Funcao, Consentimento>();
  for (const x of v as any[]) {
    if (!x || !FUNCOES.includes(x.funcao) || !estados.includes(x.estado)) continue;
    const em = Number(x.em);
    out.set(x.funcao, {
      funcao: x.funcao, estado: x.estado, em: Number.isFinite(em) ? em : 0,
      ate: typeof x.ate === 'number' && Number.isFinite(x.ate) ? x.ate : null,
      pedidoPor: typeof x.pedidoPor === 'string' ? x.pedidoPor : null,
    });
  }
  return [...out.values()];
}

/** Texto do aviso para a notificação do responsável. */
export function textoAviso(nome: string, a: Aviso, nomeFuncao: (f: Funcao) => string): string {
  const f = nomeFuncao(a.funcao).toLowerCase();
  switch (a.tipo) {
    case 'pedido': return `${nome} pediu-lhe para partilhar: ${f}.`;
    case 'aceitou': return `${nome} aceitou partilhar: ${f}.`;
    case 'recusou': return `${nome} recusou partilhar: ${f}.`;
    case 'pausou': return `${nome} pôs em pausa: ${f}.`;
    case 'retomou': return `${nome} voltou a partilhar: ${f}.`;
    case 'parou': return `${nome} deixou de partilhar: ${f}.`;
    case 'saiu': return `${nome} saiu da família.`;
    case 'retirado': return `Deixou de lhe ser pedido: ${f}.`;
  }
}

/**
 * Mudanças entre duas leituras dos consentimentos de um membro, como avisos para os responsáveis. Só para crianças
 * (os adultos decidem sem avisar ninguém). Serve ao telefone do responsável para notificar quando sincroniza.
 */
export function mudancas(antes: Consentimento[], depois: Consentimento[], papel: Papel, agora = Date.now()): Aviso[] {
  if (papel !== 'crianca') return [];
  const out: Aviso[] = [];
  for (const d of depois) {
    const a = antes.find((x) => x.funcao === d.funcao);
    const ea = a ? efectivo(a, agora) : 'nao_pedido';
    const ed = efectivo(d, agora);
    if (ea === ed) continue;
    if (ed === 'aceite') out.push({ para: 'responsaveis', tipo: ea === 'pausado' ? 'retomou' : 'aceitou', funcao: d.funcao });
    else if (ed === 'pausado') out.push({ para: 'responsaveis', tipo: 'pausou', funcao: d.funcao });
    else if (ed === 'recusado') out.push({ para: 'responsaveis', tipo: ea === 'aceite' || ea === 'pausado' ? 'parou' : 'recusou', funcao: d.funcao });
    else if (ed === 'terminado' && !out.some((x) => x.tipo === 'saiu')) out.push({ para: 'responsaveis', tipo: 'saiu', funcao: d.funcao });
  }
  return out;
}
