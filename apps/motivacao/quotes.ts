import { QUOTES, dayIndex } from '@nothing/services/offline';
import { fold, foldTrim } from '@nothing/core/texto';
import { load, save } from '@nothing/core/storage';

/**
 * Biblioteca offline de frases em português. Só autores em domínio público (traduções curtas feitas
 * para o FDAIE) e provérbios populares conhecidos, sempre com o autor ou a origem. Quando a autoria
 * não é certa, aparece "Atribuído a". Sem passagens longas de obras protegidas.
 */
export type Category = 'Persistência' | 'Sabedoria' | 'Coragem' | 'Tempo' | 'Serenidade' | 'Trabalho' | 'Provérbios';
export type Quote = { text: string; author: string; category?: Category };

export const CATEGORIES: Category[] = ['Persistência', 'Sabedoria', 'Coragem', 'Tempo', 'Serenidade', 'Trabalho', 'Provérbios'];

const LIBRARY: Quote[] = [
  // Persistência
  { text: 'Não importa quão devagar vás, desde que não pares.', author: 'Confúcio', category: 'Persistência' },
  { text: 'Uma viagem de mil léguas começa com um único passo.', author: 'Lao-Tsé', category: 'Persistência' },
  { text: 'Gota a gota, a água fura a pedra.', author: 'Ovídio', category: 'Persistência' },
  { text: 'A paciência é amarga, mas o seu fruto é doce.', author: 'Atribuído a Jean-Jacques Rousseau', category: 'Persistência' },
  { text: 'A nossa maior glória não está em nunca cair, mas em levantarmo-nos sempre que caímos.', author: 'Atribuído a Confúcio', category: 'Persistência' },
  { text: 'O génio é um por cento de inspiração e noventa e nove por cento de transpiração.', author: 'Thomas Edison', category: 'Persistência' },
  { text: 'O homem que move montanhas começa por carregar pequenas pedras.', author: 'Atribuído a Confúcio', category: 'Persistência' },
  { text: 'Quem tem paciência terá o que deseja.', author: 'Benjamin Franklin', category: 'Persistência' },
  // Sabedoria
  { text: 'Conhece-te a ti mesmo.', author: 'Inscrição do templo de Delfos', category: 'Sabedoria' },
  { text: 'Só sei que nada sei.', author: 'Atribuído a Sócrates', category: 'Sabedoria' },
  { text: 'Uma vida sem exame não merece ser vivida.', author: 'Sócrates, segundo Platão', category: 'Sabedoria' },
  { text: 'Ninguém se banha duas vezes no mesmo rio.', author: 'Heraclito', category: 'Sabedoria' },
  { text: 'A felicidade da tua vida depende da qualidade dos teus pensamentos.', author: 'Marco Aurélio', category: 'Sabedoria' },
  { text: 'Somos aquilo que fazemos repetidamente. A excelência não é um acto, é um hábito.', author: 'Atribuído a Aristóteles', category: 'Sabedoria' },
  { text: 'Todos os homens, por natureza, desejam saber.', author: 'Aristóteles, Metafísica', category: 'Sabedoria' },
  { text: 'Saber o que se sabe e saber o que não se sabe: eis o verdadeiro saber.', author: 'Confúcio', category: 'Sabedoria' },
  { text: 'Quem conhece os outros é sábio; quem se conhece a si mesmo é iluminado.', author: 'Lao-Tsé', category: 'Sabedoria' },
  { text: 'Penso, logo existo.', author: 'René Descartes', category: 'Sabedoria' },
  { text: 'O coração tem razões que a própria razão desconhece.', author: 'Blaise Pascal', category: 'Sabedoria' },
  { text: 'Para falar ao vento bastam palavras; para falar ao coração são necessárias obras.', author: 'Padre António Vieira, Sermão da Sexagésima', category: 'Sabedoria' },
  { text: 'A simplicidade é o último grau de sofisticação.', author: 'Atribuído a Leonardo da Vinci', category: 'Sabedoria' },
  { text: 'Ninguém é tão sábio que nada tenha a aprender, nem tão ignorante que nada tenha a ensinar.', author: 'Atribuído a Erasmo de Roterdão', category: 'Sabedoria' },
  // Coragem
  { text: 'Não é porque as coisas são difíceis que não ousamos; é porque não ousamos que elas são difíceis.', author: 'Séneca', category: 'Coragem' },
  { text: 'A sorte favorece os audazes.', author: 'Virgílio, Eneida', category: 'Coragem' },
  { text: 'Quem quer passar além do Bojador tem que passar além da dor.', author: 'Fernando Pessoa, Mensagem', category: 'Coragem' },
  { text: 'Deus quer, o homem sonha, a obra nasce.', author: 'Fernando Pessoa, Mensagem', category: 'Coragem' },
  { text: 'Tudo vale a pena se a alma não é pequena.', author: 'Fernando Pessoa', category: 'Coragem' },
  { text: 'Ousa saber.', author: 'Horácio', category: 'Coragem' },
  { text: 'Primeiro diz a ti mesmo o que queres ser; depois faz o que tens de fazer.', author: 'Epicteto', category: 'Coragem' },
  { text: 'Para ser grande, sê inteiro: nada teu exclui ou exagera. Sê todo em cada coisa. Põe quanto és no mínimo que fazes.', author: 'Ricardo Reis (Fernando Pessoa)', category: 'Coragem' },
  { text: 'Navegar é preciso; viver não é preciso.', author: 'Pompeu, citado por Fernando Pessoa', category: 'Coragem' },
  { text: 'Não há vento favorável para quem não sabe para onde vai.', author: 'Séneca', category: 'Coragem' },
  { text: 'Um fraco rei faz fraca a forte gente.', author: 'Luís de Camões, Os Lusíadas', category: 'Coragem' },
  // Tempo
  { text: 'Enquanto adiamos, a vida passa.', author: 'Séneca', category: 'Tempo' },
  { text: 'Não é que tenhamos pouco tempo; é que perdemos muito.', author: 'Séneca', category: 'Tempo' },
  { text: 'Aproveita o dia e confia o menos possível no amanhã.', author: 'Horácio', category: 'Tempo' },
  { text: 'O tempo é o mais sábio de todos os conselheiros.', author: 'Atribuído a Péricles', category: 'Tempo' },
  { text: 'Faz cada acto da tua vida como se fosse o último.', author: 'Marco Aurélio', category: 'Tempo' },
  { text: 'A vida é breve, a arte é longa.', author: 'Hipócrates', category: 'Tempo' },
  { text: 'Mudam-se os tempos, mudam-se as vontades.', author: 'Luís de Camões', category: 'Tempo' },
  { text: 'Não deixes para amanhã o que podes fazer hoje.', author: 'Provérbio popular', category: 'Tempo' },
  // Serenidade
  { text: 'A melhor maneira de te vingares é não seres como quem te fez mal.', author: 'Marco Aurélio', category: 'Serenidade' },
  { text: 'Não são as coisas que nos perturbam, mas as opiniões que temos sobre elas.', author: 'Epicteto', category: 'Serenidade' },
  { text: 'Há coisas que dependem de nós e outras que não dependem de nós.', author: 'Epicteto, Manual', category: 'Serenidade' },
  { text: 'Não é pobre quem tem pouco, mas quem deseja mais.', author: 'Séneca', category: 'Serenidade' },
  { text: 'Sábio é o que se contenta com o espectáculo do mundo.', author: 'Ricardo Reis (Fernando Pessoa)', category: 'Serenidade' },
  { text: 'A paz vem de dentro. Não a procures fora.', author: 'Atribuído a Buda', category: 'Serenidade' },
  { text: 'Tens poder sobre a tua mente, não sobre os acontecimentos. Compreende isto e encontrarás a força.', author: 'Atribuído a Marco Aurélio', category: 'Serenidade' },
  // Trabalho
  { text: 'O trabalho afasta de nós três grandes males: o tédio, o vício e a necessidade.', author: 'Voltaire, Cândido', category: 'Trabalho' },
  { text: 'Quem começou tem metade da obra feita.', author: 'Horácio', category: 'Trabalho' },
  { text: 'Escolhe um trabalho de que gostes e não terás de trabalhar um único dia da tua vida.', author: 'Atribuído a Confúcio', category: 'Trabalho' },
  { text: 'Pensar é fácil, agir é difícil; agir conforme se pensa é o mais difícil.', author: 'Atribuído a Goethe', category: 'Trabalho' },
  { text: 'Quem quer vai; quem não quer manda.', author: 'Provérbio popular', category: 'Trabalho' },
  { text: 'Deus ajuda quem cedo madruga.', author: 'Provérbio popular', category: 'Trabalho' },
  { text: 'O saber não ocupa lugar.', author: 'Provérbio popular', category: 'Trabalho' },
  { text: 'Quem não arrisca não petisca.', author: 'Provérbio popular', category: 'Trabalho' },
  // Provérbios
  { text: 'Se queres ir depressa, vai sozinho; se queres ir longe, vai acompanhado.', author: 'Provérbio africano', category: 'Provérbios' },
  { text: 'É preciso uma aldeia inteira para educar uma criança.', author: 'Provérbio africano', category: 'Provérbios' },
  { text: 'Quando as teias de aranha se juntam, podem prender um leão.', author: 'Provérbio etíope', category: 'Provérbios' },
  { text: 'Cai sete vezes, levanta-te oito.', author: 'Provérbio japonês', category: 'Provérbios' },
  { text: 'Devagar se vai ao longe.', author: 'Provérbio popular', category: 'Provérbios' },
  { text: 'Água mole em pedra dura, tanto bate até que fura.', author: 'Provérbio popular', category: 'Provérbios' },
  { text: 'Grão a grão enche a galinha o papo.', author: 'Provérbio popular', category: 'Provérbios' },
  { text: 'A união faz a força.', author: 'Provérbio popular', category: 'Provérbios' },
  { text: 'Mais vale prevenir do que remediar.', author: 'Provérbio popular', category: 'Provérbios' },
  { text: 'Uma andorinha não faz a Primavera.', author: 'Provérbio popular', category: 'Provérbios' },
  { text: 'Quem tem boca vai a Roma.', author: 'Provérbio popular', category: 'Provérbios' },
];

