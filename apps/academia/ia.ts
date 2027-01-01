// Treinador FDAIE com o modelo do telefone (packages/services/ai.ts). O modelo só trabalha sobre o que está verificado
// nos pacotes: explica a partir da explicação e dos factos da pergunta, reformula enunciados que validarReformulacao
// aceita e avalia explicações contra os pontos-chave do tema. Sem modelo, tudo tem alternativa por regras.
import { askAbout, askStructured, rewrite } from '@nothing/services/ai';
import { factosEmTexto } from './logica/compat';
import { ESQUEMA_RUBRICA, avaliarLocal, instrucoesRubrica, validarReformulacao, validarRubricaModelo, type AvaliacaoFeynman, type Publico, type Tema } from './logica/treinador';
import type { Pergunta } from './logica/tipos';

function contexto(p: Pergunta): string {
  const certa = p.tipo === 'escolha' ? p.opcoes[p.certa as number] : (p.certa as number[]).map((i) => p.opcoes[i]).join(', depois ');
  const factos = p.jogo === 'compat' ? factosEmTexto().join('\n') : '';
  return [
    `Pergunta: ${p.enunciado}`,
    p.detalhe ? `Excerto:\n${p.detalhe}` : '',
    `Resposta certa: ${certa}`,
    `Explicação verificada: ${p.explicacao}`,
    factos ? `Factos verificados:\n${factos}` : '',
    p.fontes.length ? `Fontes: ${p.fontes.map((f) => f.nome).join('; ')}` : '',
  ].filter(Boolean).join('\n\n');
}

/** Explicação mais longa pelo modelo, presa ao contexto verificado; null sem modelo (a app mostra a explicação do pacote). */
export function explicarMelhor(p: Pergunta, duvida: string, onText?: (s: string) => void): Promise<string | null> {
  const q = duvida.trim() || 'Explica porque é esta a resposta certa e porque as outras estão erradas, com um exemplo.';
  return askAbout(contexto(p), q, onText);
}

/** Enunciado reformulado pelo modelo para variar a prática, só se passar a validação; senão, o original. */
export async function reformular(p: Pergunta): Promise<Pergunta> {
  const nova = await rewrite('Reescreve a pergunta com outras palavras, mantendo o mesmo sentido e os mesmos nomes de tecnologias. Termina com ponto de interrogação.', p.enunciado, 80);
  const ok = nova ? validarReformulacao(p, nova) : null;
  return ok ? { ...p, enunciado: ok } : p;
}

/** Avaliação de uma explicação: pelo modelo quando há, validada contra a avaliação por regras. */
export async function avaliarExplicacao(tema: Tema, texto: string, publico: Publico, marcados: string[], usarModelo: boolean): Promise<AvaliacaoFeynman> {
  const local = avaliarLocal(tema, texto, publico, marcados);
  if (!usarModelo || texto.trim().length < 40) return local;
  const r = await askStructured<unknown>(instrucoesRubrica(tema, publico), texto, ESQUEMA_RUBRICA, 360);
  return validarRubricaModelo(tema, r, local) ?? local;
}
