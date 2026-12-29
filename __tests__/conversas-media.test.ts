/// <reference types="jest" />
import nacl from 'tweetnacl';
import { CIPHER_CHUNK, MEDIA_CHUNK, MEDIA_HEADER, cipherChunks, cipherSize, createDecryptor, createEncryptor, decryptBytes, encryptBytes } from '@nothing/app-chat/mediaCripto';
import { MAX_TRIES, kindFromMime, levelFromDb, nextLink, recordGesture, retryDelay, runnable, step, validateJob, waveform, type Job } from '@nothing/app-chat/anexos';

const eq = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));

describe('Anexos: cifra por blocos', () => {
  test('ida e volta para vários tamanhos, incluindo vazio e limites de bloco', () => {
    for (const n of [0, 1, 100, MEDIA_CHUNK - 1, MEDIA_CHUNK, MEDIA_CHUNK + 1, 3 * MEDIA_CHUNK + 17]) {
      const p = nacl.randomBytes(n);
      const { data, key } = encryptBytes(p);
      expect(data.length).toBe(cipherSize(n));
      expect(eq(decryptBytes(data, key)!, p)).toBe(true);
    }
  });
  test('chave errada, bloco alterado, cortado, trocado ou repetido: falha', () => {
    const p = nacl.randomBytes(3 * MEDIA_CHUNK + 5);
    const { data, key } = encryptBytes(p);
    expect(decryptBytes(data, nacl.randomBytes(32))).toBeNull();
    const flip = data.slice(); flip[MEDIA_HEADER + 10] ^= 1;
    expect(decryptBytes(flip, key)).toBeNull();
    // Cortado no fim de um bloco: o último bloco que fica não tem a marca de fim.
    expect(decryptBytes(data.slice(0, MEDIA_HEADER + 2 * CIPHER_CHUNK), key)).toBeNull();
    const c = cipherChunks(data.length);
    const b0 = data.slice(c[0].start, c[0].start + c[0].length); const b1 = data.slice(c[1].start, c[1].start + c[1].length);
    const swapped = data.slice(); swapped.set(b1, c[0].start); swapped.set(b0, c[1].start);
    expect(decryptBytes(swapped, key)).toBeNull();
    const dup = data.slice(); dup.set(b0, c[1].start);
    expect(decryptBytes(dup, key)).toBeNull();
    const badMagic = data.slice(); badMagic[0] = 0;
    expect(decryptBytes(badMagic, key)).toBeNull();
  });
  test('cifra e decifra aos pedaços (ficheiros grandes) dá o mesmo que de uma vez', () => {
    const p = nacl.randomBytes(2 * MEDIA_CHUNK + 999);
    const key = nacl.randomBytes(32); const prefix = nacl.randomBytes(16);
    const enc = createEncryptor(key, prefix);
    const parts = [enc.header];
    for (let o = 0; o < p.length; o += MEDIA_CHUNK) parts.push(enc.push(p.subarray(o, o + MEDIA_CHUNK), o + MEDIA_CHUNK >= p.length));
    const all = Buffer.concat(parts.map((x) => Buffer.from(x)));
    expect(enc.done()).toBe(true);
    const dec = createDecryptor(key, Uint8Array.from(all.subarray(0, MEDIA_HEADER)))!;
    const out: Buffer[] = [];
    for (const ch of cipherChunks(all.length)) out.push(Buffer.from(dec.push(Uint8Array.from(all.subarray(ch.start, ch.start + ch.length)), ch.final)!));
    expect(eq(Uint8Array.from(Buffer.concat(out)), p)).toBe(true);
    expect(() => enc.push(new Uint8Array(1), true)).toThrow();
  });
  test('só o último bloco pode ser mais pequeno', () => {
    const enc = createEncryptor();
    expect(() => enc.push(new Uint8Array(10), false)).toThrow();
  });
});

const job = (over: Partial<Job> = {}): Job => ({ id: 'j1', conversationId: 'c1', kind: 'foto', uri: 'file:///x.jpg', mime: 'image/jpeg', tam: 1000, qualidade: 'optimizada', estado: 'espera', progresso: 0, tentativas: 0, criado: 1, ...over });

