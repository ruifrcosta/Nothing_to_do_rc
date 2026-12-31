/// <reference types="jest" />
import {
  LIMITS, afterSend, batches, hostOf, nativeCrashParts, overflow, randomId, sanitizeData, sanitizeEvent, scrub, stripQuery, toWire, truncate,
} from '@nothing/core/telemetry';
import { fpsFrom, screenKey, stallFrom, stallFromClocks } from '@nothing/core/perf';

describe('telemetria: limpeza de texto', () => {
  test('tira parâmetros e fragmentos de endereços', () => {
    expect(stripQuery('falhou https://api.ex.com/v1/a?key=SEGREDO&q=lisboa#x depois')).toBe('falhou https://api.ex.com/v1/a depois');
    expect(stripQuery('GET http://h.pt/p#frag')).toBe('GET http://h.pt/p');
    expect(stripQuery('sem endereço ?a=1')).toBe('sem endereço ?a=1');
  });

  test('servidor de um endereço', () => {
    expect(hostOf('https://User:pw@API.Exemplo.com:8443/a?b=1')).toBe('api.exemplo.com');
    expect(hostOf('não é endereço')).toBeNull();
  });

  test('tira emails, chaves e números longos, mas deixa linhas e colunas da pilha', () => {
    const t = scrub('conta rui@exemplo.ao com Bearer abc.def-123 e tel +244 923 456 789 em app.js:1234:56');
    expect(t).not.toContain('rui@exemplo.ao');
    expect(t).toContain('[email]');
    expect(t).toContain('Bearer [chave]');
    expect(t).toContain('[número]');
    expect(t).toContain('app.js:1234:56');
  });

  test('corta textos e trata vazio como null', () => {
    expect(truncate('  abc  ', 2)).toBe('ab');
    expect(truncate('   ', 10)).toBeNull();
    expect(truncate(42, 10)).toBeNull();
  });
});

describe('telemetria: eventos', () => {
  test('recusa tipos desconhecidos', () => {
    expect(sanitizeEvent({ kind: 'outro', message: 'x' })).toBeNull();
    expect(sanitizeEvent(null)).toBeNull();
  });

  test('corta mensagem e pilha aos limites do servidor', () => {
    const e = sanitizeEvent({ kind: 'js_error', message: 'm'.repeat(5000), stack: 's'.repeat(20000), module: 'x'.repeat(100) }, 10);
    expect(e?.message).toHaveLength(LIMITS.message);
    expect(e?.stack).toHaveLength(LIMITS.stack);
    expect(e?.module).toHaveLength(LIMITS.module);
    expect(e?.at).toBe(10);
  });

  test('dados: deixa números, verdadeiro/falso e texto curto, e retira campos pessoais', () => {
    const d = sanitizeData({
      ms: 1234.56789, lowRam: true, host: 'api.ex.com', status: 503,
      email: 'a@b.com', userId: 'u1', lat: 1, lon: 2, url: 'https://x?y=1', noteText: 'segredo', token: 'abc',
      nested: { a: 1 }, list: [1, 2], 'chave estranha': 1,
    });
    expect(d).toEqual({ ms: 1234.568, lowRam: true, host: 'api.ex.com', status: 503 });
  });

  test('dados vazios ou inválidos passam a null', () => {
    expect(sanitizeData(null)).toBeNull();
    expect(sanitizeData([1, 2])).toBeNull();
    expect(sanitizeData({ email: 'x' })).toBeNull();
  });

  test('evento para envio leva o contexto e o momento dentro de data', () => {
    const e = sanitizeEvent({ kind: 'startup', module: 'inicio', data: { ms: 900 }, at: 5 })!;
    const w = toWire(e, { install_id: 'abcd-1234', app_version: '1.0.25', build: '25', device: 'samsung SM-S918B', android: 'API 35' });
    expect(w).toMatchObject({ install_id: 'abcd-1234', kind: 'startup', module: 'inicio', data: { ms: 900, at: 5 } });
    expect((w as any).at).toBeUndefined();
  });

  test('erro nativo: separa o cabeçalho do Crash.kt da excepção', () => {
    const text = 'Quando: 1\nFio: main\nAndroid: 35, samsung X\n\njava.lang.IllegalStateException: falhou\n\tat a.b.C.d(C.kt:10)';
    const p = nativeCrashParts(text);
    expect(p.message).toBe('java.lang.IllegalStateException: falhou');
    expect(p.stack).toContain('C.kt:10');
    expect(p.stack).not.toContain('Quando');
  });

  test('identificador aleatório no formato UUID v4', () => {
    expect(randomId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(randomId()).not.toBe(randomId());
  });
});

describe('telemetria: lotes e fila', () => {
  test('lotes de no máximo 50 eventos', () => {
    const list = Array.from({ length: 120 }, (_, i) => ({ i }));
    const b = batches(list);
    expect(b.map((x) => x.length)).toEqual([50, 50, 20]);
    expect(b.flat()).toEqual(list);
  });

  test('lotes respeitam o tamanho máximo; um evento grande vai sozinho', () => {
    const big = { s: 'x'.repeat(900) };
    const small = { s: 'y' };
    const b = batches([small, big, small, small], 50, 500);
    expect(b).toEqual([[small], [big], [small, small]]);
    expect(batches([])).toEqual([]);
  });

  test('fila: quantos sair para não passar de 500', () => {
    expect(overflow(499)).toBe(0);
    expect(overflow(500)).toBe(0);
    expect(overflow(537)).toBe(37);
  });

  test('depois do envio: apaga aceites e recusados de vez, mantém o que pode passar mais tarde', () => {
    expect(afterSend(202)).toBe('apagar');
    expect(afterSend(400)).toBe('apagar');
    expect(afterSend(413)).toBe('apagar');
    expect(afterSend(429)).toBe('manter');
    expect(afterSend(503)).toBe('manter');
    expect(afterSend(null)).toBe('manter');
  });
});

describe('desempenho: funções puras', () => {
  test('nome do ecrã', () => {
    expect(screenKey(null, 'home')).toBe('inicio:home');
    expect(screenKey('radio', undefined)).toBe('radio:index');
  });
  test('fotogramas por segundo', () => {
    expect(fpsFrom([16.7, 16.7, 16.7, 16.7, 16.7, 16.7])).toBe(60);
    expect(fpsFrom([16, 17])).toBeNull();
    expect(fpsFrom([8.33, 8.33, 8.33, 8.33, 8.33, 2000])).toBe(120);
  });
  test('bloqueio do JavaScript a partir do atraso do relógio', () => {
    expect(stallFrom(260)).toBe(0);
    expect(stallFrom(900)).toBe(0);
    expect(stallFrom(1300)).toBe(1050);
  });

  test('sono do telefone não conta como bloqueio: só o relógio monotónico decide', () => {
    // 6 s no relógio de parede, 260 ms no monotónico: o telefone dormiu com o ecrã apagado.
    expect(stallFromClocks(6000, 260)).toBe(0);
    // Os dois relógios viram o mesmo atraso: JavaScript parado de verdade.
    expect(stallFromClocks(1300, 1300)).toBe(1050);
    // Sem relógio monotónico fica o de parede.
    expect(stallFromClocks(1300, null)).toBe(1050);
    expect(stallFromClocks(1300, NaN)).toBe(1050);
  });
});
