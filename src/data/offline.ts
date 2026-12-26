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

// Canais que transmitem em directo nas suas páginas e canais oficiais.
// Lista curada: confirmar cada endereço antes de publicar nas lojas.
export const TV_CHANNELS = [
  { id: 'dw', name: 'DW News', lang: 'Inglês', web: 'https://www.dw.com/en/live-tv/channel-english', youtube: '@dwnews' },
  { id: 'france24', name: 'France 24', lang: 'Inglês', web: 'https://www.france24.com/en/live', youtube: '@FRANCE24English' },
  { id: 'aje', name: 'Al Jazeera English', lang: 'Inglês', web: 'https://www.aljazeera.com/live/', youtube: '@aljazeeraenglish' },
  { id: 'euronews', name: 'Euronews', lang: 'Várias', web: 'https://www.euronews.com/live', youtube: '@euronews' },
  { id: 'nasa', name: 'NASA', lang: 'Inglês', web: 'https://plus.nasa.gov/', youtube: '@NASA' },
  { id: 'rtp', name: 'RTP Play', lang: 'Português', web: 'https://www.rtp.pt/play/direto', youtube: '' },
];

export function dayIndex(len: number, salt = 0) {
  const d = new Date();
  const n = d.getFullYear() * 1000 + Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 86400000);
  return (n + salt) % len;
}
