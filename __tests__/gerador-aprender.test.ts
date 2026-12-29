/// <reference types="jest" />
import {
  conceitoDe, conceitosDaEspec, juntarObservacoes, mantido, observacoesDeExecucoes, ordenarBiblioteca, padroes, periodoDe, pontuacao,
  type Guardado, type Observacao,
} from '@nothing/services/gerador/aprender';
import { comporPorRegras } from '@nothing/services/gerador/compor';
import * as store from '@nothing/services/gerador/store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { catTeste, em } from './gerador-fixtures';

const cat = catTeste();
const AGORA = em(29, 12);
const manhas = (dias: number[], a = 'agua', b = 'jejum'): Observacao[] => dias.flatMap((d) => [{ at: em(d, 7, 40), c: a }, { at: em(d, 7, 46), c: b }]);

describe('conceitos', () => {
  test('ferramentas, métricas e módulos dão o mesmo conceito', () => {
    expect(conceitoDe('saude.agua.adicionar')).toBe('agua');
    expect(conceitoDe('saude.agua.ml')).toBe('agua');
    expect(conceitoDe('wellbeing')).toBe('agua');
    expect(conceitoDe('relogio.temporizador.iniciar')).toBe('temporizador');
    expect(conceitoDe('relogio.alarme.criar')).toBe('alarme');
    expect(conceitoDe('nada.disto')).toBeNull();
    expect(conceitosDaEspec(comporPorRegras('jejum e água', cat).espec!).sort()).toEqual(['agua', 'jejum']);
  });
  test('períodos do dia', () => {
    expect(periodoDe(em(29, 3))).toBe('madrugada');
    expect(periodoDe(em(29, 8))).toBe('manha');
    expect(periodoDe(em(29, 14))).toBe('tarde');
    expect(periodoDe(em(29, 21))).toBe('noite');
  });
});

describe('padrões que se repetem', () => {
  test('água e jejum juntos em três manhãs: sugere um widget com os dois', () => {
    const s = padroes(manhas([25, 26, 28]), AGORA);
    expect(s).toEqual([{
      chave: 'agua+jejum@manha', conceitos: ['agua', 'jejum'], periodo: 'manha', dias: 3,
      pedido: 'Água e jejum lado a lado', motivo: 'Vê água e jejum juntos de manhã em 3 dos últimos 14 dias.',
    }]);
    expect(comporPorRegras(s[0].pedido, cat).espec).not.toBeNull();
  });
  test('dois dias não chegam; consultas afastadas não contam como juntas', () => {
    expect(padroes(manhas([27, 28]), AGORA)).toEqual([]);
    const longe = [25, 26, 27].flatMap((d) => [{ at: em(d, 7, 0), c: 'agua' }, { at: em(d, 8, 0), c: 'jejum' }]);
    expect(padroes(longe, AGORA)).toEqual([]);
  });
  test('o mesmo dia repetido conta uma vez; períodos diferentes não se misturam', () => {
    const repetido = [...manhas([28]), ...manhas([28]).map((x) => ({ ...x, at: x.at + 3600000 })), ...manhas([28]).map((x) => ({ ...x, at: x.at + 2 * 3600000 }))];
    expect(padroes(repetido, AGORA)).toEqual([]);
    const mistura = [...manhas([25]), ...manhas([26]), ...[27].flatMap((d) => [{ at: em(d, 20, 0), c: 'agua' }, { at: em(d, 20, 5), c: 'jejum' }])];
    expect(padroes(mistura, AGORA)).toEqual([]);
  });
  test('fora: o que já está num widget mantido, o dispensado há menos de 7 dias e o que tem mais de 14 dias', () => {
    const obs = manhas([25, 26, 28]);
    expect(padroes(obs, AGORA, { cobertos: [['jejum', 'agua', 'passos']] })).toEqual([]);
    expect(padroes(obs, AGORA, { dispensados: [{ chave: 'agua+jejum@manha', at: em(28, 9) }] })).toEqual([]);
    expect(padroes(obs, AGORA, { dispensados: [{ chave: 'agua+jejum@manha', at: em(20, 9) }] })).toHaveLength(1);
    expect(padroes(manhas([10, 11, 12]), AGORA)).toEqual([]);
  });
  test('mais dias primeiro, no máximo duas sugestões', () => {
    const obs = [...manhas([22, 23, 24, 25]), ...manhas([26, 27, 28], 'eventos', 'tempo'), ...manhas([20, 21, 22, 23, 24], 'musica', 'tarefas').map((x) => ({ ...x, at: x.at + 6 * 3600000 }))];
    const s = padroes(obs, AGORA);
    expect(s.map((x) => x.chave)).toEqual(['musica+tarefas@tarde', 'agua+jejum@manha']);
  });
});

