// Família: estado da app, acções e sincronização com o Neon. A lógica de regras está nos ficheiros puros
// (consentimento.ts, carga.ts, tempo.ts, geo.ts, cripto.ts); aqui junta-se o servidor, o cofre e o módulo nativo.
//
// Ciclo de sincronização (sincronizar): membros e consentimentos; chaves públicas da Família (fixadas no primeiro
// uso, como nas Conversas, ou a do convite); envelopes novos decifrados e juntos à cópia local; retenção; o que este telefone tem de fazer (regras da
// criança, pedidos de localização, funções retiradas); fila do serviço nativo; tempo de ecrã; serviço ligado só com
// funções aceites. Corre ao abrir a app, ao voltar à frente, de 2 em 2 minutos com a app à frente e quando o serviço
// nativo junta uma posição.
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { load, save } from '@nothing/core/storage';
import { SOLO } from '@nothing/core/solo';
import { standaloneInstalled } from '@nothing/core/tasks';
import { currentUser, refreshSession } from '../neon';
import { aplicar as aplicarAccao, activa, mudancas, novo, textoAviso, type Accao } from './consentimento';
import { aplicar as aplicarCarga, dadosVazios, esquecer, limparDados, lugaresActivos, podar, validar, type Carga, type Dados, type Efeito } from './carga';
import { codigoVerificacao, decifrar, cifrar, novaCadeia, precisaRodar, selarLocal, abrirLocal, type CadeiaAlheia, type CadeiaPropria } from './cripto';
import { criarConvite, ligacao, resumoSegredo, type Convite } from './convite';
import { chaveLocal, identidade } from './identidade';
import { aplicarRegras, eventosUso, iniciarServico, infoApps, lerPendentes, pararServico, posicaoAgora, aoPendente, type Pendente } from './nativo';
import * as srv from './servidor';
import { agregar, aplicarAprovacao, inicioDoDia, diaDe, politicaEfectiva } from './tempo';
import { NOME_FUNCAO, type Consentimento, type Funcao, type Lugar, type Membro, type Papel, type Pedido, type Politica } from './tipos';
import { avisar } from './avisos';

export type FamiliaLocal = { id: string; papel: Papel; entrouEm: number; retencao: number; membros: Membro[]; consentimentos: Record<string, Consentimento[]> };
export type EstadoServidor = 'ok' | 'sem-migracao' | 'offline' | 'sem-sessao' | 'desconhecido';
export type Estado = {
  pronto: boolean;
  conta: { id: string; email: string; nome: string | null } | null;
  familias: FamiliaLocal[];
  actual: string | null;
  dados: Record<string, Dados>;
  servidor: EstadoServidor;
  erro: string | null;
  ultima: number | null;
  aSincronizar: boolean;
  /** Chaves e cópia local guardadas no cofre do Android (Keystore). */
  protegida: boolean;
};

type Meta = {
  familias: FamiliaLocal[];
  actual: string | null;
  cursores: Record<string, number>;
  /** Chave fixada de cada conta (primeiro uso, ou a do convite). */
  pins: Record<string, string>;
  /** Contas cuja chave mudou e esperam confirmação. */
  mudou: Record<string, string>;
  ultimoUso: Record<string, number>;
  conta: Estado['conta'];
};
type Cadeias = { propria: CadeiaPropria | null; alheias: Record<string, CadeiaAlheia> };

const META = 'familia:meta';
const META_VAZIA: Meta = { familias: [], actual: null, cursores: {}, pins: {}, mudou: {}, ultimoUso: {}, conta: null };
const INTERVALO_MS = 2 * 60_000;
const USO_CADA_MS = 30 * 60_000;

let estado: Estado = { pronto: false, conta: null, familias: [], actual: null, dados: {}, servidor: 'desconhecido', erro: null, ultima: null, aSincronizar: false, protegida: false };
let meta: Meta = META_VAZIA;
const ouvintes = new Set<() => void>();
const mudar = (p: Partial<Estado>) => { estado = { ...estado, ...p }; ouvintes.forEach((f) => f()); };
export const lerEstado = () => estado;

export function useFamilia(): Estado {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    ouvintes.add(f);
    return () => { ouvintes.delete(f); };
  }, []);
  return estado;
}

async function guardarMeta() {
  meta = { ...meta, familias: estado.familias, actual: estado.actual, conta: estado.conta };
  await save(META, meta);
}

// ---------------------------------------------------------------- cópia local cifrada

