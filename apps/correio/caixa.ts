// Correio: filtros rápidos, pesquisa sem acentos e grupos por dia na caixa de entrada. Lógica pura, testada.
import { fold } from '@nothing/core/texto';

type Cab = { subject: string; from: { name?: string | null; address?: string | null } | null; date: number; seen: boolean; flagged: boolean; hasAttachments: boolean };

export type Filtro = 'todas' | 'porLer' | 'sinalizadas' | 'anexos';
export const FILTROS: { id: Filtro; nome: string }[] = [
  { id: 'todas', nome: 'Todas' }, { id: 'porLer', nome: 'Por ler' }, { id: 'sinalizadas', nome: 'Sinalizadas' }, { id: 'anexos', nome: 'Com anexos' },
];

const passa = (i: Cab, f: Filtro) => (f === 'porLer' ? !i.seen : f === 'sinalizadas' ? i.flagged : f === 'anexos' ? i.hasAttachments : true);

/** Todas as palavras da pesquisa no assunto, no nome ou no endereço do remetente (sem acentos nem maiúsculas). */
export function corresponde(i: Cab, q: string) {
  const palavras = fold(q).split(/\s+/).filter(Boolean);
  if (!palavras.length) return true;
  const texto = fold(`${i.subject || ''} ${i.from?.name || ''} ${i.from?.address || ''}`);
  return palavras.every((p) => texto.includes(p));
}

export const filtrar = <T extends Cab>(itens: T[], f: Filtro, q: string) => itens.filter((i) => passa(i, f) && corresponde(i, q));

/** Quantas mensagens cabem em cada filtro (para os números nos botões). */
export function contagens(itens: Cab[]): Record<Filtro, number> {
  return { todas: itens.length, porLer: itens.filter((i) => !i.seen).length, sinalizadas: itens.filter((i) => i.flagged).length, anexos: itens.filter((i) => i.hasAttachments).length };
}

/** Grupos por data de chegada: Hoje, Ontem, Últimos 7 dias, Este mês e Mais antigas. Mantém a ordem recebida. */
export function porDia<T extends Cab>(itens: T[], agora: number): { titulo: string; itens: T[] }[] {
  const d = new Date(agora);
  const hoje = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const ontem = hoje - 86400000;
  const semana = hoje - 6 * 86400000;
  const mes = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const titulo = (t: number) => (t >= hoje ? 'Hoje' : t >= ontem ? 'Ontem' : t >= semana ? 'Últimos 7 dias' : t >= mes ? 'Este mês' : 'Mais antigas');
  const out: { titulo: string; itens: T[] }[] = [];
  for (const i of itens) {
    const k = titulo(i.date);
    const ult = out[out.length - 1];
    if (ult && ult.titulo === k) ult.itens.push(i);
    else {
      const ja = out.find((g) => g.titulo === k);
      if (ja) ja.itens.push(i); else out.push({ titulo: k, itens: [i] });
    }
  }
  return out;
}

/** Texto do estado vazio para cada filtro. */
export function vazio(f: Filtro, q: string): { titulo: string; dica: string } {
  if (q.trim()) return { titulo: 'Nada encontrado', dica: 'A pesquisa procura no remetente e no assunto das mensagens já carregadas.' };
  if (f === 'porLer') return { titulo: 'Está tudo lido', dica: 'As mensagens novas aparecem aqui até as abrir.' };
  if (f === 'sinalizadas') return { titulo: 'Sem mensagens sinalizadas', dica: 'Mantenha premida uma mensagem e escolha Sinalizar para a encontrar depressa.' };
  if (f === 'anexos') return { titulo: 'Sem anexos', dica: 'Nenhuma mensagem carregada tem anexos.' };
  return { titulo: 'Caixa de entrada vazia', dica: 'Puxe para baixo para actualizar.' };
}
