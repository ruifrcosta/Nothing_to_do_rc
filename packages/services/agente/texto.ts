import { fold } from '@nothing/core/texto';
// Texto para o agente: sem acentos, palavras com significado e raízes curtas, para comparar pedidos com
// ferramentas sem modelo nem vectores (cabe em qualquer telefone).

export { fold };

const STOP = new Set(('a o os as um uma uns umas de do da dos das em no na nos nas por para pra com sem que se e ou mas nao sim me te lhe '
  + 'meu minha meus minhas teu tua seu sua eu tu ele ela nos vos eles elas isto isso aquilo este esta esse essa como quando onde qual quais '
  + 'muito mais menos ja ha foi ser estar tem ter vai vou sao estou pode podes por favor faz faca fazer depois agora hoje quero queria preciso '
  + 'the and of to').split(' '));

/** Palavras com significado: sem acentos, sem palavras vazias, a partir de 3 letras (ou números). */
export function words(text: string): string[] {
  return fold(text).split(/[^a-z0-9]+/).filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !STOP.has(w));
}

/** Raiz curta de uma palavra (primeiras 4 letras), para "liga", "ligar" e "lembrar", "lembrete" coincidirem. */
export const stem = (w: string) => (/^\d+$/.test(w) ? w : w.slice(0, 4));

/** Conjunto de raízes de um texto. */
export function stems(text: string): Set<string> {
  return new Set(words(text).map(stem));
}

/**
 * Sinónimos comuns nos pedidos, para a escolha das ferramentas sem modelo: a palavra da pessoa acrescenta
 * a palavra que as ferramentas costumam usar.
 */
export const SYNONYMS: Record<string, string[]> = {
  som: ['volume'], alto: ['volume'], baixo: ['volume'], carga: ['bateria'], luz: ['lanterna', 'brilho'], claridade: ['brilho'],
  acorda: ['alarme'], acordar: ['alarme'], despertador: ['alarme'], cronometro: ['temporizador'], sms: ['mensagem'], email: ['correio'],
  mail: ['correio'], escrever: ['nota'], apontar: ['nota'], anota: ['nota'], musica: ['tocar', 'radio'], cancao: ['tocar'], ouvir: ['tocar'],
  copo: ['agua'], beber: ['agua'], bebi: ['agua'], jejuar: ['jejum'], comer: ['refeicao', 'calorias'], comi: ['refeicao', 'calorias'],
  treinar: ['treino'], exercicio: ['treino'], correr: ['treino'], dormir: ['sono'], dormi: ['sono'], calendario: ['agenda'],
  reuniao: ['agenda', 'evento'], compromisso: ['agenda'], lembrete: ['lembrar'], chover: ['tempo'], chuva: ['tempo'], clima: ['tempo'],
  treinei: ['treino'], treinos: ['treino'], corri: ['treino'], caminhei: ['passos'], andei: ['passos'], gastei: ['despesas'], gastos: ['despesas'],
  pesei: ['peso'], fiz: ['feitas'], telefona: ['ligar'], telefonar: ['ligar'], chama: ['ligar'], noticia: ['noticias'], novidades: ['noticias'], silencio: ['toque'],
};

/** Palavras do pedido mais os sinónimos. */
export function wordsWithSynonyms(text: string): string[] {
  const out: string[] = [];
  for (const w of words(text)) { out.push(w); for (const s of SYNONYMS[w] ?? []) out.push(s); }
  return out;
}

/** Corta um texto com reticências simples. */
export function cut(s: string, n: number): string {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, Math.max(0, n - 3)).trim()}...` : t;
}
