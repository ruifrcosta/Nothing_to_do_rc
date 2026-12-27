/// <reference types="jest" />
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearErrorLog, getErrorLog, recordError, trimStack } from '@nothing/core/errors';

describe('registo de erros', () => {
  beforeEach(async () => { await clearErrorLog(); });

  test('guarda só os 30 mais recentes, do mais novo para o mais antigo', async () => {
    for (let i = 0; i < 35; i++) await recordError(new Error(`erro ${i}`), { module: 'teste' });
    const log = await getErrorLog();
    expect(log).toHaveLength(30);
    expect(log[0].message).toBe('erro 34');
    expect(log[29].message).toBe('erro 5');
    const raw = await AsyncStorage.getItem('nothing:errors:log');
    expect(JSON.parse(raw as string)).toHaveLength(30);
  });

  test('aceita texto e objectos, e marca app e gravidade', async () => {
    await recordError('falhou', { module: 'radio', fatal: true });
    await recordError({ codigo: 7 });
    const [obj, txt] = await getErrorLog();
    expect(txt).toMatchObject({ message: 'falhou', module: 'radio', fatal: true });
    expect(obj).toMatchObject({ message: '{"codigo":7}', module: 'global', fatal: false });
  });

  test('corta mensagens longas', async () => {
    await recordError(new Error('x'.repeat(1000)));
    expect((await getErrorLog())[0].message).toHaveLength(400);
  });

  test('apagar deixa o registo vazio', async () => {
    await recordError(new Error('a'));
    await clearErrorLog();
    expect(await getErrorLog()).toEqual([]);
  });
});

describe('trimStack', () => {
  test('fica com as primeiras linhas com texto', () => {
    const s = ['a', '', '  b  ', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].join('\n');
    expect(trimStack(s)).toBe('a\nb\nc\nd\ne\nf\ng\nh');
    expect(trimStack(s, 2)).toBe('a\nb');
  });
  test('sem pilha devolve undefined', () => {
    expect(trimStack(undefined)).toBeUndefined();
    expect(trimStack(null)).toBeUndefined();
    expect(trimStack('')).toBeUndefined();
  });
  test('limita o tamanho total', () => {
    expect(trimStack('y'.repeat(5000))!.length).toBe(1200);
  });
});