async function lerSelado<T>(chave: string, vazio: T): Promise<T> {
  const k = await chaveLocal();
  if (!k) return vazio;
  const raw = await load<string>(chave, '');
  const txt = raw ? abrirLocal(raw, k.chave) : null;
  if (!txt) return vazio;
  try { return JSON.parse(txt) as T; } catch { return vazio; }
}
async function guardarSelado(chave: string, valor: unknown) {
  const k = await chaveLocal();
  if (!k) return;
  await save(chave, selarLocal(JSON.stringify(valor), k.chave));
}
const chaveDados = (fid: string) => `familia:dados:${fid}`;
const chaveCadeias = (fid: string) => `familia:cadeias:${fid}`;
const lerCadeias = (fid: string) => lerSelado<Cadeias>(chaveCadeias(fid), { propria: null, alheias: {} });

// ---------------------------------------------------------------- arranque

let arrancou: Promise<void> | null = null;

/**
 * No launcher, com a app autónoma Família instalada (com.osam.nothing.familia), é ela que partilha e aplica os
 * limites: o launcher não liga o serviço nem sincroniza por si, para não haver dois serviços nem dois avisos.
 */
export const outraAppTrata = () => !SOLO && standaloneInstalled().includes('familia');

/** Lê o que está guardado. Não vai à rede se a pessoa nunca usou a Família. */
export function arrancar(): Promise<void> {
  if (arrancou) return arrancou;
  arrancou = (async () => {
    meta = { ...META_VAZIA, ...(await load<Partial<Meta>>(META, {})) };
    const dados: Record<string, Dados> = {};
    for (const f of meta.familias) dados[f.id] = limparDados(await lerSelado(chaveDados(f.id), dadosVazios()));
    const k = meta.familias.length ? await chaveLocal() : null;
    mudar({ pronto: true, familias: meta.familias, actual: meta.actual ?? meta.familias[0]?.id ?? null, dados, conta: meta.conta, protegida: !!k?.protegida });
    if (meta.familias.length) { ligarCiclo(); void sincronizar(); }
  })();
  return arrancou;
}

let ciclo = false;
/** Sincroniza ao voltar à frente, de 2 em 2 minutos à frente e quando o serviço junta uma posição. Uma vez. */
function ligarCiclo() {
  if (ciclo || outraAppTrata()) return;
  ciclo = true;
  aoPendente(() => { void processarPendentes(); });
  AppState.addEventListener('change', (s) => { if (s === 'active') void sincronizar(); });
  setInterval(() => { if (AppState.currentState === 'active') void sincronizar(); }, INTERVALO_MS);
}

/** Depois de entrar na conta (ou de mudar de conta). */
export async function aposEntrar(): Promise<void> {
  const u = currentUser() ?? (await refreshSession().catch(() => null));
  if (!u) { mudar({ conta: null, servidor: 'sem-sessao' }); return; }
  const perfil = await srv.lerPerfil(u.id).catch(() => null);
  if (meta.conta && meta.conta.id !== u.id) {
    // Outra conta neste telefone: a cópia local da conta anterior não serve.
    meta = { ...META_VAZIA };
    mudar({ familias: [], dados: {}, actual: null });
  }
  mudar({ conta: { id: u.id, email: u.email, nome: perfil?.display_name ?? null } });
  await guardarMeta();
  await sincronizar();
}

export async function definirNome(nome: string) {
  const p = await srv.garantirPerfil(nome);
  if (estado.conta) mudar({ conta: { ...estado.conta, nome: p?.display_name ?? nome } });
  await guardarMeta();
}

export function escolher(fid: string) { mudar({ actual: fid }); void guardarMeta(); }

// ---------------------------------------------------------------- consultas

export const familiaActual = (): FamiliaLocal | null => estado.familias.find((f) => f.id === estado.actual) ?? estado.familias[0] ?? null;
export const meuPapel = (fid: string): Papel | null => estado.familias.find((f) => f.id === fid)?.papel ?? null;
export const responsavel = (p: Papel | null) => p === 'organizador' || p === 'adulto';

