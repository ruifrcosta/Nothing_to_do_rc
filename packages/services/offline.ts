// Conteúdo offline próprio do NOTHING, usado quando uma fonte em directo falha.
// Só textos de domínio público ou escritos para a app.

export const VERSES = [
  { ref: 'João 3:16', text: 'Porque Deus amou o mundo de tal maneira que deu o seu Filho unigénito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna.' },
  { ref: 'Salmos 23:1', text: 'O Senhor é o meu pastor; nada me faltará.' },
  { ref: 'Filipenses 4:13', text: 'Posso todas as coisas naquele que me fortalece.' },
  { ref: 'Josué 1:9', text: 'Não to mandei eu? Esforça-te, e tem bom ânimo; não pasmes, nem te espantes, porque o Senhor, teu Deus, é contigo por onde quer que andares.' },
  { ref: 'Mateus 11:28', text: 'Vinde a mim, todos os que estais cansados e oprimidos, e eu vos aliviarei.' },
  { ref: 'Salmos 46:1', text: 'Deus é o nosso refúgio e fortaleza, socorro bem presente na angústia.' },
  { ref: 'Provérbios 3:5', text: 'Confia no Senhor de todo o teu coração e não te estribes no teu próprio entendimento.' },
];

export const QUOTES = [
  { text: 'Tudo vale a pena se a alma não é pequena.', author: 'Fernando Pessoa' },
  { text: 'Não é porque as coisas são difíceis que não ousamos; é porque não ousamos que elas são difíceis.', author: 'Séneca' },
  { text: 'A felicidade da tua vida depende da qualidade dos teus pensamentos.', author: 'Marco Aurélio' },
  { text: 'Não importa quão devagar vás, desde que não pares.', author: 'Confúcio' },
  { text: 'Uma viagem de mil léguas começa com um único passo.', author: 'Lao-Tsé' },
  { text: 'Somos aquilo que fazemos repetidamente. A excelência não é um acto, é um hábito.', author: 'Atribuído a Aristóteles' },
  { text: 'Primeiro diz a ti mesmo o que queres ser; depois faz o que tens de fazer.', author: 'Epicteto' },
];

export type Exercise = { id: string; name: string; muscles: string; steps: string; seconds?: number; reps?: number };

export const EXERCISES: Exercise[] = [
  { id: 'agachamento', name: 'Agachamento', muscles: 'Pernas e glúteos', steps: 'Pés à largura dos ombros, desça como quem se senta, joelhos alinhados com os pés, suba a empurrar o chão.', reps: 15 },
  { id: 'flexoes', name: 'Flexões', muscles: 'Peito, ombros e tríceps', steps: 'Mãos por baixo dos ombros, corpo em linha recta, desça até quase tocar no chão e suba. Apoie os joelhos se precisar.', reps: 10 },
  { id: 'prancha', name: 'Prancha', muscles: 'Abdómen e lombar', steps: 'Antebraços no chão, corpo em linha da cabeça aos calcanhares, abdómen contraído, respiração calma.', seconds: 40 },
  { id: 'afundo', name: 'Afundo alternado', muscles: 'Pernas e equilíbrio', steps: 'Dê um passo largo à frente, desça até os dois joelhos fazerem 90 graus, volte e troque de perna.', reps: 12 },
  { id: 'ponte', name: 'Ponte de glúteos', muscles: 'Glúteos e lombar', steps: 'Deitado de costas, joelhos dobrados, eleve a anca até alinhar com os joelhos, pause e desça devagar.', reps: 15 },
  { id: 'polichinelo', name: 'Polichinelos', muscles: 'Cardio', steps: 'Salte abrindo pernas e braços ao mesmo tempo, volte a fechar. Ritmo constante.', seconds: 45 },
  { id: 'escalador', name: 'Escalador', muscles: 'Cardio e abdómen', steps: 'Em posição de flexão, leve os joelhos ao peito em alternância, sem levantar a anca.', seconds: 30 },
  { id: 'superman', name: 'Super-homem', muscles: 'Costas', steps: 'De barriga para baixo, eleve braços e pernas ao mesmo tempo, segure dois segundos e desça.', reps: 12 },
];

export const PLANS = [
  { id: 'corpo-inteiro', name: 'Corpo inteiro', minutes: 20, level: 'Iniciante', rounds: 3, items: ['polichinelo', 'agachamento', 'flexoes', 'prancha', 'ponte'] },
  { id: 'forca-casa', name: 'Força em casa', minutes: 25, level: 'Intermédio', rounds: 4, items: ['agachamento', 'afundo', 'flexoes', 'superman', 'prancha'] },
  { id: 'cardio-curto', name: 'Cardio curto', minutes: 12, level: 'Todos', rounds: 3, items: ['polichinelo', 'escalador', 'agachamento'] },
];

