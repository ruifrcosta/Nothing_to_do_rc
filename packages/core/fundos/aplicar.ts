import { Dimensions, PixelRatio, Platform } from 'react-native';
import { PontoFundos, type FundoNativo } from '@nothing/native/fundos';
import { load, save } from '../storage';
import { getWall, setWall } from '../wallpaper';
import { analiseDaReceita, mensagemResultado, mesmaReceita, normalizarReceita, type AlvoFundo, type Receita } from './modelo';
import { planoFundo, planoJson } from './plano';
import { uriDoPlano } from './svg';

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