/** Os meus consentimentos numa família, com os pedidos dos responsáveis a contar como "pedido". */
export function meusConsentimentos(fid: string): Consentimento[] {
  const f = estado.familias.find((x) => x.id === fid);
  const eu = estado.conta?.id;
  if (!f || !eu) return [];
  const base = f.consentimentos[eu] ?? [];
  const propostas = estado.dados[fid]?.propostas ?? [];
  return (Object.keys(NOME_FUNCAO) as Funcao[]).map((funcao) => {
    const c = base.find((x) => x.funcao === funcao) ?? novo(funcao, 0);
    const p = propostas.filter((x) => x.funcoes.includes(funcao)).sort((a, b) => b.t - a.t)[0];
    if (p && (c.estado === 'nao_pedido' || (c.estado === 'recusado' && p.t > c.em))) return { ...c, estado: 'pedido' as const, pedidoPor: p.de, em: p.t };
    return c;
  });
}

export const consentimentosDe = (fid: string, userId: string): Consentimento[] => estado.familias.find((f) => f.id === fid)?.consentimentos[userId] ?? [];
export const activaPara = (fid: string, userId: string, funcao: Funcao) => activa(consentimentosDe(fid, userId), funcao);
export const chaveMudou = (userId: string) => !!meta.mudou[userId];
export function codigoCom(userId: string): string | null {
  const eu = estado.conta?.id;
  if (!eu || !meta.pins[eu] || !meta.pins[userId]) return null;
  return codigoVerificacao({ userId: eu, chave: meta.pins[eu] }, { userId, chave: meta.pins[userId] });
}

// ---------------------------------------------------------------- envio

async function preciso() {
  const u = estado.conta;
  if (!u) throw new srv.FamiliaErro('Entre na sua conta para usar a Família.', 'sessao');
  const id = await identidade(u.id);
  if (!id) throw new srv.FamiliaErro('Este telefone não tem um gerador aleatório seguro. Actualize a app.', 'servidor');
  return { u, id };
}

/** Cifra e envia uma carga para a família. */
export async function enviar(fid: string, carga: Carga): Promise<void> {
  const { u, id } = await preciso();
  const f = estado.familias.find((x) => x.id === fid);
  if (!f) throw new srv.FamiliaErro('Já não pertence a esta família.', 'entrada');
  const outros = f.membros.filter((m) => m.activo && m.userId !== u.id && meta.pins[m.userId] && !meta.mudou[m.userId]);
  const cad = await lerCadeias(fid);
  let propria = cad.propria;
  if (precisaRodar(propria, outros.map((m) => m.userId))) propria = novaCadeia();
  const r = cifrar({ cadeia: propria!, texto: JSON.stringify(carga), familia: fid, de: u.id, tipo: carga.k, eu: id.chaves, destinatarios: outros.map((m) => ({ userId: m.userId, publicKey: meta.pins[m.userId] })) });
  // A cadeia avança antes do envio (uma chave nunca se reutiliza), mas só fica marcada como entregue a quem a
  // recebeu depois de o servidor aceitar: um envio recusado volta a levar a cadeia no envio seguinte.
  await guardarSelado(chaveCadeias(fid), { ...cad, propria: { ...r.cadeia, enviadaA: propria!.enviadaA.filter((x) => r.cadeia.enviadaA.includes(x)) } });
  await srv.enviarItem(fid, carga.k, r.envelope);
  await guardarSelado(chaveCadeias(fid), { ...cad, propria: r.cadeia });
  // O que eu envio também entra na minha cópia (para ver as minhas regras, lugares e pedidos).
  const d = estado.dados[fid] ?? dadosVazios();
  const j = aplicarCarga(d, { de: u.id, papelDe: f.papel, carga }, '');
  await gravarDados(fid, j.dados);
}

async function gravarDados(fid: string, d: Dados) {
  mudar({ dados: { ...estado.dados, [fid]: d } });
  await guardarSelado(chaveDados(fid), d);
}

// ---------------------------------------------------------------- sincronização

let correr: Promise<void> | null = null;