export const READINGS = [
  {
    id: 'lusiadas-1',
    title: 'Os Lusíadas, Canto I',
    author: 'Luís de Camões',
    text: 'As armas e os barões assinalados,\nQue da ocidental praia Lusitana,\nPor mares nunca de antes navegados,\nPassaram ainda além da Taprobana,\nEm perigos e guerras esforçados,\nMais do que prometia a força humana,\nE entre gente remota edificaram\nNovo Reino, que tanto sublimaram;',
  },
  {
    id: 'mar-portugues',
    title: 'Mar Português',
    author: 'Fernando Pessoa',
    text: 'Ó mar salgado, quanto do teu sal\nSão lágrimas de Portugal!\nPor te cruzarmos, quantas mães choraram,\nQuantos filhos em vão rezaram!\nQuantas noivas ficaram por casar\nPara que fosses nosso, ó mar!',
  },
];

// Canais de TV em directo, só nos sites e canais oficiais de cada emissora.
// Nada de listas que juntam sinais de terceiros. Cada endereço é o domínio da própria emissora
// ou o canal oficial dela no YouTube; onde não se sabe a página exacta da emissão, abre a página inicial.
export type TvGroup = 'Angola' | 'Portugal' | 'Brasil' | 'Lusofonia' | 'Notícias internacionais' | 'Desporto' | 'Música' | 'Infantil' | 'Ciência';
/**
 * youtubeId: id do canal oficial (UC...), para a emissão em directo no leitor incorporado; youtube: nome @ do canal.
 * Cada youtubeId foi confirmado em 27/12/2026 em páginas públicas de estatísticas (vidIQ, NoxInfluencer) que ligam a youtube.com/channel/<id>.
 * Canal sem id confirmado fica só com o nome @ (abre a página do canal dentro do NOTHING) ou com o site da emissora.
 */
export type TvChannel = { id: string; name: string; group: TvGroup; web: string; youtube?: string; youtubeId?: string; note?: string };

export const TV_GROUPS: TvGroup[] = ['Angola', 'Portugal', 'Brasil', 'Lusofonia', 'Notícias internacionais', 'Desporto', 'Música', 'Infantil', 'Ciência'];

