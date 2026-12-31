/*
 * Licenças da música aberta e regra única para transferir.
 * Sem importações: usado pela app e pela função catalogo da Neon (db/neon/functions/catalogo).
 *
 * Regra (docs/MUSICA.md):
 * - Creative Commons (todas as variantes deixam copiar para uso pessoal) e domínio público: transferir.
 * - Audius: só quando o artista marcou a faixa como transferível.
 * - Jamendo: só quando a API indica audiodownload_allowed.
 * - Internet Archive: licença CC ou domínio público, ou concerto ao vivo de banda que autoriza a partilha
 *   (Live Music Archive), nunca itens marcados só para ouvir (stream_only).
 * - Podcasts: o ficheiro do episódio que o próprio feed publica para transferir.
 * - Amostras do Deezer e tudo o resto: só ouvir.
 */

export type LicenceCode =
  | 'cc0' | 'pd' | 'cc-by' | 'cc-by-sa' | 'cc-by-nd' | 'cc-by-nc' | 'cc-by-nc-sa' | 'cc-by-nc-nd' | 'cc-sampling'
  | 'live-trade' | 'podcast' | 'artist' | 'preview' | 'unknown';

export type Licence = {
  code: LicenceCode;
  /** Nome curto para mostrar na interface. */
  label: string;
  /** Endereço oficial da licença, quando existe. */
  url?: string;
  /** Texto de atribuição: obra, autor, fonte. */
  attribution?: string;
};

const LABEL: Record<LicenceCode, string> = {
  cc0: 'Domínio público (CC0)',
  pd: 'Domínio público',
  'cc-by': 'CC BY',
  'cc-by-sa': 'CC BY-SA',
  'cc-by-nd': 'CC BY-ND',
  'cc-by-nc': 'CC BY-NC',
  'cc-by-nc-sa': 'CC BY-NC-SA',
  'cc-by-nc-nd': 'CC BY-NC-ND',
  'cc-sampling': 'CC Sampling+',
  'live-trade': 'Ao vivo, partilha autorizada pela banda',
  podcast: 'Episódio publicado pelo podcast',
  artist: 'Publicada pelo artista',
  preview: 'Amostra oficial de 30 segundos',
  unknown: 'Licença não indicada',
};

export const licenceLabel = (code: LicenceCode) => LABEL[code];

/** Licenças que permitem guardar uma cópia para uso pessoal. */
const FREE = new Set<LicenceCode>(['cc0', 'pd', 'cc-by', 'cc-by-sa', 'cc-by-nd', 'cc-by-nc', 'cc-by-nc-sa', 'cc-by-nc-nd', 'cc-sampling', 'live-trade']);
export const isFreeLicence = (code: LicenceCode) => FREE.has(code);

/** Lê a licença a partir do endereço ou do nome (Creative Commons, domínio público). */
export function parseLicence(raw?: string | null): Licence {
  const s = String(raw ?? '').trim();
  if (!s) return { code: 'unknown', label: LABEL.unknown };
  const k = s.toLowerCase();
  const url = /^https?:\/\//.test(s) ? s.replace(/^http:/, 'https:') : undefined;
  let code: LicenceCode = 'unknown';
  if (/publicdomain\/zero|\bcc0\b|cc-0|creative commons zero/.test(k)) code = 'cc0';
  else if (/publicdomain\/mark|public domain|domínio público|dominio publico|\bpdm\b|publicdomain/.test(k)) code = 'pd';
  else if (/sampling/.test(k)) code = 'cc-sampling';
  else if (/creativecommons|creative commons|\bcc[ -]by\b|attribution/.test(k) && !/all rights reserved/.test(k)) {
    const nc = /\bnc\b|-nc|noncommercial|non-commercial|non commercial/.test(k);
    const sa = /\bsa\b|-sa|sharealike|share-alike|share alike/.test(k);
    const nd = /\bnd\b|-nd|noderiv|no-deriv|no deriv/.test(k);
    code = nc ? (sa ? 'cc-by-nc-sa' : nd ? 'cc-by-nc-nd' : 'cc-by-nc') : sa ? 'cc-by-sa' : nd ? 'cc-by-nd' : 'cc-by';
  }
  return { code, label: LABEL[code], ...(url ? { url } : {}) };
}

/** Licença sem endereço, por código. */
export const licenceOf = (code: LicenceCode, attribution?: string, url?: string): Licence => ({ code, label: LABEL[code], ...(url ? { url } : {}), ...(attribution ? { attribution } : {}) });

export type SourceId = 'audius' | 'jamendo' | 'ia' | 'ccmixter' | 'librivox' | 'podcast' | 'deezer';

export type DownloadFacts = {
  source: SourceId;
  licence: LicenceCode;
  /** Audius: o artista deixou transferir (is_downloadable). Jamendo: audiodownload_allowed. */
  flag?: boolean;
  /** Internet Archive: item marcado só para ouvir. */
  streamOnly?: boolean;
  /** Endereço do ficheiro a transferir. */
  url?: string;
};

/** Decide se uma faixa se pode guardar no telefone. Uma só regra para a app e para a função. */
export function downloadAllowed(f: DownloadFacts): boolean {
  if (!f.url || !/^https:\/\//.test(f.url)) return false;
  switch (f.source) {
    case 'audius': return f.flag === true;
    case 'jamendo': return f.flag === true && isFreeLicence(f.licence);
    case 'ia': return !f.streamOnly && isFreeLicence(f.licence);
    case 'ccmixter': return isFreeLicence(f.licence);
    case 'librivox': return f.licence === 'pd' || f.licence === 'cc0';
    case 'podcast': return f.licence === 'podcast' || isFreeLicence(f.licence);
    default: return false;
  }
}

/** Linha de atribuição para a interface: "Obra, de Autor. Licença. Fonte". */
export function attributionLine(t: { title: string; artist?: string; source: SourceId; licence: Licence }): string {
  const src = SOURCE_NAME[t.source];
  return [`${t.title}${t.artist ? `, de ${t.artist}` : ''}`, t.licence.label, src].filter(Boolean).join('. ');
}

export const SOURCE_NAME: Record<SourceId, string> = {
  audius: 'Audius',
  jamendo: 'Jamendo',
  ia: 'Internet Archive',
  ccmixter: 'ccMixter',
  librivox: 'LibriVox',
  podcast: 'Feed do podcast',
  deezer: 'Deezer',
};