export function sincronizar(): Promise<void> {
  if (correr) return correr;
  if (outraAppTrata()) return Promise.resolve();
  correr = (async () => {
    mudar({ aSincronizar: true });
    try {
      const u = currentUser() ?? (await refreshSession().catch(() => null));
      if (!u) { mudar({ servidor: 'sem-sessao', erro: null }); return; }
      if (!estado.conta || estado.conta.id !== u.id) await aposEntrarSemSinc(u.id, u.email);
      const id = await identidade(u.id);
      if (id) meta.pins[u.id] = id.publica;
      const lista = await srv.minhasFamilias(u.id);
      const familias: FamiliaLocal[] = [];
      const novos: string[] = [];
      for (const s of lista) {
        const antes = estado.familias.find((f) => f.id === s.id);
        const [membros, consent] = await Promise.all([srv.membros(s.id), srv.consentimentos(s.id)]);
        avisarMudancas(antes, membros, consent);
        // Quem entra só lê o que se envia depois de entrar: o organizador volta a enviar o nome e os lugares.
        if (s.papel === 'organizador' && membros.some((m) => m.activo && m.userId !== u.id && !(antes?.membros ?? []).some((x) => x.userId === m.userId && x.activo))) novos.push(s.id);
        familias.push({ ...s, membros, consentimentos: consent });
      }
      // Famílias de que saí ou fui retirado: apaga a cópia local.
      for (const f of estado.familias) if (!familias.some((x) => x.id === f.id)) await esquecerFamilia(f.id);
      mudar({ familias, actual: familias.some((f) => f.id === estado.actual) ? estado.actual : familias[0]?.id ?? null });
      if (familias.length) ligarCiclo();
      // A chave da Família desta conta tem de estar em todas as famílias (entrada nova, telefone novo).
      if (id && familias.some((f) => f.membros.find((m) => m.userId === u.id)?.chave !== id.publica)) {
        await srv.publicarChave(id.publica);
        for (const f of familias) f.membros = f.membros.map((m) => (m.userId === u.id ? { ...m, chave: id.publica } : m));
      }
      await fixarChaves(familias);
      for (const f of familias) await receber(f);
      for (const fid of novos) await reenviarBase(fid).catch(() => {});
      if (!outraAppTrata()) {
        await processarPendentes();
        await deveres();
      }
      mudar({ servidor: 'ok', erro: null, ultima: Date.now() });
    } catch (e) {
      const x = srv.traduzir(e);
      mudar({ servidor: x.tipo === 'sem-migracao' ? 'sem-migracao' : x.tipo === 'offline' ? 'offline' : x.tipo === 'sessao' ? 'sem-sessao' : estado.servidor, erro: x.message });
    } finally {
      await guardarMeta();
      mudar({ aSincronizar: false });
      correr = null;
    }
  })();
  return correr;
}

/** Nome da família e lugares, para quem acabou de entrar. */
async function reenviarBase(fid: string) {
  const d = estado.dados[fid] ?? dadosVazios();
  const f = estado.familias.find((x) => x.id === fid);
  await enviar(fid, { k: 'familia', nome: d.nome, retencao: f?.retencao ?? d.retencao, t: Date.now() });
  for (const g of lugaresActivos(d)) await enviar(fid, { k: 'lugar', id: g.id, lugar: g, t: d.lugares[g.id]?.t ?? Date.now() });
}

async function aposEntrarSemSinc(id: string, email: string) {
  const perfil = await srv.lerPerfil(id).catch(() => null);
  mudar({ conta: { id, email, nome: perfil?.display_name ?? null } });
}

function avisarMudancas(antes: FamiliaLocal | undefined, membros: Membro[], consent: Record<string, Consentimento[]>) {
  if (!antes || !responsavel(antes.papel)) return;
  for (const m of membros) {
    if (m.userId === estado.conta?.id) continue;
    const velho = antes.membros.find((x) => x.userId === m.userId);
    if (velho?.activo && !m.activo) { void avisar('Família', `${m.nome} saiu da família.`, { screen: 'index' }); continue; }
    for (const a of mudancas(antes.consentimentos[m.userId] ?? [], consent[m.userId] ?? [], m.papel)) {
      void avisar('Família', textoAviso(m.nome, a, (f) => NOME_FUNCAO[f]), { screen: 'membro', params: { id: m.userId } });
    }
  }
}

async function fixarChaves(familias: FamiliaLocal[]) {
  const ks: Record<string, string> = {};
  for (const f of familias) for (const m of f.membros) if (m.activo && m.chave) ks[m.userId] = m.chave;
  const ids = Object.keys(ks);
  for (const uid of ids) {
    const k = ks[uid];
    if (!k || uid === estado.conta?.id) continue;
    if (!meta.pins[uid]) meta.pins[uid] = k;
    else if (meta.pins[uid] !== k) meta.mudou[uid] = k;
    else delete meta.mudou[uid];
  }
  mudar({ familias: familias.map((f) => ({ ...f, membros: f.membros.map((m) => ({ ...m, chave: meta.pins[m.userId] ?? null, chaveMudou: !!meta.mudou[m.userId] })) })) });
}