export const TV_CHANNELS: TvChannel[] = [
  { id: 'tpa', name: 'TPA', group: 'Angola', web: 'https://www.tpaonline.ao', note: 'TPA 1, TPA 2 e TPA Notícias no site da emissora' },
  { id: 'rtp-africa-ao', name: 'RTP África', group: 'Angola', web: 'https://www.rtp.pt/play/direto/rtpafrica', note: 'Emissão para os países africanos de língua portuguesa' },

  { id: 'rtp1', name: 'RTP1', group: 'Portugal', web: 'https://www.rtp.pt/play/direto/rtp1' },
  { id: 'rtp2', name: 'RTP2', group: 'Portugal', web: 'https://www.rtp.pt/play/direto/rtp2' },
  { id: 'rtp3', name: 'RTP3', group: 'Portugal', web: 'https://www.rtp.pt/play/direto/rtp3', note: 'Informação' },
  { id: 'rtpmemoria', name: 'RTP Memória', group: 'Portugal', web: 'https://www.rtp.pt/play/direto/rtpmemoria' },
  { id: 'rtpi', name: 'RTP Internacional', group: 'Portugal', web: 'https://www.rtp.pt/play/direto/rtpinternacional' },
  { id: 'sic', name: 'SIC', group: 'Portugal', web: 'https://sic.pt', note: 'Site oficial; parte da emissão exige conta' },
  { id: 'sicn', name: 'SIC Notícias', group: 'Portugal', web: 'https://sicnoticias.pt' },
  { id: 'tvi', name: 'TVI', group: 'Portugal', web: 'https://tvi.pt' },
  { id: 'cnnpt', name: 'CNN Portugal', group: 'Portugal', web: 'https://cnnportugal.iol.pt' },
  { id: 'portocanal', name: 'Porto Canal', group: 'Portugal', web: 'https://portocanal.pt' },
  { id: 'parlamento', name: 'Canal Parlamento', group: 'Portugal', web: 'https://canal.parlamento.pt' },
  { id: 'euronews-pt', name: 'Euronews em português', group: 'Portugal', web: 'https://pt.euronews.com/live', youtube: '@euronewspt', youtubeId: 'UCUmEPYxmnyQDeRUcFkslmQw' },

  { id: 'tvbrasil', name: 'TV Brasil', group: 'Brasil', web: 'https://tvbrasil.ebc.com.br', note: 'Televisão pública' },
  { id: 'cultura', name: 'TV Cultura', group: 'Brasil', web: 'https://cultura.uol.com.br' },
  { id: 'globo', name: 'Globo', group: 'Brasil', web: 'https://globoplay.globo.com', note: 'Globoplay; a emissão em directo exige conta gratuita' },
  { id: 'cnnbr', name: 'CNN Brasil', group: 'Brasil', web: 'https://www.cnnbrasil.com.br', youtube: '@CNNbrasil', youtubeId: 'UCvdwhh_fDyWccR42-rReZLw' },
  { id: 'band', name: 'Band', group: 'Brasil', web: 'https://www.band.uol.com.br' },

  { id: 'rtp-africa', name: 'RTP África', group: 'Lusofonia', web: 'https://www.rtp.pt/play/direto/rtpafrica' },
  { id: 'rtc', name: 'RTC Cabo Verde', group: 'Lusofonia', web: 'https://www.rtc.cv' },
  { id: 'rtpi-luso', name: 'RTP Internacional', group: 'Lusofonia', web: 'https://www.rtp.pt/play/direto/rtpinternacional' },

  { id: 'dw', name: 'DW News', group: 'Notícias internacionais', web: 'https://www.dw.com/en/live-tv/channel-english', youtube: '@dwnews', youtubeId: 'UCknLrEdhRCp1aegoMqRaCZg', note: 'Em inglês' },
  { id: 'france24', name: 'France 24', group: 'Notícias internacionais', web: 'https://www.france24.com/en/live', youtube: '@FRANCE24English', youtubeId: 'UCQfwfsi5VrQ8yKZ-UWmAEFg', note: 'Em inglês' },
  { id: 'aje', name: 'Al Jazeera English', group: 'Notícias internacionais', web: 'https://www.aljazeera.com/live/', youtube: '@aljazeeraenglish', youtubeId: 'UCNye-wNBqNL5ZzHSJj3l8Bg', note: 'Em inglês' },
  { id: 'skynews', name: 'Sky News', group: 'Notícias internacionais', web: 'https://news.sky.com', youtube: '@SkyNews', youtubeId: 'UCoMdktPbSTixAyNGwb-UYkQ', note: 'Em inglês' },
  { id: 'africanews', name: 'Africanews', group: 'Notícias internacionais', web: 'https://www.africanews.com', youtube: '@africanews', youtubeId: 'UC1_E8NeF5QHY2dtdLRBCCLA', note: 'Notícias de África, em inglês e francês' },
  { id: 'trt', name: 'TRT World', group: 'Notícias internacionais', web: 'https://www.trtworld.com', youtube: '@trtworld', youtubeId: 'UC7fWeaHhqgM4Ry-RMpM2YYw', note: 'Em inglês' },
  { id: 'nhk', name: 'NHK World', group: 'Notícias internacionais', web: 'https://www3.nhk.or.jp/nhkworld/', note: 'Em inglês' },
  { id: 'euronews', name: 'Euronews', group: 'Notícias internacionais', web: 'https://pt.euronews.com/live', youtube: '@euronewspt', youtubeId: 'UCUmEPYxmnyQDeRUcFkslmQw', note: 'Em português' },

  { id: 'canal11', name: 'Canal 11', group: 'Desporto', web: 'https://canal11.pt', note: 'Canal da Federação Portuguesa de Futebol' },
  { id: 'fifaplus', name: 'FIFA+', group: 'Desporto', web: 'https://www.plus.fifa.com', note: 'Jogos e documentários gratuitos da FIFA' },
  { id: 'olympics', name: 'Olympics', group: 'Desporto', web: 'https://www.olympics.com/pt/', note: 'Canal olímpico oficial' },
  { id: 'redbull', name: 'Red Bull TV', group: 'Desporto', web: 'https://www.redbull.com', note: 'Desportos radicais e música' },

  { id: 'artec', name: 'ARTE Concert', group: 'Música', web: 'https://www.arte.tv/en/arte-concert/', note: 'Concertos completos' },
  { id: 'lofi', name: 'Lofi Girl', group: 'Música', web: 'https://www.youtube.com/@LofiGirl', youtube: '@LofiGirl', youtubeId: 'UCSJ4gkVC6NrvII8umztf0Ow', note: 'Emissão contínua no canal oficial' },
  { id: 'boiler', name: 'Boiler Room', group: 'Música', web: 'https://boilerroom.tv', note: 'Sessões ao vivo' },

  { id: 'zigzag', name: 'RTP Zig Zag', group: 'Infantil', web: 'https://www.rtp.pt/zigzag' },
  { id: 'kuriakoskids', name: 'Kuriakos Kids', group: 'Infantil', web: 'https://kuriakoskids.com' },
  { id: 'sesame', name: 'Rua Sésamo', group: 'Infantil', web: 'https://www.youtube.com/@SesameStreet', youtube: '@SesameStreet', note: 'Canal oficial, em inglês' },

  { id: 'nasa', name: 'NASA+', group: 'Ciência', web: 'https://plus.nasa.gov/', youtube: '@NASA', youtubeId: 'UCLA_DiR1FfKNvjuUpBHmylQ', note: 'Lançamentos e Estação Espacial, em inglês' },
  { id: 'explore', name: 'Explore.org', group: 'Ciência', web: 'https://explore.org/livecams', note: 'Câmaras em directo na natureza' },
  { id: 'esa', name: 'ESA', group: 'Ciência', web: 'https://www.esa.int', note: 'Agência Espacial Europeia' },
];

export function dayIndex(len: number, salt = 0) {
  const d = new Date();
  const n = d.getFullYear() * 1000 + Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 86400000);
  return (n + salt) % len;
}
