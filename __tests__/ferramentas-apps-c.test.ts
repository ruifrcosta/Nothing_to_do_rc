/*
 * Ferramentas novas da Saúde (hábitos), da Motivação, dos Mapas, do Treino e do Centro de som.
 * Sem rede e sem o módulo nativo: as que precisam de rede ou do Android respondem com ok: false e uma frase clara.
 */
import { runTool } from '@nothing/services/agente/tools';
import { KEYS, read, write, type Habit } from '@nothing/app-saude/wellbeing/store';

jest.mock('react-native-webview', () => ({ WebView: 'WebView', default: 'WebView' }));
jest.mock('@neon/realtime/client', () => ({ createRealtimeClient: jest.fn(() => ({ close: jest.fn() })) }));

for (const a of ['saude', 'motivacao', 'mapas', 'treino', 'som']) require(`@nothing/app-${a}`);

const realFetch = global.fetch;
beforeAll(() => { global.fetch = jest.fn(async () => { throw new TypeError('Network request failed'); }) as any; });
afterAll(() => { global.fetch = realFetch; });

const day = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

describe('ferramentas novas', () => {
  it('saúde: ver e marcar hábitos, com desfazer', async () => {
    const habits: Habit[] = [
      { id: 'h1', name: 'Ler', kind: 'measure', target: 10, unit: 'páginas', freq: { type: 'daily' }, reminder: null, archived: false, created: '2026-01-01' },
      { id: 'h2', name: 'Meditar', kind: 'bool', target: 1, unit: '', freq: { type: 'daily' }, reminder: null, archived: false, created: '2026-01-01' },
    ];
    write(KEYS.habits, habits);
    write(KEYS.checks, {});
    await new Promise((r) => setTimeout(r, 20));
    const v = await runTool('saude.habitos.ver', {});
    expect(v.ok).toBe(true);
    expect(v.text).toContain('0 de 2 feitos');

    const m = await runTool('saude.habito.marcar', { nome: 'meditar' });
    expect(m.ok).toBe(true);
    expect((await read<Record<string, Record<string, number>>>(KEYS.checks, {})).h2?.[day()]).toBe(1);
    expect((await runTool('saude.habito.marcar', { nome: 'Meditar' })).text).toContain('já estava feito');

    const l = await runTool('saude.habito.marcar', { nome: 'ler', quantidade: 4 });
    expect(l.text).toBe('Ler: 4 de 10 páginas hoje.');
    await l.undo!();
    expect((await read<Record<string, Record<string, number>>>(KEYS.checks, {})).h1?.[day()]).toBeUndefined();
    await m.undo!();
    expect((await read<Record<string, Record<string, number>>>(KEYS.checks, {})).h2?.[day()]).toBeUndefined();

    expect((await runTool('saude.habito.marcar', { nome: 'correr' })).ok).toBe(false);
  });

  it('motivação: procurar frases', async () => {
    const r = await runTool('motivacao.frase.procurar', { texto: 'bojador' });
    expect(r.ok).toBe(true);
    expect((r.data as { frases: unknown[] }).frases.length).toBeGreaterThan(0);
    expect((await runTool('motivacao.frase.procurar', { texto: '' })).ok).toBe(false);
  });

  it('mapas: guardados vazios e guardar sem rede', async () => {
    const g = await runTool('mapas.guardados.ver', {});
    expect(g.ok).toBe(true);
    expect(g.text).toContain('Ainda não há lugares guardados');
    expect((await runTool('mapas.lugar.guardar', { lugar: 'Farmácia' })).ok).toBe(false);
  });

  it('treino: semana sem plano', async () => {
    const r = await runTool('treino.semana.ver', {});
    expect(r.ok).toBe(true);
    expect((r.data as { dias: unknown[] }).dias).toHaveLength(7);
  });

  it('som: sem o Android responde com uma frase clara', async () => {
    const a = await runTool('som.equalizador.ligar', { ligado: true });
    expect(a.ok).toBe(false);
    expect(a.text).toContain('Centro de som');
    expect((await runTool('som.perfil.aplicar', { nome: 'Carro' })).ok).toBe(false);
  });
});