/** Aceita a chave nova de alguém (depois de confirmar o código de verificação com essa pessoa). */
export async function confirmarChave(userId: string) {
  if (meta.mudou[userId]) { meta.pins[userId] = meta.mudou[userId]; delete meta.mudou[userId]; }
  await guardarMeta();
  await sincronizar();
}

async function receber(f: FamiliaLocal) {
  const u = estado.conta!;
  const id = await identidade(u.id);
  if (!id) return;
  let d = estado.dados[f.id] ?? dadosVazios();
  let cad = await lerCadeias(f.id);
  let cursor = meta.cursores[f.id] ?? 0;
  const efeitos: { de: string; e: Efeito }[] = [];
  for (let volta = 0; volta < 10; volta++) {
    const lote = await srv.itens(f.id, cursor);
    for (const it of lote) {
      cursor = Math.max(cursor, it.id);
      if (it.sender_id === u.id) continue;
      const m = f.membros.find((x) => x.userId === it.sender_id);
      const pin = meta.pins[it.sender_id];
      if (!m || !pin || meta.mudou[it.sender_id]) continue;
      const r = decifrar({ raw: it.ct, cadeia: cad.alheias[it.sender_id] ?? null, eu: id.chaves, euId: u.id, familia: f.id, de: it.sender_id, tipo: it.kind, chaveEsperada: pin });
      if (!r.ok) continue;
      cad = { ...cad, alheias: { ...cad.alheias, [it.sender_id]: r.cadeia } };
      let o: unknown = null;
      try { o = JSON.parse(r.texto); } catch {}
      const c = validar(o);
      if (!c || c.k !== it.kind) continue;
      const j = aplicarCarga(d, { de: it.sender_id, papelDe: m.papel, carga: c }, u.id);
      d = j.dados;
      for (const e of j.efeitos) efeitos.push({ de: it.sender_id, e });
    }
    if (lote.length < 200) break;
  }
  d = podar({ ...d, retencao: f.retencao }, Date.now());
  for (const m of f.membros) if (!m.activo) d = esquecer(d, m.userId);
  meta.cursores[f.id] = cursor;
  await guardarSelado(chaveCadeias(f.id), cad);
  await gravarDados(f.id, d);
  for (const { de, e } of efeitos) notificar(f, de, e);
}

function notificar(f: FamiliaLocal, de: string, e: Efeito) {
  const nome = f.membros.find((m) => m.userId === de)?.nome ?? 'Alguém';
  const lugar = (id: string) => estado.dados[f.id]?.lugares[id]?.lugar?.nome ?? 'um lugar';
  switch (e.tipo) {
    case 'sos': void avisar(`SOS de ${nome}`, 'Pediu ajuda agora. Toque para ver onde está.', { screen: 'membro', params: { id: de } }, true); break;
    case 'alerta': void avisar('Família', `${nome} ${e.evento === 'chegou' ? 'chegou a' : 'saiu de'} ${lugar(e.lugar)}.`, { screen: 'membro', params: { id: de } }); break;
    case 'checkin': void avisar('Família', `${nome} diz que chegou bem.`, { screen: 'membro', params: { id: de } }); break;
    case 'pedido': void avisar('Família', `${nome} pediu autorização.`, { screen: 'pedidos' }); break;
    case 'decisao': void avisar('Família', e.aprovado ? 'O seu pedido foi aprovado.' : 'O seu pedido foi recusado.', { screen: 'index' }); break;
    case 'pedir_checkin': void avisar('Família', `${nome} pede um "cheguei bem".`, { screen: 'index' }); break;
    case 'proposta': void avisar('Família', `${nome} pediu-lhe para partilhar. Decida o que aceita.`, { screen: 'partilha' }); break;
    default: break;
  }
}

async function esquecerFamilia(fid: string) {
  delete meta.cursores[fid];
  await save(chaveDados(fid), '');
  await save(chaveCadeias(fid), '');
  const dados = { ...estado.dados };
  delete dados[fid];
  mudar({ dados });
}

// ---------------------------------------------------------------- o que este telefone tem de fazer

