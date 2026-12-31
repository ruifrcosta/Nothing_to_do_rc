// Família: chave de identidade da Família, gerador aleatório seguro e chave da cópia local.
//
// Par X25519 próprio da Família (o mesmo tipo de chave e o mesmo formato das Conversas, { pk, sk } em Base64), no
// cofre do NOTHING (Android Keystore). É próprio, e não o das Conversas, porque a app autónoma Família é outra
// instalação: com uma chave partilhada, as duas apps no mesmo telefone trocariam a chave pública uma da outra.
// A chave pública vai para family_members.public_key (migração 012). Sem cofre (pré-visualização web ou versão
// antiga), fica no armazenamento da app e a app avisa.
import nacl from 'tweetnacl';
import { load, save } from '@nothing/core/storage';
import { vaultAvailable, vaultGet, vaultSet } from '@nothing/core/security';
import { PontoNearby } from '@nothing/native/nearby';
import { fromBase64, toBase64, type ParChaves } from './cripto';

let aleatorio: boolean | null = null;

/** Liga o gerador seguro: crypto.getRandomValues ou o SecureRandom do Android. Nunca Math.random. */
export function prepararAleatorio(): boolean {
  if (aleatorio) return true;
  const temos = () => { try { return nacl.randomBytes(1).length === 1; } catch { return false; } };
  if (temos()) return (aleatorio = true);
  const nativo = PontoNearby;
  if (nativo && typeof nativo.randomBytes === 'function') {
    nacl.setPRNG((x: Uint8Array, n: number) => {
      const b = fromBase64(nativo.randomBytes(n));
      if (!b || b.length !== n) throw new Error('gerador nativo falhou');
      x.set(b);
    });
    return (aleatorio = temos());
  }
  return (aleatorio = false);
}

export type Identidade = { userId: string; chaves: ParChaves; publica: string; protegida: boolean };

const cofre = (u: string) => `familia_id:${u}`;
const simples = (u: string) => `familia:id:${u}`;
const cache = new Map<string, Identidade>();

function ler(raw: string | null): ParChaves | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    const pk = fromBase64(o?.pk); const sk = fromBase64(o?.sk);
    if (!pk || !sk || pk.length !== 32 || sk.length !== 32) return null;
    // Confere que a pública corresponde à privada.
    if (toBase64(nacl.scalarMult.base(sk)) !== toBase64(pk)) return null;
    return { publicKey: pk, secretKey: sk };
  } catch { return null; }
}

/** Identidade da Família desta conta neste telefone: lê ou cria. */
export async function identidade(userId: string): Promise<Identidade | null> {
  const c = cache.get(userId);
  if (c) return c;
  let protegida = false;
  let par: ParChaves | null = null;
  if (vaultAvailable()) { par = ler(await vaultGet(cofre(userId))); protegida = !!par; }
  if (!par) par = ler(await load<string>(simples(userId), ''));
  if (!par) {
    if (!prepararAleatorio()) return null;
    const k = nacl.box.keyPair();
    par = { publicKey: k.publicKey, secretKey: k.secretKey };
    const raw = JSON.stringify({ pk: toBase64(par.publicKey), sk: toBase64(par.secretKey) });
    protegida = vaultAvailable() && (await vaultSet(cofre(userId), raw));
    if (!protegida) await save(simples(userId), raw);
  }
  const id: Identidade = { userId, chaves: par, publica: toBase64(par.publicKey), protegida };
  cache.set(userId, id);
  return id;
}

let local: Uint8Array | null = null;
let localProtegida = false;

/** Chave de 32 bytes que cifra a cópia local da Família (dados recebidos e cadeias). */
export async function chaveLocal(): Promise<{ chave: Uint8Array; protegida: boolean } | null> {
  if (local) return { chave: local, protegida: localProtegida };
  const nome = 'familia_local';
  let raw: string | null = vaultAvailable() ? await vaultGet(nome) : null;
  localProtegida = !!raw;
  if (!raw) raw = await load<string>('familia:local', '') || null;
  let k = raw ? fromBase64(raw) : null;
  if (!k || k.length !== 32) {
    if (!prepararAleatorio()) return null;
    k = nacl.randomBytes(32);
    const b = toBase64(k);
    localProtegida = vaultAvailable() && (await vaultSet(nome, b));
    if (!localProtegida) await save('familia:local', b);
  }
  local = k;
  return { chave: k, protegida: localProtegida };
}
