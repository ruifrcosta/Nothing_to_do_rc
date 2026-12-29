// Conversas: cifra dos anexos por blocos (lógica pura, testável).
//
// Cada anexo (fotografia, vídeo, nota de voz, ficheiro, miniatura) tem uma chave aleatória própria de 32 bytes.
// O ficheiro é cifrado no telefone em blocos de 64 KiB com XSalsa20 e Poly1305 (nacl.secretbox), sobe já
// cifrado para o armazenamento e a chave segue dentro da mensagem cifrada ponta a ponta.
//
// Formato: "NCM1" (4 bytes) || prefixo aleatório (16 bytes) || bloco 0 || bloco 1 || ...
//   nonce do bloco i = prefixo (16) || i (4 bytes) || 1 se for o último, 0 nos outros (4 bytes)
// Como a libsodium secretstream: cada bloco é autenticado; a ordem (contador) e o fim (marca do último
// bloco) estão no nonce, por isso trocar, repetir, tirar ou cortar blocos faz falhar a abertura.
import nacl from 'tweetnacl';
import { concatBytes, u32 } from './kdf';

export const MEDIA_MAGIC = Uint8Array.of(0x4e, 0x43, 0x4d, 0x31); // NCM1
export const MEDIA_CHUNK = 64 * 1024;
export const MEDIA_HEADER = 20;
const OVERHEAD = nacl.secretbox.overheadLength;
export const CIPHER_CHUNK = MEDIA_CHUNK + OVERHEAD;

function nonceFor(prefix: Uint8Array, i: number, final: boolean): Uint8Array {
  return concatBytes(prefix, u32(i), u32(final ? 1 : 0));
}

/** Tamanho cifrado de um ficheiro com o tamanho dado. */
export function cipherSize(plainSize: number): number {
  const chunks = Math.max(1, Math.ceil(plainSize / MEDIA_CHUNK));
  return MEDIA_HEADER + plainSize + chunks * OVERHEAD;
}

export type Encryptor = { key: Uint8Array; header: Uint8Array; push(chunk: Uint8Array, final: boolean): Uint8Array; done: () => boolean };

export function createEncryptor(key: Uint8Array = nacl.randomBytes(32), prefix: Uint8Array = nacl.randomBytes(16)): Encryptor {
  if (key.length !== 32 || prefix.length !== 16) throw new Error('chave ou prefixo inválido');
  let i = 0;
  let finished = false;
  return {
    key,
    header: concatBytes(MEDIA_MAGIC, prefix),
    push(chunk, final) {
      if (finished) throw new Error('cifra já terminada');
      if (chunk.length > MEDIA_CHUNK) throw new Error('bloco grande demais');
      if (!final && chunk.length !== MEDIA_CHUNK) throw new Error('só o último bloco pode ser mais pequeno');
      const out = nacl.secretbox(chunk, nonceFor(prefix, i, final), key);
      i += 1;
      if (final) finished = true;
      if (i > 0xffffffff) throw new Error('ficheiro grande demais');
      return out;
    },
    done: () => finished,
  };
}

export type Decryptor = { push(chunk: Uint8Array, final: boolean): Uint8Array | null; done: () => boolean };

export function createDecryptor(key: Uint8Array, header: Uint8Array): Decryptor | null {
  if (key.length !== 32 || header.length !== MEDIA_HEADER) return null;
  for (let j = 0; j < 4; j++) if (header[j] !== MEDIA_MAGIC[j]) return null;
  const prefix = header.slice(4, 20);
  let i = 0;
  let finished = false;
  return {
    push(chunk, final) {
      if (finished) return null;
      const out = nacl.secretbox.open(chunk, nonceFor(prefix, i, final), key);
      if (!out) return null;
      i += 1;
      if (final) finished = true;
      return out;
    },
    done: () => finished,
  };
}

/** Cifra um ficheiro inteiro em memória (miniaturas, notas de voz, ficheiros pequenos). */
export function encryptBytes(plain: Uint8Array, key?: Uint8Array): { data: Uint8Array; key: Uint8Array } {
  const enc = createEncryptor(key);
  const parts: Uint8Array[] = [enc.header];
  const total = Math.max(1, Math.ceil(plain.length / MEDIA_CHUNK));
  for (let i = 0; i < total; i++) parts.push(enc.push(plain.subarray(i * MEDIA_CHUNK, Math.min(plain.length, (i + 1) * MEDIA_CHUNK)), i === total - 1));
  return { data: concatBytes(...parts), key: enc.key };
}

/** Decifra um ficheiro inteiro em memória. Null se a chave estiver errada ou o ficheiro tiver sido alterado ou cortado. */
export function decryptBytes(data: Uint8Array, key: Uint8Array): Uint8Array | null {
  if (data.length < MEDIA_HEADER + OVERHEAD) return null;
  const dec = createDecryptor(key, data.subarray(0, MEDIA_HEADER));
  if (!dec) return null;
  const parts: Uint8Array[] = [];
  let o = MEDIA_HEADER;
  while (o < data.length) {
    const end = Math.min(data.length, o + CIPHER_CHUNK);
    const final = end === data.length;
    const p = dec.push(data.subarray(o, end), final);
    if (!p) return null;
    parts.push(p);
    o = end;
  }
  return dec.done() ? concatBytes(...parts) : null;
}

/** Posições dos blocos cifrados num ficheiro com o tamanho cifrado dado (para decifrar aos pedaços). */
export function cipherChunks(cipherLength: number): { start: number; length: number; final: boolean }[] {
  const out: { start: number; length: number; final: boolean }[] = [];
  for (let o = MEDIA_HEADER; o < cipherLength; o += CIPHER_CHUNK) {
    const length = Math.min(CIPHER_CHUNK, cipherLength - o);
    out.push({ start: o, length, final: o + length >= cipherLength });
  }
  return out;
}
