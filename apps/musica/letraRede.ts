// Pedido da letra ao LRCLIB (sem interface), usado pela folha da letra e pelas ferramentas do FDAIE.
import { Platform } from 'react-native';
import { getJson, HttpError } from '@nothing/core/http';
import type { Track } from '@nothing/core/player';
import { deLrclib, escolherLetra, lrclibPesquisaUrl, lrclibUrl, pedidoLetra, type Letra } from '@nothing/services/musica/letras';

const MES = 30 * 24 * 3600000;
// O LRCLIB pede que cada app se identifique; na pré-visualização web o cabeçalho próprio obrigaria a uma pré-verificação.
const CABECALHOS: Record<string, string> = Platform.OS === 'web' ? {} : { 'Lrclib-Client': 'FDAIE Musica' };

/** Pede a letra: primeiro pelo artista, título e duração; se não houver, pesquisa e escolhe a melhor. Nulo sem letra. */
export async function procurarLetra(t: Pick<Track, 'title' | 'subtitle' | 'duration'>): Promise<Letra | null> {
  const p = pedidoLetra(t);
  if (!p) return null;
  try {
    const exacta = deLrclib(await getJson(lrclibUrl(p), { ttlMs: MES, retries: 1, headers: CABECALHOS }));
    if (exacta) return exacta;
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 404) throw e;
  }
  return escolherLetra(await getJson(lrclibPesquisaUrl(p), { ttlMs: MES, retries: 1, headers: CABECALHOS }), p);
}

export const chaveLetra = (t: Pick<Track, 'title' | 'subtitle'>) => `musica:letra:${t.subtitle ?? ''}|${t.title}`;
