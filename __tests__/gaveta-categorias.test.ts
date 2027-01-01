import {
  ARRUMACAO_ORIGEM, CATEGORIAS, CacheCategorias, ESPECIAIS, PACOTES, categoriaAutomatica, categoriaDe, chaveDe, chaveUso, completarOrdem,
  descreverMosaico, eCategoria, emLinhas, montarBiblioteca, moverNaOrdem, moverPara, nomeDa, normalizarArrumacao, palavras, pecasDoMosaico,
  type Arrumacao, type CatId, type ItemBiblioteca,
} from '../launcher/home/gaveta/categorias';
import { emFalta, juntarMeta } from '../launcher/home/gaveta/estado';

const app = (label: string, pkg: string, android?: number, sistema?: boolean) => ({ label, package: pkg, android, sistema });
const cat = (label: string, pkg: string, android?: number, sistema?: boolean) => categoriaAutomatica(app(label, pkg, android, sistema)).cat;

describe('gaveta: categorias', () => {
  it('tem as categorias pedidas, com nomes únicos e Outras no fim', () => {
    const nomes = CATEGORIAS.map((c) => c.nome);
    expect(new Set(nomes).size).toBe(nomes.length);
    for (const n of ['Social e Conversas', 'Produtividade e Finanças', 'Utilidades', 'Criatividade', 'Entretenimento', 'Música e Áudio', 'Leitura e Notícias',
      'Saúde e Desporto', 'Educação', 'Jogos', 'Viagens e Mapas', 'Compras e Comida', 'Outras', 'FDAIE']) expect(nomes).toContain(n);
    expect(CATEGORIAS[CATEGORIAS.length - 1].id).toBe('outras');
    expect(ESPECIAIS).toEqual({ sugestoes: 'Sugestões', recentes: 'Adicionadas recentemente' });
    expect(Object.values(PACOTES).every(eCategoria)).toBe(true);
  });

  it('apps comuns pela lista de pacotes', () => {
    expect(cat('WhatsApp', 'com.whatsapp')).toBe('social');
    expect(cat('Telegram', 'org.telegram.messenger')).toBe('social');
    expect(cat('Instagram', 'com.instagram.android')).toBe('social');
    expect(cat('Gmail', 'com.google.android.gm')).toBe('produtividade');
    expect(cat('Chrome', 'com.android.chrome')).toBe('utilidades');
    expect(cat('YouTube', 'com.google.android.youtube')).toBe('entretenimento');
    expect(cat('Spotify', 'com.spotify.music')).toBe('musica');
    expect(cat('Maps', 'com.google.android.apps.maps')).toBe('viagens');
    expect(cat('Uber', 'com.ubercab')).toBe('viagens');
    expect(cat('Uber Eats', 'com.ubercab.eats')).toBe('compras');
    expect(cat('Câmara', 'com.sec.android.app.camera')).toBe('criatividade');
    expect(cat('Duolingo', 'com.duolingo')).toBe('educacao');
    expect(cat('Strava', 'com.strava')).toBe('saude');
    expect(cat('Wikipedia', 'org.wikipedia')).toBe('informacao');
    expect(categoriaAutomatica(app('Play Store', 'com.android.vending')).razao).toBe('lista');
  });

  it('a lista de pacotes ganha à categoria declarada, e a declarada ganha às palavras', () => {
    // O YouTube declara VIDEO (2): fica em Entretenimento na mesma.
    expect(cat('YouTube', 'com.google.android.youtube', 7)).toBe('entretenimento');
    expect(categoriaAutomatica(app('Qualquer', 'com.exemplo.qualquer', 0)).razao).toBe('android');
    expect(cat('Mapa do Tesouro', 'com.exemplo.tesouro', 0)).toBe('jogos');
    expect(cat('Notas rápidas', 'com.exemplo.notas', 3)).toBe('criatividade');
    expect(cat('X', 'com.exemplo.x', 8)).toBe('utilidades');
    expect(cat('Sem categoria', 'com.exemplo.y', -1)).toBe('outras');
  });

  it('bancos, carteiras, operadoras e serviços de Angola pelo nome', () => {
    expect(cat('BAI Directo', 'ao.co.exemplo.app')).toBe('produtividade');
    expect(cat('BFA Net', 'ao.exemplo.net')).toBe('produtividade');
    expect(cat('Banco BIC', 'ao.exemplo.bic')).toBe('produtividade');
    expect(cat('Multicaixa Express', 'ao.exemplo.mcx')).toBe('produtividade');
    expect(cat('Unitel Money', 'ao.exemplo.money')).toBe('produtividade');
    expect(cat('My Unitel', 'ao.exemplo.self')).toBe('utilidades');
    expect(cat('Yango', 'com.exemplo.taxi')).toBe('viagens');
    expect(cat('Tupuca', 'ao.exemplo.tupuca')).toBe('compras');
    // Pelo pacote, quando o nome é outro.
    expect(cat('Internet Banking', 'ao.co.bancobai.app')).toBe('produtividade');
    expect(cat('Carteira', 'ao.emis.mcx.app')).toBe('produtividade');
  });

  it('palavras inteiras: Baidu não é o BAI, e o nome pesa mais do que o pacote', () => {
    expect(cat('Baidu', 'com.baidu.searchbox')).not.toBe('produtividade');
    expect(cat('Rádio Luanda', 'com.exemplo.player')).toBe('musica');
    expect(cat('Previsão do Tempo', 'com.exemplo.forecast')).toBe('informacao');
    expect(cat('Meu Treino', 'com.exemplo.app')).toBe('saude');
    expect(cat('Xadrez', 'com.exemplo.app')).toBe('jogos');
    expect(cat('Sem pistas', 'com.exemplo.weatherpro')).toBe('informacao');
    expect(palavras('MultiCaixa-Express 2')).toEqual(['multi', 'caixa', 'express', '2']);
    expect(palavras('Câmara')).toEqual(['camara']);
  });

  it('famílias de pacotes e apps do sistema', () => {
    expect(cat('Clash Royale', 'com.supercell.clashroyale')).toBe('jogos');
    expect(cat('Candy Crush', 'com.king.candycrushsaga')).toBe('jogos');
    expect(cat('Serviço', 'com.samsung.android.qualquer')).toBe('utilidades');
    expect(cat('Algo', 'org.exemplo.algo', undefined, true)).toBe('utilidades');
    expect(cat('Algo', 'org.exemplo.algo')).toBe('outras');
  });

  it('apps do FDAIE: módulos e versões autónomas', () => {
    expect(categoriaAutomatica({ label: 'Música', moduleId: 'audio' }).cat).toBe('fdaie');
    expect(cat('Música FDAIE', 'com.osam.nothing.musica')).toBe('fdaie');
    expect(cat('FDAIE', 'com.osam.nothing')).toBe('fdaie');
    expect(cat('Outra', 'com.osam.nothingelse')).not.toBe('fdaie');
  });

  it('a escolha da pessoa ganha, e escolher a automática apaga a escolha', () => {
    const w = app('WhatsApp', 'com.whatsapp');
    let a: Arrumacao = ARRUMACAO_ORIGEM;
    a = moverPara(a, w, 'produtividade');
    expect(a.mover).toEqual({ 'p:com.whatsapp': 'produtividade' });
    expect(categoriaDe(w, a.mover)).toBe('produtividade');
    a = moverPara(a, w, 'social');
    expect(a.mover).toEqual({});
    expect(categoriaDe(w, { 'p:com.whatsapp': 'inexistente' as CatId })).toBe('social');
    expect(chaveDe({ moduleId: 'audio' })).toBe('m:audio');
    expect(chaveUso({ moduleId: 'audio' })).toBe('audio');
    expect(chaveUso({ package: 'com.whatsapp' })).toBe('app:com.whatsapp');
  });

  it('cache calcula cada app uma vez', () => {
    const c = new CacheCategorias();
    const apps = Array.from({ length: 250 }, (_, i) => app(`App ${i}`, `com.exemplo.app${i}`));
    for (let k = 0; k < 3; k++) for (const a of apps) c.de(a);
    expect(c.tamanho).toBe(250);
    expect(c.de(app('WhatsApp', 'com.whatsapp'))).toBe('social');
    const t = Date.now();
    const cc = new CacheCategorias();
    for (const a of apps) cc.de(a);
    expect(Date.now() - t).toBeLessThan(500);
  });
});

