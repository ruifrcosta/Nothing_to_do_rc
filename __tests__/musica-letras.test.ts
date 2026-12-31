import { deLrclib, escolherLetra, lerLrc, linhaActiva, lrclibPesquisaUrl, lrclibUrl, pedidoLetra } from '../packages/services/musica/letras';

describe('letras: LRC', () => {
  it('lê tempos com centésimos e milésimos e ordena', () => {
    const l = lerLrc('[ar:Artista]\n[00:12.50]Segunda\n[00:01.000]Primeira\n[01:02]Terceira');
    expect(l).toEqual([{ t: 1, texto: 'Primeira' }, { t: 12.5, texto: 'Segunda' }, { t: 62, texto: 'Terceira' }]);
  });

  it('aceita várias etiquetas na mesma linha e linhas vazias como pausas', () => {
    const l = lerLrc('[00:05.00][00:20.00]Refrão\n[00:10.00]');
    expect(l.map((x) => [x.t, x.texto])).toEqual([[5, 'Refrão'], [10, ''], [20, 'Refrão']]);
  });

  it('aplica o desvio e tira as etiquetas de palavra', () => {
    const l = lerLrc('[offset:+500]\n[00:02.00]<00:02.00>Olá <00:02.40>mundo');
    expect(l).toEqual([{ t: 1.5, texto: 'Olá mundo' }]);
  });

  it('ignora texto sem tempos e entradas inválidas', () => {
    expect(lerLrc('sem tempos\n[xx:yy]nada')).toEqual([]);
    expect(lerLrc(null)).toEqual([]);
    expect(lerLrc(undefined)).toEqual([]);
  });

  it('encontra a linha activa', () => {
    const l = lerLrc('[00:01.00]a\n[00:05.00]b\n[00:09.00]c');
    expect(linhaActiva(l, 0.5)).toBe(-1);
    expect(linhaActiva(l, 1)).toBe(0);
    expect(linhaActiva(l, 6)).toBe(1);
    expect(linhaActiva(l, 100)).toBe(2);
    expect(linhaActiva([], 3)).toBe(-1);
    expect(linhaActiva(l, NaN)).toBe(-1);
  });
});

describe('letras: pedido ao LRCLIB', () => {
  it('limpa o título e tira o artista do subtítulo', () => {
    expect(pedidoLetra({ title: 'Canção (Official Video)', subtitle: 'Artista, Álbum', duration: 201.6 })).toEqual({ artista: 'Artista', titulo: 'Canção', duracao: 202 });
    expect(pedidoLetra({ title: 'Só título', subtitle: '' })).toBeNull();
    expect(pedidoLetra({ title: 'Emissão', subtitle: 'Rádio' })).toBeNull();
  });

  it('monta os endereços', () => {
    expect(lrclibUrl({ artista: 'Bonga', titulo: 'Mona Ki Ngi Xica', duracao: 180 }))
      .toBe('https://lrclib.net/api/get?artist_name=Bonga&track_name=Mona%20Ki%20Ngi%20Xica&duration=180');
    expect(lrclibPesquisaUrl({ artista: 'A', titulo: 'B & C' })).toBe('https://lrclib.net/api/search?track_name=B%20%26%20C&artist_name=A');
  });

  it('converte a resposta e recusa respostas vazias', () => {
    const l = deLrclib({ id: 7, plainLyrics: 'um\ndois\n\n', syncedLyrics: '[00:01.00]um\n[00:02.00]dois', instrumental: false });
    expect(l).toEqual({ linhas: [{ t: 1, texto: 'um' }, { t: 2, texto: 'dois' }], simples: ['um', 'dois'], instrumental: false, fonte: 'lrclib', id: 7 });
    expect(deLrclib({ plainLyrics: '', syncedLyrics: null })).toBeNull();
    expect(deLrclib(null)).toBeNull();
    expect(deLrclib({ instrumental: true })?.instrumental).toBe(true);
  });

  it('escolhe o resultado do mesmo artista, com duração próxima e com tempos', () => {
    const lista = [
      { id: 1, artistName: 'Outro', trackName: 'Canção', duration: 200, syncedLyrics: '[00:01.00]x' },
      { id: 2, artistName: 'Artista', trackName: 'Canção', duration: 260, plainLyrics: 'longe' },
      { id: 3, artistName: 'Ártista', trackName: 'Canção', duration: 201, plainLyrics: 'perto' },
      { id: 4, artistName: 'Artista', trackName: 'Canção', duration: 199, syncedLyrics: '[00:01.00]certa' },
    ];
    expect(escolherLetra(lista, { artista: 'Artista', titulo: 'Canção', duracao: 200 })?.id).toBe(4);
    expect(escolherLetra([{ artistName: 'Ninguém', trackName: 'Outra' }], { artista: 'Artista', titulo: 'Canção' })).toBeNull();
    expect(escolherLetra('lixo', { artista: 'a', titulo: 'b' })).toBeNull();
  });
});

describe('letras: partes do título', () => {
  it('mantém parênteses que fazem parte do nome', () => {
    expect(pedidoLetra({ title: 'Canção (Claudio Remix)', subtitle: 'A' })?.titulo).toBe('Canção (Claudio Remix)');
    expect(pedidoLetra({ title: 'Canção [Lyric Video]', subtitle: 'A' })?.titulo).toBe('Canção');
    expect(pedidoLetra({ title: 'Canção (Remastered 2011)', subtitle: 'A' })?.titulo).toBe('Canção');
  });
});
