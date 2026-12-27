/// <reference types="jest" />
import { createHash } from 'crypto';
import { formatPhone, looksLikePhone, maskPhone, normalisePhone, phoneHash, sha256, sha256Hex, smsUri, toHex } from '@nothing/app-chat/phone';
import { utf8Encode } from '@nothing/app-chat/crypto';

describe('Conversas: normalização de números (E.164)', () => {
  test('Angola por omissão, com espaços, hífenes, 00 e +', () => {
    expect(normalisePhone('923 000 000')).toBe('+244923000000');
    expect(normalisePhone('923-000-000')).toBe('+244923000000');
    expect(normalisePhone('(923) 000.000')).toBe('+244923000000');
    expect(normalisePhone('244923000000')).toBe('+244923000000');
    expect(normalisePhone('+244 923 000 000')).toBe('+244923000000');
    expect(normalisePhone('00244923000000')).toBe('+244923000000');
    expect(normalisePhone('0923000000')).toBe('+244923000000');
    expect(normalisePhone('222 000 000')).toBe('+244222000000');
  });
  test('outros países com indicativo', () => {
    expect(normalisePhone('+351 912 345 678')).toBe('+351912345678');
    expect(normalisePhone('+1 202 555 0143')).toBe('+12025550143');
    expect(normalisePhone('912345678', '351')).toBe('+351912345678');
  });
  test('números inválidos', () => {
    for (const v of ['', 'abc', '92300', '+244 923 000', '+244 523 000 000', '+244 923 000 0000', '+0123456789', '12+34567890', '++244923000000', '+3519123']) {
      expect(normalisePhone(v)).toBeNull();
    }
  });
  test('parece telefone, formato e máscara', () => {
    expect(looksLikePhone('923 000 000')).toBe(true);
    expect(looksLikePhone('ABC123')).toBe(false);
    expect(looksLikePhone('123456')).toBe(false);
    expect(looksLikePhone('ana@x.ao')).toBe(false);
    expect(formatPhone('+244923000000')).toBe('+244 923 000 000');
    expect(maskPhone('+244923000000')).toBe('+244 ******000');
  });
});

describe('Conversas: SHA-256 e resumo do número', () => {
  test('vectores conhecidos (FIPS 180-4)', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });
  test('igual ao do Node em vários tamanhos', () => {
    for (let n = 0; n < 200; n += 7) {
      const s = 'açã😀'.repeat(n);
      expect(toHex(sha256(utf8Encode(s)))).toBe(createHash('sha256').update(s, 'utf8').digest('hex'));
    }
  });
  test('o resumo do número é fixo, tem 64 caracteres e não contém o número', () => {
    const h = phoneHash('+244923000000');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(phoneHash('+244923000000'));
    expect(h).not.toBe(phoneHash('+244923000001'));
    expect(h).not.toContain('923000000');
    expect(h).not.toBe(sha256Hex('+244923000000'));
    expect(() => phoneHash('923000000')).toThrow();
  });
});

describe('Conversas: SMS', () => {
  test('abre o compositor só com o texto (e número, se for válido)', () => {
    expect(smsUri('Olá, tudo bem?')).toBe('sms:?body=Ol%C3%A1%2C%20tudo%20bem%3F');
    expect(smsUri('x', '+244923000000')).toBe('sms:+244923000000?body=x');
    expect(smsUri('x', 'javascript:1')).toBe('sms:?body=x');
  });
});