describe('gaveta: arrumação guardada', () => {
  it('normaliza o que vier estragado', () => {
    expect(normalizarArrumacao(null)).toEqual(ARRUMACAO_ORIGEM);
    expect(normalizarArrumacao('lixo')).toEqual(ARRUMACAO_ORIGEM);
    const n = normalizarArrumacao({
      modo: 'lista', sugestoes: false, mover: { 'p:a': 'jogos', 'p:b': 'nada', '': 'social' }, nomes: { jogos: '  Os meus jogos  ', nada: 'x', social: '' },
      escondidas: ['jogos', 'jogos', 'lixo'], ordem: ['jogos', 'social', 'jogos'],
    });
    expect(n.modo).toBe('lista');
    expect(n.sugestoes).toBe(false);
    expect(n.recentes).toBe(true);
    expect(n.mover).toEqual({ 'p:a': 'jogos' });
    expect(n.nomes).toEqual({ jogos: 'Os meus jogos' });
    expect(n.escondidas).toEqual(['jogos']);
    expect(n.ordem!.slice(0, 2)).toEqual(['jogos', 'social']);
    expect(n.ordem).toHaveLength(CATEGORIAS.length);
    expect(normalizarArrumacao({ modo: 'outro' }).modo).toBe('categorias');
  });

  it('nomes próprios e ordem', () => {
    expect(nomeDa('jogos', { nomes: {} })).toBe('Jogos');
    expect(nomeDa('jogos', { nomes: { jogos: 'Diversão' } })).toBe('Diversão');
    const o = completarOrdem([]);
    expect(o).toEqual(CATEGORIAS.map((c) => c.id));
    const m = moverNaOrdem(o, 'social', -1);
    expect(m.indexOf('social')).toBe(o.indexOf('social') - 1);
    expect(moverNaOrdem(o, o[0], -1)).toEqual(o);
    expect(moverNaOrdem(o, o[o.length - 1], 1)).toEqual(o);
  });
});