describe('Anexos: fila', () => {
  test('caminho normal e progresso só sobe', () => {
    let j = step(job(), { t: 'cifrar' });
    j = step(j, { t: 'enviar' });
    j = step(j, { t: 'progresso', p: 0.5 });
    j = step(j, { t: 'progresso', p: 0.3 });
    expect(j.progresso).toBe(0.5);
    j = step(j, { t: 'enviado', objeto: 'o', chave: 'k' });
    expect(j).toMatchObject({ estado: 'enviado', progresso: 1, objeto: 'o' });
    expect(step(j, { t: 'cifrar' })).toBe(j);
  });
  test('falhas: sem rede espera sem contar, com erro conta e espera mais, ao fim de 5 falha', () => {
    let j = step(step(job(), { t: 'cifrar' }), { t: 'falha', erro: 'sem rede', offline: true, now: 0 });
    expect(j).toMatchObject({ estado: 'espera', tentativas: 0 });
    for (let i = 1; i <= MAX_TRIES; i++) j = step(step(j, { t: 'cifrar' }), { t: 'falha', erro: 'x', offline: false, now: 0 });
    expect(j.estado).toBe('falhou');
    expect(step(j, { t: 'repetir' })).toMatchObject({ estado: 'espera', tentativas: 0 });
    expect(retryDelay(1)).toBe(2000);
    expect(retryDelay(3)).toBe(8000);
    expect(retryDelay(20)).toBe(60000);
  });
  test('cancelar é final', () => {
    const j = step(job(), { t: 'cancelar' });
    expect(step(j, { t: 'cifrar' }).estado).toBe('cancelado');
  });
  test('corre no máximo 2 e um por conversa, respeita a espera e a rede', () => {
    const jobs = [job({ id: 'a', criado: 1 }), job({ id: 'b', criado: 2 }), job({ id: 'c', conversationId: 'c2', criado: 3 }), job({ id: 'd', conversationId: 'c3', criado: 4, proximaEm: 999 })];
    expect(runnable(jobs, false, 0, new Set())).toEqual([]);
    expect(runnable(jobs, true, 0, new Set()).map((j) => j.id)).toEqual(['a', 'c']);
    expect(runnable(jobs, true, 0, new Set(['a'])).map((j) => j.id)).toEqual(['c']);
    expect(runnable(jobs, true, 1000, new Set(['a', 'c'])).map((j) => j.id)).toEqual([]);
  });
  test('tipo, limites, forma de onda e gestos da gravação', () => {
    expect(kindFromMime('image/jpeg')).toBe('foto');
    expect(kindFromMime('video/mp4')).toBe('video');
    expect(kindFromMime('application/pdf', 'a.pdf')).toBe('ficheiro');
    expect(kindFromMime('', 'IMG.JPG')).toBe('foto');
    expect(validateJob({ tam: 0, kind: 'foto' })).toBeTruthy();
    expect(validateJob({ tam: 200 * 1024 * 1024, kind: 'ficheiro' })).toBeTruthy();
    expect(validateJob({ tam: 10, kind: 'voz', dur: 20 * 60 })).toBeTruthy();
    expect(validateJob({ tam: 10, kind: 'voz', dur: 20 })).toBeNull();
    expect(waveform([0, 0.5, 1, 0.25], 4)).toEqual([0, 8, 15, 4]);
    expect(waveform([], 3)).toEqual([0, 0, 0]);
    expect(levelFromDb(-60)).toBe(0); expect(levelFromDb(0)).toBe(1); expect(levelFromDb(undefined)).toBe(0);
    expect(recordGesture(-100, -5)).toBe('cancelar');
    expect(recordGesture(-5, -100)).toBe('trancar');
    expect(recordGesture(-30, -20)).toBe('gravar');
  });
  test('Conversa Perto: passa para perto só depois da tolerância e com a pessoa perto; volta com a rede', () => {
    let s = { online: true, since: 0, via: 'internet' as const } as ReturnType<typeof nextLink>;
    s = nextLink(s, false, true, 1000);
    expect(s.via).toBe('internet');
    s = nextLink(s, false, true, 5000);
    expect(s.via).toBe('internet');
    s = nextLink(s, false, true, 9500);
    expect(s.via).toBe('perto');
    s = nextLink(s, false, false, 9600);
    expect(s.via).toBe('internet');
    s = nextLink(s, false, true, 9700);
    expect(s.via).toBe('perto');
    s = nextLink(s, true, true, 9800);
    expect(s.via).toBe('internet');
  });
});
