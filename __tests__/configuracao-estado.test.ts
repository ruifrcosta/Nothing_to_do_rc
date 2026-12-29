import { currentView, getMemory, onOpenSetup, openSetup, refreshSetup, updateMemory } from '../packages/services/setup/store';
import { markConfirmed } from '../packages/services/setup/logic';

/* Estado partilhado da configuração fora do Android (como nos testes e na pré-visualização web). */
describe('configuração: estado partilhado', () => {
  test('fora do Android não há passos nem aviso', async () => {
    await refreshSetup();
    const v = currentView();
    expect(v.ready).toBe(true);
    expect(v.facts.android).toBe(false);
    expect(v.items).toEqual([]);
    expect(v.health.missingEssential).toEqual([]);
  });

  test('um pedido feito antes de o assistente montar fica à espera e chega quando monta', () => {
    expect(openSetup('acessibilidade')).toBe(false);
    const got: (string | null)[] = [];
    const off = onOpenSetup((r) => got.push(r.step));
    expect(got).toEqual(['acessibilidade']);
    expect(openSetup('calendario')).toBe(true);
    expect(got).toEqual(['acessibilidade', 'calendario']);
    off();
    expect(openSetup(null)).toBe(false);
    onOpenSetup(() => {})();
  });

  test('a memória guarda o que a pessoa confirmou', async () => {
    await updateMemory((m) => markConfirmed(m, 'arranque'));
    expect(getMemory().confirmed).toContain('arranque');
  });
});
