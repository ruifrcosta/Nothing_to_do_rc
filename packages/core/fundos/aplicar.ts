import { Dimensions, PixelRatio, Platform } from 'react-native';
import { PontoFundos, type FundoNativo } from '@nothing/native/fundos';
import { load, save } from '../storage';
import { getWall, setWall } from '../wallpaper';
import { analiseDaReceita, mensagemResultado, mesmaReceita, normalizarReceita, type AlvoFundo, type Receita } from './modelo';
import { planoFundo, planoJson } from './plano';
import { uriDoPlano } from './svg';
import { cenaParaNativo, mesmaCena, normalizarCena, type Cena } from './animado';

/*
 * Aplicar um fundo gerado: no Android pinta-o ao tamanho real e aplica-o (Fundos.kt); se o Android recusar, ou na
 * web, o ecrã inicial desenha-o ele próprio. Em qualquer caso as preferências do fundo ficam com a receita e com
 * a análise, para os widgets se adaptarem.
 */

/** Proporção do ecrã (altura a dividir pela largura), a partir do tamanho real quando o Android o dá. */
export function proporcaoEcra(): number {
  try {
    const i = PontoFundos?.info?.();
    if (i && i.width > 0 && i.height > 0) return Math.max(i.width, i.height) / Math.min(i.width, i.height);
  } catch {}
  const { width, height } = Dimensions.get('screen');
  return Math.max(width, height) / Math.max(1, Math.min(width, height));
}

const cache = new Map<string, string>();

