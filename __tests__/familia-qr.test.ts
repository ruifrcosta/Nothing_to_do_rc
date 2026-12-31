/// <reference types="jest" />
import { qrMatriz } from '@nothing/services/familia/qr';

// toqr vem nas dependências de desenvolvimento do Expo; serve só para conferir o codificador da Família.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { toQR } = require('toqr');

const igual = (a: boolean[][], b: Uint8Array) => a.flat().every((v, i) => v === (b[i] === 1));

describe('Família: código QR', () => {
  test.each([
    'HELLO',
    'nothingapp://m/family/join?p=%7B%22c%22%3A%22abc%22%7D',
    'Família à medida, ção e acentos',
    'x'.repeat(120),
    'nothingapp://m/family/join?p=' + 'A'.repeat(330),
  ])('coincide com outro codificador numa das 8 máscaras (%#)', (texto) => {
    const ref: Uint8Array = toQR(texto, 0);
    const lado = Math.sqrt(ref.length);
    const minhas = [0, 1, 2, 3, 4, 5, 6, 7].map((m) => qrMatriz(texto, m));
    expect(minhas[0].length).toBe(lado);
    expect(minhas.some((m) => igual(m, ref))).toBe(true);
  });

  test('escolhe uma máscara por si e o tamanho cresce com o texto', () => {
    const a = qrMatriz('curto');
    const b = qrMatriz('y'.repeat(300));
    expect(a.length).toBe(21);
    expect(b.length).toBeGreaterThan(a.length);
    expect((b.length - 17) % 4).toBe(0);
  });

  test('recusa texto longo demais', () => {
    expect(() => qrMatriz('z'.repeat(3000))).toThrow();
  });
});
