// Lógica pura da Rádio (sem rede nem armazenamento), testada em __tests__/radio-logica.test.ts.

type ComId = { stationuuid: string };

/**
 * Estação ao acaso para o botão Surpreenda-me: nunca a que já toca, e evita as últimas ouvidas quando há outras.
 * rand devolve um número entre 0 e 1 (Math.random por omissão), para os testes fixarem a escolha.
 */
export function escolherAoAcaso<T extends ComId>(lista: T[], actual?: string | null, recentes: string[] = [], rand: () => number = Math.random): T | null {
  const validas = lista.filter((s) => s && s.stationuuid);
  if (!validas.length) return null;
  const semActual = validas.filter((s) => s.stationuuid !== actual);
  const novas = semActual.filter((s) => !recentes.includes(s.stationuuid));
  const base = novas.length ? novas : semActual.length ? semActual : validas;
  const i = Math.min(base.length - 1, Math.max(0, Math.floor(rand() * base.length)));
  return base[i];
}

/** Texto do estado da emissão, igual no cartão A tocar e no leitor. */
export function estadoEmissao(s: { playing: boolean; buffering: boolean; reconnecting: number; error?: string | null }, maxTentativas: number): string {
  if (s.error) return 'Sem emissão';
  if (s.reconnecting) return `Sem sinal. A ligar de novo, tentativa ${s.reconnecting} de ${maxTentativas}`;
  if (s.buffering) return 'A sintonizar';
  return s.playing ? 'Em directo' : 'Em pausa';
}
