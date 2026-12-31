/// <reference types="jest" />
import { archiveYears, charactersFrom, pageFrom, streamingFrom, todayWeekday, westernName } from '../apps/anime/jikan';

describe('Anime: Jikan', () => {
  test('personagens: principais primeiro, nome ocidental e voz japonesa', () => {
    const list = charactersFrom([
      { character: { mal_id: 2, name: 'Arlert, Armin', images: { jpg: { image_url: 'http://cdn/a.jpg' } } }, role: 'Supporting', voice_actors: [{ language: 'English', person: { name: 'Someone' } }] },
      { character: { mal_id: 1, name: 'Yeager, Eren' }, role: 'Main', voice_actors: [{ language: 'Japanese', person: { name: 'Kaji, Yuuki' } }] },
      { character: { name: 'Sem id' }, role: 'Main' },
    ]);
    expect(list.map((c) => c.name)).toEqual(['Eren Yeager', 'Armin Arlert']);
    expect(list[0]).toMatchObject({ role: 'Principal', voice: 'Yuuki Kaji' });
    expect(list[1]).toMatchObject({ role: 'Secundária', image: 'https://cdn/a.jpg' });
    expect(list[1].voice).toBeUndefined();
    expect(charactersFrom(null)).toEqual([]);
  });
  test('nomes sem vírgula ficam como estão', () => {
    expect(westernName('Naruto')).toBe('Naruto');
    expect(westernName('A, B, C')).toBe('A, B, C');
  });
  test('streaming oficial: só https e sem repetidos', () => {
    expect(streamingFrom([{ name: 'Crunchyroll', url: 'https://cr.com/x' }, { name: 'Dup', url: 'https://cr.com/x' }, { name: 'Inseguro', url: 'http://x' }, { url: 'https://sem-nome' }]))
      .toEqual([{ site: 'Crunchyroll', url: 'https://cr.com/x' }]);
  });
  test('páginas: itens sem conteúdo adulto e indicação da seguinte', () => {
    const p = pageFrom({
      data: [
        { mal_id: 1, title: 'Série A', genres: [{ name: 'Action' }] },
        { mal_id: 2, title: 'Adulto', explicit_genres: [{ name: 'Hentai' }] },
        { mal_id: 3, title: 'Rx', rating: 'Rx - Hentai' },
      ],
      pagination: { current_page: 2, has_next_page: true, items: { total: 120 } },
    }, 'anime', 2);
    expect(p.items.map((m) => m.id)).toEqual(['mal:anime:1']);
    expect(p.items[0].genres).toEqual(['Acção']);
    expect(p).toMatchObject({ page: 2, hasNext: true, total: 120 });
    expect(pageFrom(null, 'manga', 1)).toEqual({ items: [], page: 1, hasNext: false, total: undefined });
  });
  test('dia da semana e anos do arquivo', () => {
    expect(todayWeekday(new Date(2026, 11, 28))).toBe('monday');
    expect(todayWeekday(new Date(2027, 0, 3))).toBe('sunday');
    const ys = archiveYears(2026, 2024);
    expect(ys).toEqual([2027, 2026, 2025, 2024]);
  });
});