describe('gaveta: mosaicos como a Biblioteca de apps', () => {
  type It = ItemBiblioteca;
  const ap = (label: string, pkg: string): It => ({ key: `a:${pkg}/`, label, package: pkg });
  const mod = (label: string, id: string): It => ({ key: `m:${id}`, label, moduleId: id });
  const itens: It[] = [
    ap('WhatsApp', 'com.whatsapp'), ap('Telegram', 'org.telegram.messenger'), ap('Instagram', 'com.instagram.android'), ap('Facebook', 'com.facebook.katana'),
    ap('Mensagens', 'com.google.android.apps.messaging'), ap('Spotify', 'com.spotify.music'), ap('YouTube', 'com.google.android.youtube'),
    ap('Definições', 'com.android.settings'), ap('Sem nada', 'org.exemplo.nada'), mod('Música', 'audio'), mod('FDAIE', 'assistant'),
  ];
  const base = { itens, arrumacao: ARRUMACAO_ORIGEM, uso: {} as Record<string, number>, previstas: [] as string[], instalada: {} as Record<string, number>, agora: 1_000_000_000_000, categoria: (x: It) => categoriaAutomatica(x).cat };

  it('sem uso nem datas: só categorias, pela ordem de origem, com Outras no fim', () => {
    const m = montarBiblioteca(base);
    expect(m.map((x) => x.id)).toEqual(['fdaie', 'social', 'utilidades', 'entretenimento', 'musica', 'outras']);
    expect(m.find((x) => x.id === 'social')!.itens.map((x) => x.label)).toEqual(['Facebook', 'Instagram', 'Mensagens', 'Telegram', 'WhatsApp']);
  });

  it('Sugestões: previstas primeiro, depois as mais usadas; só apps que existem', () => {
    const m = montarBiblioteca({ ...base, previstas: ['app:com.spotify.music', 'app:com.desinstalada', 'audio'], uso: { 'app:com.whatsapp': 30, 'app:com.android.settings': 2 } });
    expect(m[0].id).toBe('sugestoes');
    expect(m[0].itens.map((x) => x.label)).toEqual(['Spotify', 'Música', 'WhatsApp', 'Definições']);
    // A categoria mais usada vem primeiro, como no iPhone.
    expect(m[1].id).toBe('social');
    expect(m[1].itens[0].label).toBe('WhatsApp');
  });

  it('Sugestões desligadas e sem dados não aparecem', () => {
    expect(montarBiblioteca({ ...base, arrumacao: { ...ARRUMACAO_ORIGEM, sugestoes: false }, previstas: ['audio'] }).some((x) => x.id === 'sugestoes')).toBe(false);
    expect(montarBiblioteca(base).some((x) => x.id === 'sugestoes')).toBe(false);
  });

  it('Adicionadas recentemente: últimos 30 dias, a mais nova primeiro, sem datas futuras', () => {
    const d = 86400000;
    const agora = base.agora;
    const m = montarBiblioteca({ ...base, instalada: { 'com.whatsapp': agora - 40 * d, 'com.spotify.music': agora - 2 * d, 'org.exemplo.nada': agora - d, 'com.android.settings': agora + 10 * d } });
    const r = m.find((x) => x.id === 'recentes')!;
    expect(r.itens.map((x) => x.label)).toEqual(['Sem nada', 'Spotify']);
    expect(montarBiblioteca({ ...base, arrumacao: { ...ARRUMACAO_ORIGEM, recentes: false }, instalada: { 'com.spotify.music': agora - d } }).some((x) => x.id === 'recentes')).toBe(false);
  });

  it('escolhas, nomes, categorias escondidas e ordem', () => {
    const a = normalizarArrumacao({ mover: { 'p:com.whatsapp': 'produtividade' }, nomes: { social: 'Amigos' }, escondidas: ['outras'], ordem: ['musica', 'produtividade'] });
    const m = montarBiblioteca({ ...base, arrumacao: a, categoria: (x: It) => categoriaDe(x, a.mover) });
    expect(m.map((x) => x.id).slice(0, 2)).toEqual(['musica', 'produtividade']);
    expect(m.find((x) => x.id === 'produtividade')!.itens.map((x) => x.label)).toEqual(['WhatsApp']);
    expect(m.find((x) => x.id === 'social')!.nome).toBe('Amigos');
    expect(m.some((x) => x.id === 'outras')).toBe(false);
  });

  it('peças do mosaico: três grandes e o grupo pequeno; quatro grandes quando cabem', () => {
    const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    expect(pecasDoMosaico(xs, false)).toEqual({ grandes: [1, 2, 3], pequenos: [4, 5, 6, 7], resto: 6 });
    expect(pecasDoMosaico([1, 2, 3, 4], false)).toEqual({ grandes: [1, 2, 3, 4], pequenos: [], resto: 0 });
    expect(pecasDoMosaico(xs, true).grandes).toEqual([1, 2, 3, 4]);
    expect(emLinhas([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(descreverMosaico('Jogos', 1)).toBe('Jogos, 1 app');
    expect(descreverMosaico('Jogos', 3)).toBe('Jogos, 3 apps');
  });

  it('200 apps montam depressa', () => {
    const muitos = Array.from({ length: 220 }, (_, i) => ap(`App ${i}`, `com.exemplo.jogo${i}`));
    const c = new CacheCategorias();
    const t = Date.now();
    const m = montarBiblioteca({ ...base, itens: muitos, categoria: (x) => c.de(x) });
    expect(Date.now() - t).toBeLessThan(300);
    expect(m.reduce((s, x) => s + x.itens.length, 0)).toBe(220);
  });
});

describe('gaveta: dados nativos em cache', () => {
  it('junta, tira desinstaladas e não muda quando não há nada novo', () => {
    const g = { a: { c: 0, i: 1, s: false }, b: { c: 4, i: 2, s: false } };
    const j = juntarMeta(g, { c: { c: -1, i: 3, s: true } }, ['a', 'c']);
    expect(j).toEqual({ a: { c: 0, i: 1, s: false }, c: { c: -1, i: 3, s: true } });
    expect(juntarMeta(j, {}, ['a', 'c'])).toBe(j);
    expect(emFalta(j, ['a', 'd', 'd'])).toEqual(['d']);
  });
});
