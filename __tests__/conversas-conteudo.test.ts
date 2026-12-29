/// <reference types="jest" />
import {
  DELETE_WINDOW_MS, EDIT_WINDOW_MS, MAX_EDITS, MAX_PINS, buildTimeline, canDeleteForAll, canEdit, fallbackText, findMentions, forwardContent,
  forwardedLabel, parseContent, validReaction, type Content, type Entry,
} from '@nothing/app-chat/conteudo';

let seq = 0;
const e = (from: string, at: number, c: Content, inner = `i${++seq}`): Entry => ({ id: `s${seq}`, inner, from, at, c });

describe('Conteúdo: validação', () => {
  test('aceita os tipos conhecidos e recusa o resto', () => {
    expect(parseContent({ k: 'texto', t: 'olá', fx: 'pontos', m: ['u1'] })).toEqual({ k: 'texto', t: 'olá', fx: 'pontos', m: ['u1'] });
    expect(parseContent({ k: 'texto', t: 'x', fx: 'fogo-de-artifício' })).toEqual({ k: 'texto', t: 'x' });
    expect(parseContent({ k: 'texto', t: 'x'.repeat(4001) })).toBeNull();
    expect(parseContent({ k: 'desconhecido' })).toBeNull();
    expect(parseContent(null)).toBeNull();
    expect(parseContent({ k: 'anexo', a: { tipo: 'foto', id: 'o1', k: 'kk', tam: 10, mime: 'image/jpeg' }, vo: true })).toMatchObject({ vo: true });
    expect(parseContent({ k: 'anexo', a: { tipo: 'ficheiro', id: 'o1', k: 'kk', tam: 10, mime: 'x' }, vo: true })).not.toHaveProperty('vo');
    expect(parseContent({ k: 'anexo', a: { tipo: 'exe', id: 'o1', k: 'kk', tam: 10, mime: 'x' } })).toBeNull();
    expect(parseContent({ k: 'sondagem', pergunta: 'Onde?', opcoes: ['A'], multipla: false })).toBeNull();
    expect(parseContent({ k: 'sondagem', pergunta: 'Onde?', opcoes: ['A', 'B'] })).toMatchObject({ multipla: false });
    expect(parseContent({ k: 'voto', alvo: 'p', o: [1, 1, 0] })).toEqual({ k: 'voto', alvo: 'p', o: [1, 0] });
    expect(parseContent({ k: 'texto', t: 'x', q: { alvo: 'a' } })).toBeNull();
  });
  test('texto para versões antigas', () => {
    expect(fallbackText({ k: 'anexo', a: { tipo: 'voz', id: 'o', k: 'k', tam: 1, mime: 'audio/mp4' } })).toBe('Nota de voz');
    expect(fallbackText({ k: 'anexo', a: { tipo: 'foto', id: 'o', k: 'k', tam: 1, mime: 'image/jpeg' }, t: 'praia' })).toBe('Fotografia: praia');
    expect(fallbackText({ k: 'reacao', alvo: 'x', e: '👍' })).toBe('Reagiu com 👍');
  });
});

