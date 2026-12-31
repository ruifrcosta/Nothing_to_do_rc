import { qs } from '@nothing/core/http';
import { jikan, jkList, type JkItem, type Kind, type LinkItem, type Media, type Season } from './api';

/*
 * Mais dados da Jikan (MyAnimeList): personagens e vozes, serviços oficiais de streaming por série,
 * horário da semana, arquivo de temporadas e pesquisa com páginas. Só metadados e ligações oficiais:
 * nada aqui é um episódio. Normalizadores puros testados em __tests__/anime-jikan.test.ts.
 */

const H = 3600000;

export type Character = { id: number; name: string; role: 'Principal' | 'Secundária'; image?: string; voice?: string };
export type JkPage = { items: Media[]; page: number; hasNext: boolean; total?: number };

type JkCharacterRow = {
  character?: { mal_id?: number; name?: string; images?: { jpg?: { image_url?: string } } };
  role?: string;
  voice_actors?: { language?: string; person?: { name?: string } }[];
};

/** "Ackerman, Mikasa" para "Mikasa Ackerman". */
export const westernName = (n: string) => (/^[^,]+,\s*[^,]+$/.test(n) ? n.split(',').map((x) => x.trim()).reverse().join(' ') : n.trim());

/** Personagens: principais primeiro, com a voz japonesa original. */
export function charactersFrom(data: unknown, max = 30): Character[] {
  const rows = (Array.isArray(data) ? data : []) as JkCharacterRow[];
  return rows
    .filter((r) => r?.character?.mal_id && r.character.name)
    .map((r) => {
      const jp = r.voice_actors?.find((v) => /japanese/i.test(v.language ?? ''))?.person?.name;
      return {
        id: r.character!.mal_id!,
        name: westernName(String(r.character!.name)),
        role: /main/i.test(r.role ?? '') ? 'Principal' as const : 'Secundária' as const,
        image: r.character!.images?.jpg?.image_url?.replace(/^http:/, 'https:'),
        voice: jp ? westernName(String(jp)) : undefined,
      };
    })
    .sort((a, b) => (a.role === b.role ? 0 : a.role === 'Principal' ? -1 : 1))
    .slice(0, max);
}

/** Serviços oficiais de streaming (só endereços https). */
export function streamingFrom(data: unknown): LinkItem[] {
  const rows = (Array.isArray(data) ? data : []) as { name?: string; url?: string }[];
  const seen = new Set<string>();
  return rows.filter((r) => r?.name && /^https:\/\//.test(r.url ?? '')).filter((r) => { const k = r.url!; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((r) => ({ site: String(r.name), url: String(r.url) }));
}

/** Página da Jikan: itens, número e se há seguinte. */
export function pageFrom(r: { data?: JkItem[]; pagination?: { current_page?: number; has_next_page?: boolean; items?: { total?: number } } } | null | undefined, kind: Kind, page: number): JkPage {
  return { items: jkList(r?.data, kind), page: r?.pagination?.current_page ?? page, hasNext: !!r?.pagination?.has_next_page, total: r?.pagination?.items?.total };
}

export const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
export type Weekday = typeof WEEKDAYS[number];
export const WEEKDAY_PT: Record<Weekday, string> = { monday: 'Segunda', tuesday: 'Terça', wednesday: 'Quarta', thursday: 'Quinta', friday: 'Sexta', saturday: 'Sábado', sunday: 'Domingo' };
/** Dia da semana de hoje no formato da Jikan. */
export const todayWeekday = (d = new Date()): Weekday => WEEKDAYS[(d.getDay() + 6) % 7];

const SEASON_JK: Record<Season, string> = { WINTER: 'winter', SPRING: 'spring', SUMMER: 'summer', FALL: 'fall' };

export async function characters(malId: number): Promise<Character[]> {
  const r = await jikan<{ data?: unknown }>(`/anime/${malId}/characters`, 24 * H);
  return charactersFrom(r?.data);
}

export async function officialStreaming(malId: number): Promise<LinkItem[]> {
  const r = await jikan<{ data?: unknown }>(`/anime/${malId}/streaming`, 24 * H);
  return streamingFrom(r?.data);
}

export async function schedule(day: Weekday, page = 1): Promise<JkPage> {
  const r = await jikan<any>(`/schedules?${qs({ filter: day, sfw: 'true', page, limit: 25 })}`, 3 * H);
  return pageFrom(r, 'anime', page);
}

export async function seasonPage(year: number, season: Season, page = 1): Promise<JkPage> {
  const r = await jikan<any>(`/seasons/${year}/${SEASON_JK[season]}?${qs({ sfw: 'true', page, limit: 25 })}`, 12 * H);
  return pageFrom(r, 'anime', page);
}

export async function searchPage(kind: Kind, q: string, page = 1): Promise<JkPage> {
  const r = await jikan<any>(`/${kind}?${qs({ q, sfw: 'true', page, limit: 25, order_by: 'popularity' })}`, 6 * H);
  return pageFrom(r, kind, page);
}

/** Anos disponíveis no arquivo de temporadas, do actual para trás. */
export const archiveYears = (now = new Date().getFullYear(), from = 1990) => Array.from({ length: now - from + 2 }, (_, i) => now + 1 - i);
