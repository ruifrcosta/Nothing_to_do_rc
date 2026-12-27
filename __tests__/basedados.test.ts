/// <reference types="jest" />
import {
  AREAS, LEGACY_KEYS, SYNC_TABLES, TABLE, areaMigrations, areaOf, budgetsToRows, checksToRows, circuitsToRows, decideMerge, diffById,
  legacyPlan, measuresToRows, newId, nextCursor, rowsToBudgets, rowsToChecks, rowsToCircuits, rowsToMeasures, rowsToWater, stepsToRows,
  tableDdl, toRemoteRow, waterToRows,
} from '@nothing/core/schema';

const id = (o: { id: string }) => o.id;

describe('base local: diferenças entre listas', () => {
  test('novas, alteradas e apagadas', () => {
    const a = { id: 'a', v: 1 }, b = { id: 'b', v: 1 }, c = { id: 'c', v: 1 };
    const d = diffById([a, b, c], [a, { id: 'b', v: 2 }, { id: 'd', v: 1 }], id);
    expect(d.upserts.map((u) => u.item.id)).toEqual(['b', 'd']);
    expect(d.deletes).toEqual(['c']);
  });
  test('objecto novo com o mesmo conteúdo não conta como alteração', () => {
    expect(diffById([{ id: 'a', v: 1 }], [{ id: 'a', v: 1 }], id).upserts).toHaveLength(0);
  });
  test('em listas ordenadas, mudar de posição conta', () => {
    const a = { id: 'a' }, b = { id: 'b' };
    expect(diffById([a, b], [b, a], id).upserts).toHaveLength(0);
    expect(diffById([a, b], [b, a], id, true).upserts.map((u) => [u.item.id, u.pos])).toEqual([['b', 0], ['a', 1]]);
  });
  test('ignora ids vazios e repetidos', () => {
    const d = diffById([], [{ id: '' }, { id: 'x' }, { id: 'x' }], id);
    expect(d.upserts.map((u) => u.item.id)).toEqual(['x']);
  });
});

describe('base local: conversões', () => {
  test('orçamentos', () => {
    const rows = budgetsToRows({ Casa: 5000, Lazer: 0, Saúde: 200 });
    expect(rows).toEqual([{ id: 'Casa', amount: 5000 }, { id: 'Saúde', amount: 200 }]);
    expect(rowsToBudgets(rows)).toEqual({ Casa: 5000, Saúde: 200 });
    expect(budgetsToRows(null)).toEqual([]);
  });
  test('marcações de hábitos', () => {
    const checks = { h1: { '2026-12-01': 1, '2026-12-02': 0 }, h2: { '2026-12-01': 3 } };
    const rows = checksToRows(checks);
    expect(rows).toEqual([{ id: 'h1|2026-12-01', habit: 'h1', day: '2026-12-01', value: 1 }, { id: 'h2|2026-12-01', habit: 'h2', day: '2026-12-01', value: 3 }]);
    expect(rowsToChecks(rows)).toEqual({ h1: { '2026-12-01': 1 }, h2: { '2026-12-01': 3 } });
  });
  test('água e passos', () => {
    const w = waterToRows({ '2026-12-01': [250, 500], '2026-12-02': [] });
    expect(w).toEqual([{ id: '2026-12-01', day: '2026-12-01', amounts: [250, 500] }]);
    expect(rowsToWater(w)).toEqual({ '2026-12-01': [250, 500] });
    expect(TABLE.wellbeing_water.cols.find((c) => c.name === 'total_ml')!.of(w[0])).toBe(750);
    expect(stepsToRows({ '2026-12-01': 8000, x: 'a' as any })).toEqual([{ id: '2026-12-01', day: '2026-12-01', steps: 8000 }]);
  });
  test('peso e medidas partilham uma tabela', () => {
    const rows = measuresToRows([{ date: '2026-12-02', kg: 80 }, { date: '2026-12-01', kg: 81 }], [{ date: '2026-12-01', waist: 90 }]);
    expect(rows.map((r) => r.id)).toEqual(['peso:2026-12-02', 'peso:2026-12-01', 'medidas:2026-12-01']);
    const back = rowsToMeasures(rows);
    expect(back.body).toEqual([{ date: '2026-12-01', kg: 81 }, { date: '2026-12-02', kg: 80 }]);
    expect(back.measures).toEqual([{ date: '2026-12-01', waist: 90 }]);
  });
  test('circuitos ganham id estável', () => {
    const rows = circuitsToRows([{ at: '2026-12-01T10:00:00Z', planId: 'p', minutes: 20 }]);
    expect(rows[0].id).toBe('2026-12-01T10:00:00Z|p');
    expect(rowsToCircuits(rows)).toEqual([{ at: '2026-12-01T10:00:00Z', planId: 'p', minutes: 20 }]);
  });
});

