/// <reference types="jest" />
import crypto from 'crypto';
import { VALIDADE_MAX_MS, codificar, criarConvite, lerConvite, ligacao, resumoConvite, resumoSegredo } from '@nothing/services/familia/convite';
import { codigoVerificacao, sha512Hex } from '@nothing/services/familia/cripto';
import { parseTaskLink } from '@nothing/core/appTasks';

const T0 = 1_800_000_000_000;
const FID = '6f1c2a54-1b2c-4d5e-8f90-123456789abc';
const CHAVE = Buffer.alloc(32, 7).toString('base64');
const base = { familia: FID, papel: 'crianca' as const, nomeFamilia: 'Costa', nomeOrganizador: 'Rui', chave: CHAVE, userId: 'u-org', agora: T0 };

describe('Família: convites', () => {
  test('cria, codifica e lê de volta, pela ligação ou pelo código', () => {
    const c = criarConvite(base);
    expect(c.e).toBe(T0 + 48 * 3600_000);
    const l = ligacao(c);
    expect(l.startsWith('nothingapp://m/family/join?p=')).toBe(true);
    const a = lerConvite(l, T0 + 1000);
    const b = lerConvite(codificar(c), T0 + 1000);
    expect(a).toEqual({ ok: true, convite: c });
    expect(b).toEqual(a);
    // A ligação é entendida pela navegação do NOTHING.
    const t = parseTaskLink(l);
    expect(t).toMatchObject({ moduleId: 'family', screen: 'join' });
    expect(lerConvite(String((t!.params as any).c), T0).ok).toBe(true);
  });

  test('o servidor guarda só o SHA-512 do segredo, igual ao do Postgres', () => {
    const c = criarConvite({ ...base, segredo: new Uint8Array(16).fill(3) });
    expect(resumoSegredo(c)).toBe(crypto.createHash('sha512').update(c.t, 'utf8').digest('hex'));
    expect(sha512Hex('abc')).toBe(crypto.createHash('sha512').update('abc').digest('hex'));
  });

  test('recusa expirados, danificados, papéis errados e validades estranhas', () => {
    const c = criarConvite(base);
    expect(lerConvite(codificar(c), c.e + 1)).toMatchObject({ ok: false, erro: expect.stringMatching(/expirou/) });
    expect(lerConvite('lixo', T0).ok).toBe(false);
    expect(lerConvite('', T0).ok).toBe(false);
    expect(lerConvite(codificar({ ...c, r: 'organizador' as any }), T0).ok).toBe(false);
    expect(lerConvite(codificar({ ...c, k: 'curta' }), T0).ok).toBe(false);
    expect(lerConvite(codificar({ ...c, t: 'AAAA' }), T0).ok).toBe(false);
    expect(lerConvite(codificar({ ...c, e: T0 + VALIDADE_MAX_MS * 3 }), T0).ok).toBe(false);
    expect(() => criarConvite({ ...base, familia: 'x' })).toThrow();
  });

  test('a validade fica entre 10 minutos e 7 dias; os nomes são cortados', () => {
    expect(criarConvite({ ...base, validadeMs: 1 }).e).toBe(T0 + 10 * 60_000);
    expect(criarConvite({ ...base, validadeMs: 1e12 }).e).toBe(T0 + VALIDADE_MAX_MS);
    const c = criarConvite({ ...base, nomeFamilia: 'n'.repeat(80) + '\u0000' });
    expect(c.n.length).toBe(40);
    expect(resumoConvite(c)).toMatch(/como criança/);
  });

  test('o código de verificação é igual nos dois telefones e muda com a chave', () => {
    const a = { userId: 'a', chave: CHAVE };
    const b = { userId: 'b', chave: Buffer.alloc(32, 9).toString('base64') };
    expect(codigoVerificacao(a, b)).toBe(codigoVerificacao(b, a));
    expect(codigoVerificacao(a, b)).toMatch(/^\d{6}$/);
    expect(codigoVerificacao(a, { ...b, chave: Buffer.alloc(32, 8).toString('base64') })).not.toBe(codigoVerificacao(a, b));
  });
});
