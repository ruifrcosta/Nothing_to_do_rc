/// <reference types="jest" />
import {
  EXTERNAL, HOME_KEY, MAX_APPS, activeKey, aliveApps, backOutcome, depthOf, initialNavState, navReducer, serializeTasks, topRoute,
  type NavAction, type NavState,
} from '@nothing/core/navState';

const run = (...actions: NavAction[]) => actions.reduce<NavState>((s, a) => navReducer(s, a), initialNavState());

describe('pilhas por app', () => {
  test('abrir uma app cria a pilha dela e o início fica intacto', () => {
    const s = run({ type: 'go', moduleId: 'wallet' });
    expect(s.active).toBe('wallet');
    expect(topRoute(s)).toMatchObject({ moduleId: 'wallet', screen: 'index' });
    expect(s.launcher).toHaveLength(1);
    expect(depthOf(s)).toBe(2);
    expect(s.motion).toBe('open');
  });

  test('ir ao início e voltar à app retoma o ecrã e os parâmetros', () => {
    let s = run({ type: 'go', moduleId: 'wallet' }, { type: 'go', moduleId: 'wallet', screen: 'conta', params: { id: 7 } });
    s = navReducer(s, { type: 'setParams', patch: { rascunho: 'jantar' } });
    s = navReducer(s, { type: 'home' });
    expect(s.active).toBeNull();
    expect(topRoute(s).screen).toBe('home');
    s = navReducer(s, { type: 'go', moduleId: 'wallet' });
    expect(s.motion).toBe('resume');
    expect(topRoute(s)).toMatchObject({ screen: 'conta', params: { id: 7, rascunho: 'jantar' } });
  });

  test('voltar desce na app, depois vai ao início sem fechar a app', () => {
    let s = run({ type: 'go', moduleId: 'news' }, { type: 'go', moduleId: 'news', screen: 'artigo', params: { id: 'a' } });
    expect(backOutcome(s)).toBe('pop');
    s = navReducer(s, { type: 'back' });
    expect(topRoute(s).screen).toBe('index');
    expect(backOutcome(s)).toBe('home');
    s = navReducer(s, { type: 'back' });
    expect(s.active).toBeNull();
    expect(s.apps.news).toHaveLength(1);
    expect(backOutcome(s)).toBe('none');
    expect(navReducer(s, { type: 'back' })).toBe(s);
  });

  test('uma app aberta por outra volta à primeira na raiz', () => {
    let s = run({ type: 'go', moduleId: 'assistant' }, { type: 'go', moduleId: 'maps', params: { q: 'Kilamba' } });
    expect(s.active).toBe('maps');
    expect(s.motion).toBe('switch');
    expect(backOutcome(s)).toBe('caller');
    s = navReducer(s, { type: 'back' });
    expect(s.active).toBe('assistant');
  });

  test('aberta por um atalho de outro ecrã inicial, voltar na raiz devolve o telefone', () => {
    const s = run({ type: 'go', moduleId: 'wallet', external: true });
    expect(s.caller.wallet).toBe(EXTERNAL);
    expect(backOutcome(s)).toBe('external');
    expect(navReducer(s, { type: 'back' }).active).toBeNull();
  });

  test('ecrãs do início abertos dentro de uma app ficam na pilha da app', () => {
    let s = run({ type: 'go', moduleId: 'music' }, { type: 'go', moduleId: null, screen: 'settings', params: { section: 'aparencia' } });
    expect(s.apps.music).toHaveLength(2);
    expect(topRoute(s)).toMatchObject({ moduleId: null, screen: 'settings' });
    s = navReducer(s, { type: 'back' });
    expect(topRoute(s)).toMatchObject({ moduleId: 'music', screen: 'index' });
  });

  test('não empilha duas vezes o mesmo ecrã (toque duplo ou ligação repetida)', () => {
    const a = run({ type: 'go', moduleId: 'pdf' }, { type: 'go', moduleId: 'pdf', screen: 'ver', params: { uri: 'x' } });
    const b = navReducer(a, { type: 'go', moduleId: 'pdf', screen: 'ver', params: { uri: 'x' } });
    expect(b).toBe(a);
  });

  test('setParams de um ecrã escondido muda a pilha certa', () => {
    let s = run({ type: 'go', moduleId: 'notes' }, { type: 'go', moduleId: null });
    const key = s.apps.notes[0].key;
    s = navReducer(s, { type: 'setParams', ctx: 'notes', key, patch: { texto: 'olá' } });
    expect(s.apps.notes[0].params).toEqual({ texto: 'olá' });
    expect(s.launcher[0].params).toEqual({});
  });

  test('voltar pedido por um ecrã escondido é ignorado', () => {
    const s = run({ type: 'go', moduleId: 'notes' }, { type: 'go', moduleId: 'notes', screen: 'nota' }, { type: 'home' });
    expect(navReducer(s, { type: 'back', ctx: 'notes' })).toBe(s);
  });

  test('replace troca o ecrã de cima, mas nunca o início', () => {
    let s = run({ type: 'go', moduleId: 'reading' }, { type: 'go', moduleId: 'reading', screen: 'capitulo', params: { n: 1 } });
    s = navReducer(s, { type: 'replace', moduleId: 'reading', screen: 'capitulo', params: { n: 2 } });
    expect(s.apps.reading).toHaveLength(2);
    expect(topRoute(s).params).toEqual({ n: 2 });
    const h = navReducer(initialNavState(), { type: 'replace', moduleId: null, screen: 'search' });
    expect(h.launcher.map((r) => r.screen)).toEqual(['home', 'search']);
  });
});

