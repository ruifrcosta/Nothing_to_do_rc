/*
 * Imóveis nos Mapas: modelo de anúncio (venda e arrendamento) feito pelo proprietário ou por quem tem autorização
 * dele, com moderação e denúncias. Lógica pura (docs/MAPAS.md). Sem servidor, os anúncios ficam só no telefone
 * de quem os escreve: é um protótipo do formato, não um mercado.
 *
 * Regras:
 * - só publica quem declara ser o proprietário ou ter autorização escrita dele (consentimento com data);
 * - a posição pública arredonda-se a cerca de 110 m (3 casas decimais), a menos que o proprietário escolha mostrar
 *   o ponto exacto; nunca se mostra o nome nem o telefone de quem anuncia, o contacto é feito pela app;
 * - um anúncio novo fica em revisão; 3 denúncias de pessoas diferentes escondem-no até nova revisão;
 * - expira ao fim de 60 dias se não for renovado;
 * - nada de classificações de bairros nem de "zonas perigosas".
 */

export type TipoNegocio = 'venda' | 'arrendamento';
export type TipoImovel = 'apartamento' | 'moradia' | 'terreno' | 'loja' | 'escritorio' | 'armazem' | 'quarto';
export type EstadoAnuncio = 'rascunho' | 'em_revisao' | 'publicado' | 'oculto' | 'recusado' | 'retirado' | 'expirado';
export type MotivoDenuncia = 'nao_existe' | 'preco_falso' | 'nao_e_dono' | 'fotos_alheias' | 'fraude' | 'outro';

export type Anuncio = {
  id: string;
  negocio: TipoNegocio;
  imovel: TipoImovel;
  titulo: string;
  preco: number;
  /** Arrendamento: preço por mês. */
  porMes: boolean;
  quartos?: number;
  casasBanho?: number;
  areaM2?: number;
  bairro: string;
  municipio: string;
  lat: number;
  lon: number;
  pontoExacto: boolean;
  descricao: string;
  fotos: string[];
  consentimento: { proprietario: boolean; autorizacao: boolean; data: number } | null;
  estado: EstadoAnuncio;
  denuncias: { autor: string; motivo: MotivoDenuncia; data: number }[];
  criado: number;
  expira: number;
  exemplo?: boolean;
};

export const NEGOCIOS: [TipoNegocio, string][] = [['venda', 'Venda'], ['arrendamento', 'Arrendamento']];
export const IMOVEIS: [TipoImovel, string][] = [['apartamento', 'Apartamento'], ['moradia', 'Moradia'], ['terreno', 'Terreno'], ['loja', 'Loja'], ['escritorio', 'Escritório'], ['armazem', 'Armazém'], ['quarto', 'Quarto']];
export const MOTIVOS: [MotivoDenuncia, string][] = [['nao_existe', 'O imóvel não existe'], ['preco_falso', 'Preço enganador'], ['nao_e_dono', 'Quem anuncia não é o dono'], ['fotos_alheias', 'Fotografias de outro imóvel'], ['fraude', 'Pede dinheiro adiantado'], ['outro', 'Outro motivo']];
export const VALIDADE_DIAS = 60;
export const DENUNCIAS_OCULTAR = 3;
const DIA = 86_400_000;

export function validarAnuncio(a: Partial<Anuncio>): string[] {
  const e: string[] = [];
  if (!a.negocio || !NEGOCIOS.some(([k]) => k === a.negocio)) e.push('Escolha venda ou arrendamento.');
  if (!a.imovel || !IMOVEIS.some(([k]) => k === a.imovel)) e.push('Escolha o tipo de imóvel.');
  if (!a.titulo || a.titulo.trim().length < 6 || a.titulo.length > 90) e.push('Escreva um título entre 6 e 90 letras.');
  if (!(typeof a.preco === 'number' && a.preco > 0 && a.preco < 1e12)) e.push('Escreva o preço em kwanzas.');
  if (a.quartos !== undefined && !(Number.isInteger(a.quartos) && a.quartos >= 0 && a.quartos <= 30)) e.push('Número de quartos inválido.');
  if (a.areaM2 !== undefined && !(a.areaM2 > 0 && a.areaM2 < 1e7)) e.push('Área inválida.');
  if (!a.bairro?.trim() || !a.municipio?.trim()) e.push('Indique o bairro e o município.');
  if (typeof a.lat !== 'number' || typeof a.lon !== 'number' || Math.abs(a.lat) > 90 || Math.abs(a.lon) > 180) e.push('Marque o imóvel no mapa.');
  if (!a.consentimento || !(a.consentimento.proprietario || a.consentimento.autorizacao)) e.push('Só o proprietário, ou quem tem autorização escrita dele, pode anunciar.');
  if (a.descricao && a.descricao.length > 2000) e.push('A descrição tem no máximo 2000 letras.');
  if (a.fotos && a.fotos.length > 12) e.push('No máximo 12 fotografias.');
  return e;
}

/** Posição mostrada aos outros: arredondada a cerca de 110 m, salvo escolha do proprietário. */
export const posicaoPublica = (a: Pick<Anuncio, 'lat' | 'lon' | 'pontoExacto'>) =>
  (a.pontoExacto ? { lat: a.lat, lon: a.lon } : { lat: Math.round(a.lat * 1000) / 1000, lon: Math.round(a.lon * 1000) / 1000 });

/** Estado depois das denúncias e da validade. As denúncias contam uma vez por pessoa. */
export function estadoActual(a: Anuncio, agora: number): EstadoAnuncio {
  if (['rascunho', 'recusado', 'retirado'].includes(a.estado)) return a.estado;
  if (agora > a.expira) return 'expirado';
  const pessoas = new Set(a.denuncias.map((d) => d.autor)).size;
  if (a.estado === 'publicado' && pessoas >= DENUNCIAS_OCULTAR) return 'oculto';
  return a.estado;
}

export function denunciar(a: Anuncio, autor: string, motivo: MotivoDenuncia, agora: number): Anuncio {
  if (a.denuncias.some((d) => d.autor === autor)) return a;
  return { ...a, denuncias: [...a.denuncias, { autor, motivo, data: agora }] };
}

export const renovar = (a: Anuncio, agora: number): Anuncio => ({ ...a, expira: agora + VALIDADE_DIAS * DIA, estado: a.estado === 'expirado' ? 'em_revisao' : a.estado });

export type FiltroImoveis = { negocio?: TipoNegocio; imovel?: TipoImovel; precoMax?: number; quartosMin?: number };
/** Anúncios visíveis aos outros (publicados, não ocultos nem expirados) que cumprem o filtro, do mais barato ao mais caro. */
export function filtrar(lista: Anuncio[], f: FiltroImoveis, agora: number): Anuncio[] {
  return lista.filter((a) => estadoActual(a, agora) === 'publicado'
    && (!f.negocio || a.negocio === f.negocio) && (!f.imovel || a.imovel === f.imovel)
    && (!f.precoMax || a.preco <= f.precoMax) && (!f.quartosMin || (a.quartos ?? 0) >= f.quartosMin))
    .sort((x, y) => x.preco - y.preco || (x.id < y.id ? -1 : 1));
}

export const NOME_ESTADO: Record<EstadoAnuncio, string> = {
  rascunho: 'Rascunho no telefone', em_revisao: 'À espera de revisão', publicado: 'Publicado', oculto: 'Oculto por denúncias',
  recusado: 'Recusado na revisão', retirado: 'Retirado', expirado: 'Expirado',
};