const norm = (s: string) => s.trim().toLowerCase().replace(/[.;:,!?\s]+/g, ' ');

/** Biblioteca completa: as frases offline do FDAIE mais a colecção acima, sem repetições. */
export const ALL_QUOTES: Quote[] = (() => {
  const seen = new Set<string>();
  const out: Quote[] = [];
  for (const q of [...LIBRARY, ...QUOTES.map((x) => ({ text: x.text, author: x.author, category: 'Sabedoria' as Category }))]) {
    const k = norm(q.text);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(q);
  }
  return out;
})();

/** Frases que contêm todas as palavras procuradas, no texto, no autor ou no tema (sem contar acentos nem maiúsculas). */
export function searchQuotes(q: string, list: Quote[] = ALL_QUOTES): Quote[] {
  const words = foldTrim(q).split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return list;
  return list.filter((x) => { const hay = fold(`${x.text} ${x.author} ${x.category ?? ''}`); return words.every((w) => hay.includes(w)); });
}

export const quotesIn = (cat: Category | null) => (cat ? ALL_QUOTES.filter((q) => q.category === cat) : ALL_QUOTES);

// ---------- preferências (lidas uma vez e guardadas em memória, para o widget poder pedir a frase sem esperar)

export type QuoteFont = 'sans' | 'serif' | 'mono';
export type QuoteBg = 'cartao' | 'invertido' | 'destaque' | 'pontos';
export type QuotePrefs = { category: Category | null; font: QuoteFont; bg: QuoteBg };
export const DEFAULT_PREFS: QuotePrefs = { category: null, font: 'sans', bg: 'cartao' };