/** Regras da criança, funções retiradas, pedidos de localização, tempo de ecrã e serviço nativo. */
async function deveres() {
  const eu = estado.conta?.id;
  if (!eu) return;
  let regras: Politica | null = null;
  for (const f of estado.familias) {
    const d = estado.dados[f.id];
    if (!d) continue;
    // Um responsável deixou de pedir: este telefone deixa de partilhar essa função.
    if (d.retiradas?.length) {
      for (const r of d.retiradas) for (const funcao of r.funcoes) {
        const c = meusConsentimentos(f.id).find((x) => x.funcao === funcao);
        if (c && (c.estado === 'aceite' || c.estado === 'pausado')) await srv.definirConsentimento(f.id, funcao, 'nao_pedido', null).catch(() => {});
      }
      await gravarDados(f.id, { ...d, retiradas: [] });
    }
    const meus = meusConsentimentos(f.id);
    if (f.papel === 'crianca') {
      const ef = politicaEfectiva(d.politicas[eu] ?? null, { limites: activa(meus, 'limites'), deitar: activa(meus, 'deitar'), aprovacoes: activa(meus, 'aprovacoes') });
      if (ef && (!regras || ef.actualizada > regras.actualizada)) regras = ef;
    }
    // Pedidos de localização agora, respondidos só com a localização aceite.
    const pedidos = (estado.dados[f.id]?.pedidosLoc ?? []).filter((p) => Date.now() - p.t < 15 * 60_000);
    if (pedidos.length && activa(meus, 'localizacao')) {
      const p = await posicaoAgora(15000);
      if (p) await enviar(f.id, { k: 'loc', lat: p.lat, lon: p.lon, prec: p.precisao, t: p.t }).catch(() => {});
      await gravarDados(f.id, { ...estado.dados[f.id], pedidosLoc: [] });
    }
    if (activa(meus, 'uso') && Date.now() - (meta.ultimoUso[f.id] ?? 0) > USO_CADA_MS) await enviarUso(f.id).catch(() => {});
  }
  aplicarRegras(regras);
  temRegras = !!regras;
  actualizarServico();
}

let temRegras = false;

async function enviarUso(fid: string) {
  const agora = Date.now();
  const desde = inicioDoDia(agora);
  const tot = agregar(await eventosUso(desde - 3600_000, agora), desde, agora);
  const pacotes = Object.keys(tot).filter((p) => tot[p] >= 60_000);
  const nomes = new Map(infoApps(pacotes).map((a) => [a.pacote, a]));
  const apps = pacotes.map((p) => ({ p, nome: nomes.get(p)?.nome ?? p, cat: nomes.get(p)?.categoria ?? 'outras', min: Math.round(tot[p] / 60_000) })).sort((a, b) => b.min - a.min).slice(0, 40);
  await enviar(fid, { k: 'uso', dia: diaDe(agora), apps, t: agora });
  meta.ultimoUso[fid] = agora;
}

/** Liga o serviço em primeiro plano só quando há funções aceites que o precisam; senão desliga-o. */
export function actualizarServico() {
  const eu = estado.conta?.id;
  if (!eu) { pararServico(); return; }
  let loc = false, bat = false, lug = false;
  const lugares: Lugar[] = [];
  for (const f of estado.familias) {
    const meus = meusConsentimentos(f.id);
    if (activa(meus, 'localizacao')) loc = true;
    if (activa(meus, 'bateria')) bat = true;
    if (activa(meus, 'lugares')) { lug = true; lugares.push(...lugaresActivos(estado.dados[f.id] ?? dadosVazios()).map((g) => ({ ...g, id: `${f.id}:${g.id}` }))); }
  }
  if (!loc && !bat && !temRegras) { pararServico(); return; }
  const partes = [loc && 'localização', bat && 'bateria', lug && 'avisos de lugares', temRegras && 'limites de tempo'].filter(Boolean) as string[];
  const texto = `A partilhar com a família: ${partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : partes[0]}. Toque para ver ou pausar.`;
  iniciarServico({ localizacao: loc, bateria: bat, lugares: lug, limites: temRegras, intervaloMin: 10, lugaresLista: lugares, eu, texto });
}

