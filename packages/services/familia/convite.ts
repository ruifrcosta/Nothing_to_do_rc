// Família: convites por código QR ou ligação (lógica pura, testada em __tests__/familia-convite.test.ts).
//
// O convite leva a família, um segredo de 16 bytes, o papel proposto, os nomes (família e organizador), a validade e
// a chave pública do organizador. O servidor só guarda o SHA-512 do segredo (sha512Hex) e aceita-o uma vez, dentro do
// prazo. A chave do organizador viaja no próprio código (mostrado lado a lado ou enviado pela pessoa), por isso quem
// entra fixa a chave certa mesmo que o servidor tentasse trocá-la; depois comparam o código de verificação.
import nacl from 'tweetnacl';
import { fromBase64Url, sha512Hex, toBase64Url, utf8Decode, utf8Encode } from './cripto';
import { PAPEIS, type Papel } from './tipos';

export const VALIDADE_PADRAO_MS = 48 * 3600_000;
export const VALIDADE_MAX_MS = 7 * 86400_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CHAVE = /^[A-Za-z0-9+/]{43}=$/;

export type Convite = {
  v: 1;
  /** Família (uuid). */
  f: string;
  /** Segredo (16 bytes, Base64 para ligações). */
  t: string;
  /** Papel proposto a quem entra (nunca organizador). */
  r: Exclude<Papel, 'organizador'>;
  /** Nome da família e de quem convida, até 40 caracteres. */
  n: string;
  o: string;
  /** Chave pública do organizador (X25519, Base64) e a sua conta. */
  k: string;
  u: string;
  /** Válido até (ms). */
  e: number;
};

const corta = (s: unknown) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);

export function criarConvite(i: { familia: string; papel: Exclude<Papel, 'organizador'>; nomeFamilia: string; nomeOrganizador: string; chave: string; userId: string; validadeMs?: number; agora?: number; segredo?: Uint8Array }): Convite {
  if (!UUID.test(i.familia)) throw new Error('família inválida');
  if (!CHAVE.test(i.chave)) throw new Error('chave inválida');
  const validade = Math.min(Math.max(i.validadeMs ?? VALIDADE_PADRAO_MS, 10 * 60_000), VALIDADE_MAX_MS);
  const segredo = i.segredo ?? nacl.randomBytes(16);
  if (segredo.length !== 16) throw new Error('segredo inválido');
  return { v: 1, f: i.familia, t: toBase64Url(segredo), r: i.papel, n: corta(i.nomeFamilia) || 'Família', o: corta(i.nomeOrganizador) || 'Organizador', k: i.chave, u: i.userId, e: (i.agora ?? Date.now()) + validade };
}

/** Resumo que o servidor guarda. */
export const resumoSegredo = (c: Pick<Convite, 't'>) => sha512Hex(c.t);

/** Código curto (Base64 para ligações) com o convite inteiro. */
export const codificar = (c: Convite) => toBase64Url(utf8Encode(JSON.stringify(c)));

/** Ligação que abre a app Família no ecrã de entrada (nothingapp://m/family/join?p=...). Serve também no QR. */
export const ligacao = (c: Convite) => `nothingapp://m/family/join?p=${encodeURIComponent(JSON.stringify({ c: codificar(c) }))}`;

export type Leitura = { ok: true; convite: Convite } | { ok: false; erro: string };

/** Lê um código, uma ligação completa ou o texto colado pela pessoa. Confere o formato e o prazo. */
export function lerConvite(entrada: unknown, agora = Date.now()): Leitura {
  let s = String(entrada ?? '').trim();
  if (!s) return { ok: false, erro: 'Cole a ligação ou leia o código QR do convite.' };
  const m = /[?&]p=([^&\s]+)/.exec(s);
  if (m) {
    try { const p = JSON.parse(decodeURIComponent(m[1])); s = String(p?.c ?? ''); } catch { return { ok: false, erro: 'A ligação do convite está incompleta.' }; }
  }
  const b = fromBase64Url(s);
  const txt = b ? utf8Decode(b) : null;
  let o: any = null;
  try { o = txt ? JSON.parse(txt) : null; } catch { o = null; }
  if (!o || o.v !== 1) return { ok: false, erro: 'Isto não parece um convite da Família.' };
  if (!UUID.test(String(o.f)) || !CHAVE.test(String(o.k)) || typeof o.u !== 'string' || !o.u) return { ok: false, erro: 'O convite está danificado. Peça um novo.' };
  const seg = fromBase64Url(o.t);
  if (!seg || seg.length !== 16) return { ok: false, erro: 'O convite está danificado. Peça um novo.' };
  if (!PAPEIS.includes(o.r) || o.r === 'organizador') return { ok: false, erro: 'O convite tem um papel desconhecido. Peça um novo.' };
  if (!Number.isFinite(o.e)) return { ok: false, erro: 'O convite está danificado. Peça um novo.' };
  if (o.e <= agora) return { ok: false, erro: 'Este convite expirou. Peça um novo a quem o enviou.' };
  if (o.e - agora > VALIDADE_MAX_MS + 60_000) return { ok: false, erro: 'O convite tem uma validade estranha. Peça um novo.' };
  return { ok: true, convite: { v: 1, f: o.f, t: o.t, r: o.r, n: corta(o.n) || 'Família', o: corta(o.o) || 'Organizador', k: o.k, u: o.u, e: o.e } };
}

/** O que a pessoa vê antes de aceitar entrar. */
export function resumoConvite(c: Convite): string {
  const papel = c.r === 'crianca' ? 'criança' : 'adulto';
  return `${c.o} convida-o para a família "${c.n}" como ${papel}. Ao entrar, nada é partilhado: escolhe depois, função a função, o que quer partilhar.`;
}