describe('Conteúdo: linha do tempo', () => {
  test('reacções: uma por pessoa, a última conta, vazio tira', () => {
    const m = e('ana', 0, { k: 'texto', t: 'olá' }, 'm');
    const t = buildTimeline([m, e('beto', 1, { k: 'reacao', alvo: 'm', e: '👍' }), e('beto', 2, { k: 'reacao', alvo: 'm', e: '❤️' }), e('carla', 3, { k: 'reacao', alvo: 'm', e: '❤️' }), e('ana', 4, { k: 'reacao', alvo: 'm', e: '😂' }), e('ana', 5, { k: 'reacao', alvo: 'm', e: '' })]);
    expect(t.items).toHaveLength(1);
    expect(t.items[0].reacoes).toEqual({ '❤️': ['beto', 'carla'] });
  });
  test('editar: só quem enviou, dentro de 15 minutos, até 5 vezes, com histórico', () => {
    const m = e('ana', 0, { k: 'texto', t: 'v0' }, 'm');
    const edits = [1, 2, 3, 4, 5, 6].map((i) => e('ana', i * 1000, { k: 'edicao', alvo: 'm', t: `v${i}` }));
    const t = buildTimeline([m, e('beto', 500, { k: 'edicao', alvo: 'm', t: 'hack' }), ...edits, e('ana', EDIT_WINDOW_MS + 1, { k: 'edicao', alvo: 'm', t: 'tarde' })]);
    expect(t.items[0].texto).toBe(`v${MAX_EDITS}`);
    expect(t.items[0].edicoes.map((x) => x.t)).toEqual(['v0', 'v1', 'v2', 'v3', 'v4']);
  });
  test('apagar para todos: só quem enviou e dentro do prazo', () => {
    const a = e('ana', 0, { k: 'texto', t: 'a' }, 'a');
    const b = e('ana', 0, { k: 'texto', t: 'b' }, 'b');
    const t = buildTimeline([a, b, e('beto', 1, { k: 'apagar', alvo: 'a' }), e('ana', DELETE_WINDOW_MS + 5, { k: 'apagar', alvo: 'b' }), e('ana', 2, { k: 'apagar', alvo: 'a' })]);
    expect(t.items.find((x) => x.inner === 'a')!.apagada).toBe(true);
    expect(t.items.find((x) => x.inner === 'a')!.texto).toBeUndefined();
    expect(t.items.find((x) => x.inner === 'b')!.apagada).toBe(false);
  });
  test('fixar: até 3, a mais antiga sai; desafixar', () => {
    const ms = [0, 1, 2, 3].map((i) => e('ana', i, { k: 'texto', t: `m${i}` }, `m${i}`));
    const pins = ms.map((m, i) => e('beto', 10 + i, { k: 'fixar', alvo: m.inner, on: true }));
    let t = buildTimeline([...ms, ...pins]);
    expect(t.pinned.map((x) => x.inner)).toEqual(['m1', 'm2', 'm3']);
    expect(MAX_PINS).toBe(3);
    t = buildTimeline([...ms, ...pins, e('ana', 20, { k: 'fixar', alvo: 'm2', on: false })]);
    expect(t.pinned.map((x) => x.inner)).toEqual(['m1', 'm3']);
  });
  test('sondagens: um voto por pessoa, a última conta, escolha única corta extras', () => {
    const p = e('ana', 0, { k: 'sondagem', pergunta: 'Jantar?', opcoes: ['Sim', 'Não', 'Talvez'], multipla: false }, 'p');
    const t = buildTimeline([p, e('beto', 1, { k: 'voto', alvo: 'p', o: [0] }), e('beto', 2, { k: 'voto', alvo: 'p', o: [1, 2] }), e('carla', 3, { k: 'voto', alvo: 'p', o: [1] }), e('dina', 4, { k: 'voto', alvo: 'p', o: [9] })]);
    expect(t.items[0].sondagem).toMatchObject({ contagem: [0, 2, 0], total: 2 });
    const pm = e('ana', 0, { k: 'sondagem', pergunta: 'Dias?', opcoes: ['Seg', 'Ter'], multipla: true }, 'q');
    const t2 = buildTimeline([pm, e('beto', 1, { k: 'voto', alvo: 'q', o: [0, 1] }), e('carla', 2, { k: 'voto', alvo: 'q', o: [1] })]);
    expect(t2.items[0].sondagem).toMatchObject({ contagem: [1, 2], total: 2 });
  });
  test('ordem de chegada não importa e repetições são ignoradas', () => {
    const m = e('ana', 0, { k: 'texto', t: 'a' }, 'm');
    const r = e('beto', 5, { k: 'reacao', alvo: 'm', e: '👍' });
    const dup = { ...m, id: 'outro' };
    const t = buildTimeline([r, dup, m]);
    expect(t.items).toHaveLength(1);
    expect(t.items[0].reacoes['👍']).toEqual(['beto']);
  });
  test('ver uma vez e widgets', () => {
    const v = e('ana', 0, { k: 'anexo', a: { tipo: 'foto', id: 'o', k: 'k', tam: 1, mime: 'image/jpeg' }, vo: true }, 'v');
    const t = buildTimeline([v, e('beto', 1, { k: 'visto', alvo: 'v' }), e('beto', 2, { k: 'widget', w: { a: 1 } })]);
    expect(t.items[0].vista).toEqual(['beto']);
    expect(t.widgets).toHaveLength(1);
  });
  test('permissões, reencaminhar, menções e reacções escritas', () => {
    const t = buildTimeline([e('ana', 0, { k: 'texto', t: 'x' }, 'x')]);
    expect(canEdit(t.items[0], 'ana', 1000)).toBe(true);
    expect(canEdit(t.items[0], 'beto', 1000)).toBe(false);
    expect(canEdit(t.items[0], 'ana', EDIT_WINDOW_MS + 1)).toBe(false);
    expect(canDeleteForAll(t.items[0], 'ana', 1000)).toBe(true);
    const f1 = forwardContent({ k: 'texto', t: 'x', fw: 4 })!;
    expect(forwardedLabel(f1)).toBe('Reencaminhada muitas vezes');
    expect(forwardedLabel(forwardContent({ k: 'texto', t: 'x' })!)).toBe('Reencaminhada');
    expect(forwardContent({ k: 'anexo', a: { tipo: 'foto', id: 'o', k: 'k', tam: 1, mime: 'x' }, vo: true })).toBeNull();
    expect(findMentions('Olá @Ana Maria e @beto!', [{ id: 'a', name: 'Ana Maria' }, { id: 'b', name: 'Beto' }, { id: 'c', name: 'Ana' }]).sort()).toEqual(['a', 'b']);
    expect(findMentions('@Anabela', [{ id: 'c', name: 'Ana' }])).toEqual([]);
    expect(validReaction('🔥')).toBe(true);
    expect(validReaction('🇦🇴')).toBe(true);
    expect(validReaction('👍🏽')).toBe(true);
    expect(validReaction('ok')).toBe(false);
    expect(validReaction('')).toBe(false);
  });
});
