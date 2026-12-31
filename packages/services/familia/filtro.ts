// Família: filtro de conteúdo no telefone da criança, pelo bloqueio por DNS que o NOTHING já tem (VPN local,
// AdBlockVpnService.kt). A lista é descarregada no telefone e junta-se às listas de anúncios escolhidas.
// Só se liga com a função "filtro" aceite pela criança; a VPN mostra o ícone da chave na barra do Android.
import { getText } from '@nothing/core/http';
import { PontoAdBlock } from '@nothing/native/adblock';
import { BASE_ID, compact, parseListAsync, validateList } from '../adblock/lists';
import { getMeta, getPrefs, ready, setListaFamilia } from '../adblock/store';

export const LISTA_FAMILIA = {
  id: 'familia',
  nome: 'StevenBlack, só conteúdo para adultos',
  url: 'https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/porn-only/hosts',
  pagina: 'https://github.com/StevenBlack/hosts',
  licenca: 'MIT',
  minimo: 20000,
};

export type EstadoFiltro = 'indisponivel' | 'precisa-autorizacao' | 'desligado' | 'ligado';

export function estadoFiltro(): EstadoFiltro {
  if (!PontoAdBlock) return 'indisponivel';
  try {
    const s = PontoAdBlock.status();
    if (!s.supported) return 'indisponivel';
    if (!s.prepared) return 'precisa-autorizacao';
    return s.running ? 'ligado' : 'desligado';
  } catch { return 'indisponivel'; }
}

/** Listas que o bloqueio deve usar: a mínima, as de anúncios já descarregadas e, se pedido, a da família. */
async function listas(comFamilia: boolean): Promise<string[]> {
  await ready;
  const meta = getMeta();
  const ids = [BASE_ID, ...getPrefs().lists.filter((id) => id !== LISTA_FAMILIA.id && (meta[id]?.domains ?? 0) > 0)];
  return comFamilia ? [...ids, LISTA_FAMILIA.id] : ids;
}

/**
 * Liga o filtro: descarrega a lista (se ainda não estiver), junta-a às listas e arranca a VPN local.
 * Devolve uma frase para a interface. Pede a autorização da VPN ao Android na primeira vez.
 */
export async function ligarFiltro(): Promise<{ ok: boolean; texto: string }> {
  if (!PontoAdBlock) return { ok: false, texto: 'Esta versão não tem o filtro por DNS. Instale o NOTHING ou a app Família completa.' };
  try {
    const texto = await getText(LISTA_FAMILIA.url, 60000);
    const dominios = compact(await parseListAsync(texto));
    const erro = validateList(texto, dominios, LISTA_FAMILIA.minimo);
    if (erro) return { ok: false, texto: `A lista do filtro veio incompleta (${erro}). Tente mais tarde.` };
    const n = await PontoAdBlock.writeList(LISTA_FAMILIA.id, dominios.join('\n'));
    await setListaFamilia(n || dominios.length);
    await PontoAdBlock.setLists(await listas(true));
  } catch {
    return { ok: false, texto: 'Não foi possível descarregar a lista do filtro. Verifique a internet e tente de novo.' };
  }
  if (!PontoAdBlock.isPrepared() && !(await PontoAdBlock.prepare().catch(() => false))) {
    return { ok: false, texto: 'O Android precisa da sua autorização para a ligação VPN local do filtro.' };
  }
  const r = PontoAdBlock.start();
  return r === 'ok' ? { ok: true, texto: 'Filtro ligado. O ícone da chave na barra mostra que está activo.' } : { ok: false, texto: 'O filtro não arrancou. Abra a app e tente de novo.' };
}

/** Tira a lista da família (a VPN continua se o bloqueio de anúncios estiver ligado pela pessoa). */
export async function desligarFiltro(): Promise<void> {
  if (!PontoAdBlock) return;
  try {
    await setListaFamilia(null);
    await PontoAdBlock.setLists(await listas(false));
    await PontoAdBlock.removeList(LISTA_FAMILIA.id);
  } catch {}
}