let prefs: QuotePrefs = DEFAULT_PREFS;
const prefListeners = new Set<(p: QuotePrefs) => void>();
load<QuotePrefs>('motivation:prefs', DEFAULT_PREFS).then((p) => {
  if (p && typeof p === 'object') { prefs = { ...DEFAULT_PREFS, ...p }; prefListeners.forEach((f) => f(prefs)); }
}).catch(() => {});

export const getQuotePrefs = () => prefs;
export function setQuotePrefs(patch: Partial<QuotePrefs>) {
  prefs = { ...prefs, ...patch };
  save('motivation:prefs', prefs);
  prefListeners.forEach((f) => f(prefs));
}
export function onQuotePrefs(f: (p: QuotePrefs) => void) { prefListeners.add(f); return () => { prefListeners.delete(f); }; }

/**
 * Frase do dia para a app Motivação e para o widget do ecrã inicial. Síncrona: muda à meia-noite e
 * segue a categoria escolhida na app (todas, se nenhuma).
 */
export function getQuoteOfDay(category: Category | null = prefs.category): Quote {
  const pool = quotesIn(category);
  const list = pool.length ? pool : ALL_QUOTES;
  return list[dayIndex(list.length, 7)];
}

/** Texto para partilhar: a frase entre aspas e o autor na linha seguinte. */
export const quoteText = (q: Quote) => `“${q.text}”\n${q.author}`;