let aProcessar = false;
/** Envia o que o serviço nativo juntou: posições, bateria, avisos de lugares, pausas e pedidos de mais tempo. */
export async function processarPendentes() {
  if (aProcessar || !estado.conta) return;
  aProcessar = true;
  try {
    const lista: Pendente[] = lerPendentes();
    // Só a posição mais recente interessa; a bateria idem.
    const ultimaLoc = lista.filter((p) => p.tipo === 'loc').pop();
    const ultimaBat = lista.filter((p) => p.tipo === 'bat').pop();
    for (const f of estado.familias) {
      const meus = meusConsentimentos(f.id);
      if (ultimaLoc && ultimaLoc.tipo === 'loc' && activa(meus, 'localizacao')) await enviar(f.id, { k: 'loc', lat: ultimaLoc.lat, lon: ultimaLoc.lon, prec: ultimaLoc.prec, t: ultimaLoc.t }).catch(() => {});
      if (ultimaBat && ultimaBat.tipo === 'bat' && activa(meus, 'bateria')) await enviar(f.id, { k: 'bat', nivel: ultimaBat.nivel, carga: ultimaBat.carga, t: ultimaBat.t }).catch(() => {});
      for (const p of lista) {
        if (p.tipo === 'lugar' && p.lugar.startsWith(`${f.id}:`) && activa(meus, 'lugares')) {
          await enviar(f.id, { k: 'alerta', lugar: p.lugar.slice(f.id.length + 1), tipo: p.evento, t: p.t }).catch(() => {});
        }
        if (p.tipo === 'pedido_app' && f.papel === 'crianca' && activa(meus, 'aprovacoes')) {
          await pedirAutorizacao(f.id, { tipo: 'tempo', pacote: p.pacote, nome: p.nome, minutos: 15, nota: null }).catch(() => {});
        }
      }
    }
    if (lista.some((p) => p.tipo === 'pausa')) await pausarTudo(3600_000);
  } finally { aProcessar = false; }
}

// ---------------------------------------------------------------- acções da pessoa

export async function criarFamilia(nome: string): Promise<string> {
  await preciso();
  const fid = await srv.criarFamilia();
  await sincronizar();
  await enviar(fid, { k: 'familia', nome: nome.trim().slice(0, 40) || 'Família', retencao: 7, t: Date.now() }).catch(() => {});
  mudar({ actual: fid });
  await guardarMeta();
  return fid;
}

/** Cria um convite (o servidor guarda só o resumo do segredo) e devolve a ligação para o QR. */
export async function convidar(fid: string, papel: 'adulto' | 'crianca', validadeMs?: number): Promise<{ convite: Convite; ligacao: string }> {
  const { u, id } = await preciso();
  const c = criarConvite({ familia: fid, papel, nomeFamilia: estado.dados[fid]?.nome ?? 'Família', nomeOrganizador: u.nome ?? 'Organizador', chave: id.publica, userId: u.id, validadeMs });
  await srv.guardarConvite(fid, resumoSegredo(c), papel, (c.e - Date.now()) / 60_000);
  return { convite: c, ligacao: ligacao(c) };
}

/** Entra numa família com um convite lido. Fixa a chave do organizador que vem no próprio convite. */
export async function aceitarConvite(c: Convite): Promise<void> {
  const { u } = await preciso();
  if (c.u === u.id) throw new srv.FamiliaErro('Este convite foi criado por si. Envie-o a quem quer convidar.', 'entrada');
  const fixada = meta.pins[c.u];
  if (fixada && fixada !== c.k) meta.mudou[c.u] = c.k;
  else meta.pins[c.u] = c.k;
  await srv.entrar(c.f, c.t);
  // O nome vem no convite; o organizador volta a enviá-lo cifrado quando vê a pessoa nova.
  await gravarDados(c.f, { ...(estado.dados[c.f] ?? dadosVazios()), nome: c.n });
  mudar({ actual: c.f });
  await guardarMeta();
  await sincronizar();
}

/** O membro muda o seu próprio consentimento (só no seu telefone). */
export async function mudarConsentimento(fid: string, funcao: Funcao, accao: Accao): Promise<void> {
  const { u } = await preciso();
  const f = estado.familias.find((x) => x.id === fid);
  if (!f) return;
  const c = meusConsentimentos(fid).find((x) => x.funcao === funcao) ?? novo(funcao);
  const r = aplicarAccao(c, accao, { userId: u.id, papel: f.papel });
  if (!r.ok) throw new srv.FamiliaErro(r.erro, 'entrada');
  const e = r.consentimento.estado;
  if (e === 'pedido' || e === 'terminado') return;
  await srv.definirConsentimento(fid, funcao, e, r.consentimento.ate ?? null);
  const d = estado.dados[fid];
  if (d) await gravarDados(fid, { ...d, propostas: d.propostas.map((p) => ({ ...p, funcoes: p.funcoes.filter((x) => x !== funcao) })).filter((p) => p.funcoes.length) });
  await sincronizar();
}

/** Pausa tudo o que partilho, em todas as famílias (a partir da notificação do serviço). */
export async function pausarTudo(ms: number | null): Promise<void> {
  const ate = ms ? Date.now() + ms : null;
  for (const f of estado.familias) {
    for (const c of meusConsentimentos(f.id)) if (c.estado === 'aceite') await mudarConsentimento(f.id, c.funcao, { tipo: 'pausar', ate }).catch(() => {});
  }
}

