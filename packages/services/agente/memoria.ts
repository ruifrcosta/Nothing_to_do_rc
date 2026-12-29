import { words } from './texto';

/*
 * Memória do agente. A curto prazo, o contexto de cada execução (objectivo, passos e resultados) vive só
 * durante essa execução. A longo prazo, só se guarda o que a própria pessoa disse: um facto só passa se as
 * suas palavras estiverem no pedido dela, nunca se vierem de uma página, mensagem ou resultado de ferramenta.
 */

/** O facto vem das palavras da pessoa? Pelo menos 80% das palavras com significado têm de estar no pedido. */
export function fromPerson(fact: string, request: string | undefined | null): boolean {
  if (!request) return false;
  const f = words(fact);
  if (!f.length) return false;
  const asked = new Set(words(request));
  const hits = f.filter((w) => asked.has(w)).length;
  return hits / f.length >= 0.8;
}
