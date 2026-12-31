// Texto dos estados de erro das apps: a mensagem da fonte e, só quando ela não a traz, uma dica do que fazer.
// Evita frases repetidas como "Sem ligação à fonte. Verifique a internet. Verifique a ligação e tente de novo."

/** Já diz o que fazer (ou é a pré-visualização web, que não pede nada à pessoa). */
const TEM_DICA = /verifique|tente de novo|tentar de novo|pré-visualização|na app instalada/i;

export function erroComDica(error: string | null | undefined, fallback: string, dica = 'Verifique a ligação e tente de novo.'): string {
  const base = (error ?? '').trim() || fallback;
  if (!dica || TEM_DICA.test(base)) return base;
  return `${base} ${dica}`;
}