/** Um responsável pede (ou deixa de pedir) funções a um membro. */
export async function pedirPartilha(fid: string, para: string, funcoes: Funcao[], retirar: Funcao[] = []) {
  await enviar(fid, { k: 'proposta', para, funcoes, retirar, t: Date.now() });
}
export const pedirLocalizacao = (fid: string, para: string) => enviar(fid, { k: 'pedir_loc', para, t: Date.now() });
export const pedirCheckin = (fid: string, para: string) => enviar(fid, { k: 'pedir_checkin', para, t: Date.now() });

/** "Cheguei bem", com a posição só se a pessoa quiser. */
export async function checkin(fid: string, texto: string, comPosicao: boolean) {
  const p = comPosicao ? await posicaoAgora(12000) : null;
  await enviar(fid, { k: 'checkin', texto: texto.trim().slice(0, 140) || 'Cheguei bem', lat: p?.lat ?? null, lon: p?.lon ?? null, t: Date.now() });
  const d = estado.dados[fid];
  if (d) await gravarDados(fid, { ...d, pedidosCheckin: [] });
}

/** SOS para todas as famílias, com a posição actual (o próprio toque é o consentimento para este envio). */
export async function sos(): Promise<number> {
  const p = await posicaoAgora(10000);
  let n = 0;
  for (const f of estado.familias) {
    try { await enviar(f.id, { k: 'sos', lat: p?.lat ?? null, lon: p?.lon ?? null, prec: p?.precisao ?? null, t: Date.now() }); n++; } catch {}
  }
  return n;
}

export async function guardarPolitica(fid: string, p: Politica) {
  await enviar(fid, { k: 'politica', politica: { ...p, actualizada: Date.now() }, t: Date.now() });
}

export async function decidirPedido(fid: string, pedido: Pedido, aprovado: boolean, minutos?: number) {
  const min = minutos ?? pedido.minutos ?? 15;
  await enviar(fid, { k: 'decisao', pedido: pedido.id, para: pedido.de, aprovado, min, t: Date.now() });
  if (!aprovado) return;
  const vigente = estado.dados[fid]?.politicas[pedido.de];
  if (vigente) await guardarPolitica(fid, aplicarAprovacao(vigente, { tipo: pedido.tipo, pacote: pedido.pacote, minutos: min, categoria: pedido.categoria ?? null }));
}

export async function pedirAutorizacao(fid: string, p: { tipo: 'app' | 'tempo'; pacote: string | null; nome: string | null; minutos: number | null; nota: string | null }) {
  const cat = p.pacote ? infoApps([p.pacote])[0]?.categoria ?? null : null;
  const id = `p${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  await enviar(fid, { k: 'pedido', id, tipo: p.tipo, p: p.pacote, nome: p.nome, cat, min: p.minutos, nota: p.nota, t: Date.now() });
}

export async function guardarLugar(fid: string, g: Lugar) { await enviar(fid, { k: 'lugar', id: g.id, lugar: g, t: Date.now() }); actualizarServico(); }
export async function apagarLugar(fid: string, id: string) { await enviar(fid, { k: 'lugar', id, lugar: null, t: Date.now() }); actualizarServico(); }

export async function mudarNomeFamilia(fid: string, nome: string) {
  await enviar(fid, { k: 'familia', nome, retencao: estado.familias.find((f) => f.id === fid)?.retencao ?? 7, t: Date.now() });
}
export async function mudarRetencao(fid: string, dias: number) {
  await srv.definirRetencao(fid, dias);
  await enviar(fid, { k: 'familia', nome: estado.dados[fid]?.nome ?? 'Família', retencao: dias, t: Date.now() });
  await sincronizar();
}

/** Sai da família: o servidor apaga o que enviei, e este telefone apaga a cópia e pára de partilhar. */
export async function sairDaFamilia(fid: string) {
  await srv.sair(fid);
  await esquecerFamilia(fid);
  mudar({ familias: estado.familias.filter((x) => x.id !== fid), actual: estado.familias.find((x) => x.id !== fid)?.id ?? null });
  await guardarMeta();
  aplicarRegras(null);
  temRegras = false;
  actualizarServico();
  await sincronizar();
}

export async function retirarMembro(fid: string, userId: string) { await srv.retirarMembro(fid, userId); await sincronizar(); }
