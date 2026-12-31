/// <reference types="jest" />
/**
 * Avaliação do FDAIE: 150 pedidos realistas (__tests__/avaliacao/casos.ts) pelo mesmo caminho do chat, com as
 * ferramentas reais das apps (execução substituída por resultados fixos) e um modelo falso.
 * Pontua o encaminhamento, a ferramenta, os valores, as perguntas, as confirmações, os seguimentos e as respostas
 * com base nos dados. A pontuação mínima não pode descer. Para guardar o relatório:
 * AVALIAR=/tmp/avaliacao.json npx jest __tests__/agente-avaliacao
 */
import fs from 'fs';
import path from 'path';
import { registerApiTools } from '@nothing/services/agente/apiTools';
import { registerDataTools } from '@nothing/services/agente/dadosTools';
import { CASOS } from './avaliacao/casos';
import { EXTRA } from './avaliacao/extra';
import { AGORA, ferramentasDeAvaliacao } from './avaliacao/dados';
import { correrCaso, fontesDeAvaliacao, indice, pontuar, relatorio, type Nota } from './avaliacao/motor';

import { carregarApps } from './avaliacao/apps';

jest.mock('react-native-webview', () => ({ WebView: 'WebView', default: 'WebView' }));
jest.mock('@neon/realtime/client', () => ({ createRealtimeClient: jest.fn(() => ({ close: jest.fn() })) }));

const ROOT = path.resolve(__dirname, '..');
carregarApps();
registerApiTools();
registerDataTools();
try { require('../launcher/agentes/tools').registerFdaieTools(); } catch { /* versão sem as ferramentas do FDAIE no teste */ }

/** Mínimos: a pontuação actual não pode descer abaixo destes valores. */
const MINIMO = { total: 97, encaminhamento: 97, ferramenta: 97, valores: 97, seguimentos: 95, fundamento: 95 };

describe('avaliação do FDAIE', () => {
  const notas: Nota[] = [];
  beforeAll(async () => {
    jest.useFakeTimers({ now: AGORA, doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask'] });
    ferramentasDeAvaliacao();
    fontesDeAvaliacao();
    indice?.limparCacheIndice?.();
    for (const c of CASOS) notas.push(pontuar(c, await correrCaso(c)));
  });
  afterAll(() => { jest.useRealTimers(); });

  test('casos de controlo (frases novas, não usadas para afinar): só relatório', async () => {
    const extra: Nota[] = [];
    for (const c of EXTRA) extra.push(pontuar(c, await correrCaso(c)));
    const r = relatorio(extra);
    if (process.env.AVALIAR) fs.writeFileSync(process.env.AVALIAR.replace(/\.json$/, '-controlo.json'), JSON.stringify(r, null, 2));
    // eslint-disable-next-line no-console
    console.log(`Controlo: ${r.total}% (${EXTRA.length} casos)\n${r.falhas.map((f) => `${f.id}: ${f.falhas.join('; ')}`).join('\n')}`);
    expect(extra.length).toBe(EXTRA.length);
  });

  test('150 casos', () => { expect(CASOS.length).toBe(150); expect(new Set(CASOS.map((c) => c.id)).size).toBe(150); });

  test('pontuação acima do mínimo', () => {
    const r = relatorio(notas);
    if (process.env.AVALIAR) fs.writeFileSync(process.env.AVALIAR, JSON.stringify(r, null, 2));
    // eslint-disable-next-line no-console
    console.log(`Avaliação: ${r.total}%\n${JSON.stringify({ porCategoria: r.porCategoria, porDimensao: r.porDimensao }, null, 1)}\nFalhas:\n${r.falhas.map((f) => `${f.id}: ${f.falhas.join('; ')}`).join('\n')}`);
    expect(r.total).toBeGreaterThanOrEqual(MINIMO.total);
    for (const k of ['encaminhamento', 'ferramenta', 'valores', 'seguimentos', 'fundamento'] as const) expect([k, r.porDimensao[k] >= MINIMO[k]]).toEqual([k, true]);
  });
});