describe('base local: migração do armazenamento antigo', () => {
  test('Carteira: tabelas, preferências e conta inicial', () => {
    const p = legacyPlan('wallet', {
      'wallet:accounts': [{ id: 'a1', name: 'Dinheiro' }, { name: 'sem id' }], 'wallet:txs': [{ id: 't1', accountId: 'a1' }],
      'wallet:budgets': { Casa: 100 }, 'wallet:bills': null, 'wallet:prefs': { base: 'USD' },
    });
    expect(p.tables.wallet_accounts).toEqual([{ id: 'a1', name: 'Dinheiro' }]);
    expect(p.tables.wallet_transactions).toHaveLength(1);
    expect(p.tables.wallet_budgets).toEqual([{ id: 'Casa', amount: 100 }]);
    expect(p.tables.wallet_bills).toEqual([]);
    expect(p.settings).toEqual([{ key: 'wallet:prefs', value: { base: 'USD' } }]);
    expect(p.local.map((l) => l.key)).toEqual(['wallet:seeded']);
  });
  test('Carteira nunca usada: não marca a conta inicial como criada', () => {
    expect(legacyPlan('wallet', {}).local).toEqual([]);
  });
  test('Tarefas e Notas', () => {
    const t = legacyPlan('tasks', { 'tasks:items': [{ id: 'x', title: 'A' }], 'tasks:lists': [] });
    expect(t.tables.tasks_items).toHaveLength(1);
    expect(t.local.map((l) => l.key)).toEqual(['tasks:seeded']);
    const n = legacyPlan('notes', { 'notes:items': 'lixo', 'notes:folders': [{ id: 'f' }] });
    expect(n.tables.notes_items).toEqual([]);
    expect(n.tables.notes_folders).toEqual([{ id: 'f' }]);
  });
  test('Bem-estar e Treino', () => {
    const w = legacyPlan('wellbeing', { 'wellbeing:checks': { h: { '2026-12-01': 1 } }, 'wellbeing:settings': { stepGoal: 9000 }, 'wellbeing:journal': [{ id: 'e1' }] });
    expect(w.tables.wellbeing_checkins).toHaveLength(1);
    expect(w.tables.wellbeing_diary).toEqual([{ id: 'e1' }]);
    expect(w.settings[0].key).toBe('wellbeing:settings');
    const k = legacyPlan('workout', { 'workout:body': [{ date: '2026-12-01', kg: 80 }], 'workout:active': { id: 's' }, 'workout:plan': { days: {}, overrides: {} } });
    expect(k.tables.workout_measurements).toHaveLength(1);
    expect(k.local).toEqual([{ key: 'workout:active', value: { id: 's' } }]);
    expect(k.settings.map((s) => s.key)).toEqual(['workout:plan']);
  });
  test('cada tabela do plano existe no esquema e cada área tem chaves antigas', () => {
    for (const a of AREAS) {
      expect(LEGACY_KEYS[a].length).toBeGreaterThan(0);
      for (const t of Object.keys(legacyPlan(a, {}).tables)) expect(TABLE[t]?.area).toBe(a);
      expect(areaMigrations(a)[0]).toContain('create table if not exists');
    }
  });
  test('DDL com colunas comuns e índices', () => {
    const sql = tableDdl(TABLE.wallet_transactions);
    expect(sql).toContain('id text primary key not null');
    expect(sql).toContain('deleted_at integer');
    expect(sql).toContain('account_id text');
    expect(sql).toContain('wallet_transactions_date_idx');
  });
});

describe('sincronização: escrita mais recente ganha', () => {
  test('decisão por linha', () => {
    expect(decideMerge(null, { updated_at: 1 })).toBe('remote');
    expect(decideMerge({ updated_at: 5, dirty: 0 }, { updated_at: 6 })).toBe('remote');
    expect(decideMerge({ updated_at: 7, dirty: 1 }, { updated_at: 6 })).toBe('local');
    expect(decideMerge({ updated_at: 7, dirty: 0 }, { updated_at: 6 })).toBe('local');
    expect(decideMerge({ updated_at: 6, dirty: 1 }, { updated_at: 6 })).toBe('local');
    expect(decideMerge({ updated_at: 6, dirty: 0 }, { updated_at: 6 })).toBe('remote');
  });
  test('cursor avança para o maior número recebido', () => {
    expect(nextCursor([{ seq: 4 }, { seq: 9 }, { seq: 7 }], 3)).toBe(9);
    expect(nextCursor([], 3)).toBe(3);
  });
  test('campos só deste telefone não saem nem se perdem', () => {
    const t = TABLE.tasks_items;
    const sent = toRemoteRow(t, { id: 'x', data: JSON.stringify({ id: 'x', title: 'A', eventId: '42' }), updated_at: 1, deleted_at: null });
    expect(sent).toEqual({ id: 'x', data: { id: 'x', title: 'A', eventId: null }, updated_at: 1, deleted_at: null });
    expect(t.fromRemote!({ id: 'x', title: 'B', eventId: null }, { id: 'x', eventId: '42' })).toEqual({ id: 'x', title: 'B', eventId: '42' });
    const h = TABLE.wellbeing_habits;
    expect(h.toRemote!({ id: 'h', reminder: { hour: 8, minute: 0, events: ['1'] } }).reminder.events).toEqual([]);
    expect(h.fromRemote!({ id: 'h', reminder: { hour: 9, minute: 0, events: [] } }, { reminder: { events: ['1'] } }).reminder).toEqual({ hour: 9, minute: 0, events: ['1'] });
    const s = TABLE.app_settings;
    expect(s.toRemote!({ key: 'wellbeing:settings', value: { windDownEvent: '7', stepGoal: 1 } }).value).toEqual({ windDownEvent: null, stepGoal: 1 });
  });
  test('área das preferências vem do prefixo', () => {
    expect(areaOf('app_settings', 'workout:plan')).toBe('workout');
    expect(areaOf('app_settings', 'outra:coisa')).toBeNull();
    expect(areaOf('notes_items', 'x')).toBe('notes');
  });
  test('tabelas sincronizadas iguais às do Neon (002_sync.sql)', () => {
    const fs = require('fs');
    const sql: string = fs.readFileSync(require('path').join(__dirname, '../db/neon/002_sync.sql'), 'utf8');
    const block = sql.slice(sql.indexOf('select array['), sql.indexOf(']::text[]'));
    const names = [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(names.sort()).toEqual([...SYNC_TABLES].sort());
  });
  test('ids novos são UUID v4', () => {
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newId()).not.toBe(newId());
  });
});