describe('observações', () => {
  test('juntar sem repetir no mesmo minuto e cortar o que tem mais de 21 dias', () => {
    const r = juntarObservacoes([{ at: em(1, 8), c: 'agua' }, { at: em(28, 8), c: 'agua' }], [{ at: em(28, 8) + 10000, c: 'agua' }, { at: em(28, 8, 1), c: 'agua' }], AGORA);
    expect(r).toEqual([{ at: em(28, 8), c: 'agua' }, { at: em(28, 8, 1), c: 'agua' }]);
    expect(juntarObservacoes([], Array.from({ length: 20 }, (_, i) => ({ at: em(28, 8, i), c: 'agua' })), AGORA, 5)).toHaveLength(5);
  });
  test('das execuções do agente: só passos feitos, só depois da última lida', () => {
    const ex = [
      { startedAt: em(28, 8), steps: [{ tool: 'saude.agua.ver', status: 'ok' }, { tool: 'saude.jejum.ver', status: 'fail' }] },
      { startedAt: em(27, 8), steps: [{ tool: 'saude.jejum.ver', status: 'ok' }] },
      { startedAt: em(28, 9), steps: [{ tool: 'telefone.dnd', status: 'ok' }, { tool: null, status: 'ok' }] },
    ];
    expect(observacoesDeExecucoes(ex, em(27, 12))).toEqual([{ at: em(28, 8), c: 'agua' }]);
  });
});

describe('o que a pessoa mantém', () => {
  const g = (p: Partial<Guardado>): Guardado => ({ id: 'g', espec: comporPorRegras('agua', cat).espec!, pedido: 'agua', criadoEm: em(1, 8), origem: 'regras', usos: 0, ultimoUso: null, noInicioDesde: null, removidoDoInicio: 0, ...p });
  test('no início há 3 dias ou mais conta como mantido e sobe na biblioteca', () => {
    const a = g({ id: 'a', noInicioDesde: em(20, 8) });
    const b = g({ id: 'b', usos: 4, ultimoUso: em(29, 8) });
    const c = g({ id: 'c', noInicioDesde: em(28, 8), removidoDoInicio: 2 });
    expect(mantido(a, AGORA)).toBe(true);
    expect(mantido(c, AGORA)).toBe(false);
    expect(ordenarBiblioteca([c, b, a], AGORA).map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(pontuacao(c, AGORA)).toBeLessThan(0);
  });
});

describe('biblioteca e instâncias no telefone', () => {
  beforeEach(async () => { await AsyncStorage.clear(); store._limparMemoria(); });
  test('guardar, pôr no início, tirar do início conta como removido', async () => {
    const espec = comporPorRegras('agua', cat).espec!;
    const g = await store.guardarNaBiblioteca(espec, 'agua', 'regras', em(20, 8));
    await store.definirInstancia('w1', espec, g.id, em(21, 8));
    expect(await store.especDaInstancia('w1')).toEqual(espec);
    expect((await store.lerBiblioteca())[0].noInicioDesde).toBe(em(21, 8));
    await store.registarUso(g.id, em(22, 8));
    expect((await store.lerBiblioteca())[0]).toMatchObject({ usos: 1, ultimoUso: em(22, 8) });
    await store.removerInstancia('w1');
    expect(await store.especDaInstancia('w1')).toBeNull();
    expect((await store.lerBiblioteca())[0]).toMatchObject({ noInicioDesde: null, removidoDoInicio: 1 });
    store._limparMemoria();
    expect(await store.lerBiblioteca()).toHaveLength(1);
    await store.removerDaBiblioteca(g.id);
    expect(await store.lerBiblioteca()).toEqual([]);
  });
  test('observações, dispensas e esquecer', async () => {
    await store.registarObservacoes(manhas([25, 26, 28]), AGORA);
    expect(await store.lerObservacoes()).toHaveLength(6);
    await store.dispensarSugestao('agua+jejum@manha', AGORA);
    expect(await store.lerDispensados()).toEqual([{ chave: 'agua+jejum@manha', at: AGORA }]);
    await store.esquecerAprendizagem();
    expect(await store.lerObservacoes()).toEqual([]);
    expect(await store.lerDispensados()).toEqual([]);
  });
});