describe('Recentes', () => {
  test('a ordem segue a última usada e trocar não mexe nas pilhas', () => {
    let s = run({ type: 'go', moduleId: 'a' }, { type: 'home' }, { type: 'go', moduleId: 'b' }, { type: 'home' }, { type: 'go', moduleId: 'c' });
    expect(s.order).toEqual(['c', 'b', 'a']);
    s = navReducer(s, { type: 'switch', moduleId: 'a' });
    expect(s.active).toBe('a');
    expect(s.order).toEqual(['a', 'c', 'b']);
    expect(Object.keys(s.apps).sort()).toEqual(['a', 'b', 'c']);
  });

  test('fechar uma app apaga a pilha; fechar a activa volta ao início', () => {
    let s = run({ type: 'go', moduleId: 'a' }, { type: 'go', moduleId: 'b' });
    s = navReducer(s, { type: 'close', moduleId: 'a' });
    expect(s.apps.a).toBeUndefined();
    expect(s.caller.b).toBeUndefined();
    expect(s.active).toBe('b');
    s = navReducer(s, { type: 'close', moduleId: 'b' });
    expect(s.active).toBeNull();
    expect(activeKey(s)).toBe(HOME_KEY);
    expect(s.order).toEqual([]);
  });

  test('guarda no máximo MAX_APPS apps', () => {
    const acts: NavAction[] = [];
    for (let i = 0; i < MAX_APPS + 3; i++) acts.push({ type: 'go', moduleId: `app${i}` }, { type: 'home' });
    const s = run(...acts);
    expect(s.order).toHaveLength(MAX_APPS);
    expect(s.apps.app0).toBeUndefined();
    expect(s.order[0]).toBe(`app${MAX_APPS + 2}`);
  });

  test('apps vivas: a activa mais as recentes, sem as excluídas em segundo plano', () => {
    const s = run({ type: 'go', moduleId: 'streaming' }, { type: 'home' }, { type: 'go', moduleId: 'b' }, { type: 'home' }, { type: 'go', moduleId: 'c' }, { type: 'home' }, { type: 'go', moduleId: 'd' });
    expect(aliveApps(s, 2, ['streaming'])).toEqual(['d', 'c']);
    const t = navReducer(s, { type: 'switch', moduleId: 'streaming' });
    expect(aliveApps(t, 2, ['streaming'])).toContain('streaming');
  });

  test('guardar e repor as pilhas', () => {
    const s = run({ type: 'go', moduleId: 'wallet' }, { type: 'go', moduleId: 'wallet', screen: 'conta', params: { id: 3, grande: 'x'.repeat(9000) } }, { type: 'home' });
    const saved = serializeTasks(s);
    expect(saved.order).toEqual(['wallet']);
    expect(saved.apps.wallet[1].params).toEqual({});
    const r = navReducer(initialNavState(), { type: 'restore', ...saved });
    expect(r.active).toBeNull();
    expect(r.apps.wallet.map((x) => x.screen)).toEqual(['index', 'conta']);
    expect(new Set(r.apps.wallet.map((x) => x.key)).size).toBe(2);
  });
});
