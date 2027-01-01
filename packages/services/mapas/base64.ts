// Base64 de bytes, sem dependências (os mosaicos guardados passam para a página do mapa assim).
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesParaBase64(b: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < b.length; i += 3) {
    const n = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
    out += A[(n >> 18) & 63] + A[(n >> 12) & 63] + A[(n >> 6) & 63] + A[n & 63];
  }
  const r = b.length - i;
  if (r === 1) { const n = b[i] << 16; out += `${A[(n >> 18) & 63]}${A[(n >> 12) & 63]}==`; }
  else if (r === 2) { const n = (b[i] << 16) | (b[i + 1] << 8); out += `${A[(n >> 18) & 63]}${A[(n >> 12) & 63]}${A[(n >> 6) & 63]}=`; }
  return out;
}