/** Miniatura de uma receita: PNG pintado pelo Android ou, sem ele, SVG. */
export async function miniatura(r: Receita, largura: number): Promise<string> {
  const plano = planoFundo(r, proporcaoEcra());
  const json = planoJson(plano);
  const px = Math.round(largura * PixelRatio.get());
  const key = `${px}:${json}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let uri: string | null = null;
  if (PontoFundos && typeof PontoFundos.preview === 'function') {
    try { uri = await PontoFundos.preview(json, px); } catch { uri = null; }
  }
  const out = uri ?? uriDoPlano(plano);
  if (cache.size > 40) cache.clear();
  cache.set(key, out);
  return out;
}

/** Miniatura imediata em SVG (web e primeiro desenho, antes de o Android responder). */
export const miniaturaSvg = (r: Receita) => uriDoPlano(planoFundo(r, proporcaoEcra()));

export type ResultadoFundo = { ok: boolean; texto: string; nativo: FundoNativo | null; local: boolean };

/**
 * Aplica uma receita. local true: só no ecrã inicial do NOTHING, sem mexer no fundo do Android.
 * Devolve a frase a mostrar (sucesso, parcial ou falha).
 */
export async function aplicarReceita(entrada: Receita, alvo: AlvoFundo, opts: { local?: boolean } = {}): Promise<ResultadoFundo> {
  const r = normalizarReceita(entrada);
  const plano = planoFundo(r, proporcaoEcra());
  const json = planoJson(plano);
  const analysis = analiseDaReceita(r);
  const base = { enabled: true, mode: 'auto' as const, source: 'gerado' as const, receita: r, analysis, dim: 0, blur: false };
  await save('fundo:receita', r);

  if (opts.local || Platform.OS !== 'android' || !PontoFundos || typeof PontoFundos.apply !== 'function') {
    let localUri: string | null = null;
    if (PontoFundos && typeof PontoFundos.save === 'function') { try { localUri = await PontoFundos.save(json); } catch {} }
    await setWall({ ...base, local: true, localUri: localUri ?? uriDoPlano(plano) });
    const texto = opts.local
      ? 'Fundo aplicado só ao ecrã inicial do NOTHING. O fundo do Android ficou como estava.'
      : Platform.OS !== 'android' ? 'Fundo aplicado ao ecrã inicial.' : mensagemResultado(null, alvo).texto;
    return { ok: true, texto, nativo: null, local: true };
  }

  let nativo: FundoNativo | null = null;
  try { nativo = await PontoFundos.apply(json, alvo); } catch { nativo = { ok: false, home: null, lock: null, reason: 'falha' }; }
  const m = mensagemResultado(nativo, alvo);
  if (nativo?.ok) {
    // O início aceitou: a janela do NOTHING deixa ver o fundo do Android. Só o bloqueio: o início fica desenhado por nós.
    const homeOk = alvo === 'lock' ? false : nativo.home !== false;
    await setWall({ ...base, local: !homeOk, localUri: nativo.uri ?? uriDoPlano(plano) });
    await save('wallpaper:uri', null);
  } else {
    await setWall({ ...base, local: true, localUri: nativo?.uri ?? uriDoPlano(plano) });
  }
  return { ok: !!nativo?.ok, texto: m.texto, nativo, local: !nativo?.ok };
}

/** Volta a aplicar o fundo actual com cores novas, quando segue o tema. Não faz nada se o desenho for o mesmo. */
export async function reaplicarSeMudou(nova: Receita): Promise<boolean> {
  const w = await getWall();
  if (w.source !== 'gerado' || !w.receita || !w.receita.segueTema) return false;
  if (mesmaReceita(w.receita, nova)) return false;
  const alvo = (await load<AlvoFundo>('fundo:alvo', 'both')) ?? 'both';
  await aplicarReceita(nova, alvo, { local: !!w.local && Platform.OS === 'android' && (await load<boolean>('fundo:soLocal', false)) });
  return true;
}

/** Receita guardada (a última aplicada). */
export const receitaGuardada = async () => { const r = await load<Partial<Receita> | null>('fundo:receita', null); return r ? normalizarReceita(r) : null; };

// ---------------------------------------------------------------- fundos animados

/** Análise de cores da cena, para os widgets se adaptarem (as mesmas regras dos fundos parados). */
export const analiseDaCena = (c: Cena) => analiseDaReceita(normalizarReceita({
  v: 1, tipo: c.tipo === 'cursor' ? 'cursor' : c.tipo === 'fluxo' ? 'gradiente' : 'pontos',
  fundo: c.fundo, fundo2: c.fundo2, tinta: c.tinta, destaque: c.destaque, densidade: c.densidade, grao: 0, semente: 1, segueTema: c.segueTema,
}));

/** Há fundo animado no Android deste telefone (módulo na versão 2). */
export const temFundoAnimado = () => Platform.OS === 'android' && typeof PontoFundos?.cenaDefinir === 'function';

/** O fundo do Android é o fundo animado do FDAIE. */
export function fundoAnimadoActivo(): boolean {
  try { return !!PontoFundos?.animadoActivo?.(); } catch { return false; }
}

export type ResultadoAnimado = { ok: boolean; texto: string; abriuAndroid: boolean; local: boolean };

/**
 * Aplica uma cena. local: só no ecrã inicial do NOTHING (vista nativa). Sem local, guarda a cena e, se o fundo
 * animado do FDAIE ainda não é o do Android, abre o ecrã do Android para o aplicar; até a pessoa confirmar lá, o
 * NOTHING desenha a cena no seu ecrã inicial.
 */
export async function aplicarCena(entrada: Cena, opts: { local?: boolean } = {}): Promise<ResultadoAnimado> {
  const c = normalizarCena(entrada);
  const nativo = temFundoAnimado();
  if (nativo) { try { PontoFundos!.cenaDefinir!(cenaParaNativo(c)); } catch {} }
  const base = { enabled: true, mode: 'auto' as const, source: 'animado' as const, cena: c, analysis: analiseDaCena(c), dim: 0, blur: false, localUri: null };
  await save('fundo:cena', c);
  if (!nativo) {
    await setWall({ ...base, local: true });
    return { ok: true, local: true, abriuAndroid: false, texto: Platform.OS === 'android' ? 'Esta versão do NOTHING ainda não tem fundos animados no Android. Actualize a app.' : 'Na pré-visualização web o fundo fica parado. No telefone reage ao toque.' };
  }
  if (opts.local) {
    await save('fundo:animadoPedido', false);
    await setWall({ ...base, local: true });
    return { ok: true, local: true, abriuAndroid: false, texto: 'Fundo animado no ecrã inicial do NOTHING. Toque num espaço vazio para o ver reagir.' };
  }
  if (fundoAnimadoActivo()) {
    await setWall({ ...base, local: false });
    return { ok: true, local: false, abriuAndroid: false, texto: 'Fundo animado actualizado no ecrã inicial e no bloqueio.' };
  }
  let abriu = false;
  try { abriu = !!PontoFundos!.animadoEscolher?.(); } catch { abriu = false; }
  await save('fundo:animadoPedido', abriu);
  await setWall({ ...base, local: true });
  return abriu
    ? { ok: true, local: true, abriuAndroid: true, texto: 'No ecrã do Android, toque em Definir fundo e escolha o ecrã inicial e o bloqueio. Até lá, o NOTHING mostra o fundo no seu ecrã inicial.' }
    : { ok: true, local: true, abriuAndroid: false, texto: 'Este telefone não abriu o ecrã dos fundos animados. O fundo fica no ecrã inicial do NOTHING.' };
}

/** Depois de voltar do ecrã do Android: se a pessoa aplicou o fundo animado lá, o NOTHING deixa de o desenhar. */
export async function confirmarFundoAnimado(): Promise<boolean> {
  const w = await getWall();
  if (w.source !== 'animado' || !w.local) return false;
  if (!(await load<boolean>('fundo:animadoPedido', false))) return false;
  if (!fundoAnimadoActivo()) return false;
  await save('fundo:animadoPedido', false);
  await setWall({ local: false });
  return true;
}

/** O tema mudou: a cena troca de cores, sem pintar imagens (o fundo do Android e o do NOTHING mudam logo). */
export async function cenaSeguirSeMudou(nova: Cena): Promise<boolean> {
  const w = await getWall();
  if (w.source !== 'animado' || !w.cena || !w.cena.segueTema) return false;
  if (mesmaCena(w.cena, nova)) return false;
  if (temFundoAnimado()) { try { PontoFundos!.cenaDefinir!(cenaParaNativo(nova)); } catch {} }
  await save('fundo:cena', nova);
  await setWall({ cena: nova, analysis: analiseDaCena(nova) });
  return true;
}

/** Cena guardada (a última aplicada). */
export const cenaGuardada = async () => { const c = await load<Partial<Cena> | null>('fundo:cena', null); return c ? normalizarCena(c) : null; };
