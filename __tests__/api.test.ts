/// <reference types="jest" />
import { API, API_TYPES, apiPrompt, isInternalAction, parseApiUrl, runApi, setApiHandler } from '@nothing/core/api';

describe('API do NOTHING', () => {
  test('cada acção tem tipo único, título e exemplo', () => {
    expect(new Set(API_TYPES).size).toBe(API_TYPES.length);
    for (const a of API) {
      expect(a.type).toMatch(/^[a-z_]+$/);
      expect(a.title.length).toBeGreaterThan(3);
      expect(a.example.length).toBeGreaterThan(0);
    }
  });

  test('o texto para o modelo menciona todas as acções', () => {
    const p = apiPrompt();
    for (const t of API_TYPES) expect(p).toContain(`${t}:`);
  });

  test('as acções de controlo do telefone estão marcadas como internas', () => {
    for (const t of ['phone_task', 'system', 'read_screen', 'tap', 'long_press', 'scroll', 'type_text', 'write_pdf']) {
      if (API_TYPES.includes(t)) expect(isInternalAction(t)).toBe(true);
    }
    expect(isInternalAction('torch')).toBe(false);
    expect(isInternalAction('nao_existe')).toBe(false);
  });
});

describe('parseApiUrl', () => {
  test('lê acção e parâmetros', () => {
    expect(parseApiUrl('nothingapp://api/volume?value=40')).toEqual({ type: 'volume', value: 40 });
    expect(parseApiUrl('nothingapp://api/torch?on=true')).toEqual({ type: 'torch', on: true });
    expect(parseApiUrl('nothingapp://api/torch?on=false')).toEqual({ type: 'torch', on: false });
    expect(parseApiUrl('nothingapp://api/open_module?id=radio&query=nacional')).toEqual({ type: 'open_module', id: 'radio', query: 'nacional' });
    expect(parseApiUrl('nothingapp://api/battery')).toEqual({ type: 'battery' });
  });

  test('descodifica texto com espaços e acentos', () => {
    expect(parseApiUrl('nothingapp://api/search?query=r%C3%A1dio%20nacional')?.query).toBe('rádio nacional');
  });

  test('ignora valor que não é número', () => {
    expect(parseApiUrl('nothingapp://api/volume?value=alto')).toEqual({ type: 'volume' });
  });

  test('recusa ligações de outro esquema ou mal formadas', () => {
    expect(parseApiUrl('https://example.com/api/torch')).toBeNull();
    expect(parseApiUrl('nothingapp://outra/torch')).toBeNull();
    expect(parseApiUrl('nothingapp://api/')).toBeNull();
    expect(parseApiUrl('nothingapp://api/torch/extra')).toBeNull();
  });
});

describe('runApi', () => {
  test('recusa acções internas e desconhecidas vindas de ligações', async () => {
    const handler = jest.fn(async () => 'feito');
    setApiHandler(handler);
    for (const t of API.filter((a) => a.internal).map((a) => a.type)) {
      expect(await runApi({ type: t, query: 'x' })).toBeNull();
    }
    expect(await runApi({ type: 'apagar_tudo' })).toBeNull();
    expect(handler).not.toHaveBeenCalled();
  });

  test('entrega acções públicas ao executor', async () => {
    const handler = jest.fn(async () => 'ok');
    setApiHandler(handler);
    expect(await runApi({ type: 'battery' })).toBe('ok');
    expect(handler).toHaveBeenCalledWith({ type: 'battery' });
  });
});
