/// <reference types="jest" />
import { generateKeyPair, toBase64, type KeyPair } from '@nothing/app-chat/crypto';
import {
  GROUP_MAX_SKIP, RESHARE_EVERY, decodeGroupEnvelope, groupDecrypt, groupEncrypt, needsRotation, newChain, type OwnChain, type PeerChain,
} from '@nothing/app-chat/senderkeys';

const CID = 'conv-1';
type P = { id: string; k: KeyPair };
const mk = (id: string): P => ({ id, k: generateKeyPair() });

function setup() {
  const a = mk('ana'); const b = mk('beto'); const c = mk('carla');
  let chain: OwnChain = newChain(1000);
  const peers: Record<string, PeerChain | null> = { beto: null, carla: null };
  const send = (text: string, members: P[] = [b, c]) => {
    const r = groupEncrypt({ chain, text, conversationId: CID, senderId: a.id, me: a.k, recipients: members.map((m) => ({ userId: m.id, publicKey: toBase64(m.k.publicKey) })) });
    chain = r.chain;
    return r.envelope;
  };
  const recv = (who: P, env: string) => {
    const r = groupDecrypt({ raw: env, chain: peers[who.id], myUserId: who.id, me: who.k, conversationId: CID, senderId: a.id, expectedSenderKey: toBase64(a.k.publicKey) });
    if (r.ok) peers[who.id] = r.chain;
    return r;
  };
  return { a, b, c, send, recv, peers, get chain() { return chain; }, set chain(v) { chain = v; } };
}

describe('Grupos: chaves de remetente', () => {
  test('a cadeia vai só na primeira mensagem para cada membro, e todos lêem', () => {
    const g = setup();
    const e1 = g.send('olá a todos');
    expect(Object.keys(decodeGroupEnvelope(e1)!.d!).sort()).toEqual(['beto', 'carla']);
    const e2 = g.send('segunda');
    expect(decodeGroupEnvelope(e2)!.d).toBeUndefined();
    for (const p of [g.b, g.c]) {
      expect(g.recv(p, e1)).toMatchObject({ ok: true, text: 'olá a todos' });
      expect(g.recv(p, e2)).toMatchObject({ ok: true, text: 'segunda' });
    }
  });
  test('fora de ordem e repetições', () => {
    const g = setup();
    const envs = ['m0', 'm1', 'm2', 'm3', 'm4'].map((t) => g.send(t));
    expect(g.recv(g.b, envs[0]).ok).toBe(true);
    for (const i of [4, 2, 1, 3]) expect(g.recv(g.b, envs[i])).toMatchObject({ ok: true, text: `m${i}` });
    expect(g.recv(g.b, envs[2])).toMatchObject({ ok: false, reason: 'too-old' });
  });
  test('sem a mensagem com a cadeia não lê (e diz porquê)', () => {
    const g = setup();
    g.send('primeira');
    const e2 = g.send('segunda');
    expect(g.recv(g.b, e2)).toMatchObject({ ok: false, reason: 'no-chain' });
  });
  test('um membro não consegue fazer-se passar por quem enviou (assinatura)', () => {
    const g = setup();
    const e1 = g.send('verdadeira');
    expect(g.recv(g.b, e1).ok).toBe(true);
    // Beto tem a cadeia (ck) mas não a chave de assinatura: troca o texto cifrado de uma mensagem.
    const o = JSON.parse(g.send('original').slice(5));
    const c = Buffer.from(o.c, 'base64'); c[0] ^= 1;
    expect(g.recv(g.c, 'e2g1:' + JSON.stringify({ ...o, c: c.toString('base64') }))).toMatchObject({ ok: false });
  });
  test('distribuição de outra chave de identidade é recusada', () => {
    const g = setup();
    const e1 = g.send('x');
    const r = groupDecrypt({ raw: e1, chain: null, myUserId: 'beto', me: g.b.k, conversationId: CID, senderId: 'ana', expectedSenderKey: toBase64(generateKeyPair().publicKey) });
    expect(r).toMatchObject({ ok: false, reason: 'mismatch' });
  });
  test('envelope de outra conversa ou de outro remetente não abre', () => {
    const g = setup();
    const e1 = g.send('x');
    expect(groupDecrypt({ raw: e1, chain: null, myUserId: 'beto', me: g.b.k, conversationId: 'outra', senderId: 'ana' }).ok).toBe(false);
    expect(groupDecrypt({ raw: e1, chain: null, myUserId: 'beto', me: g.b.k, conversationId: CID, senderId: 'carla' }).ok).toBe(false);
  });
  test('saltar demasiadas mensagens é recusado', () => {
    const g = setup();
    g.recv(g.b, g.send('primeira'));
    g.chain = { ...g.chain, n: g.chain.n + GROUP_MAX_SKIP + 5 };
    // A cadeia avançou sem as chaves: a mensagem fica longe demais.
    expect(g.recv(g.b, g.send('longe')).ok).toBe(false);
  });
  test('rotação quando alguém sai; quem saiu não lê a cadeia nova', () => {
    const g = setup();
    g.recv(g.b, g.send('antes'));
    g.recv(g.c, g.send('antes 2'));
    expect(needsRotation(g.chain, ['beto'], 2000)).toBe(true);
    expect(needsRotation(g.chain, ['beto', 'carla'], 2000)).toBe(false);
    g.chain = newChain(3000);
    const after = g.send('depois', [g.b]);
    expect(g.recv(g.b, after)).toMatchObject({ ok: true, text: 'depois' });
    expect(g.recv(g.c, after)).toMatchObject({ ok: false, reason: 'no-chain' });
  });
  test('rotação por tempo e partilha periódica para todos', () => {
    const g = setup();
    expect(needsRotation(null, [], 0)).toBe(true);
    expect(needsRotation(g.chain, ['beto', 'carla'], 1000 + 8 * 86400_000)).toBe(true);
    for (let i = 0; i < RESHARE_EVERY; i++) g.send(`m${i}`);
    const env = decodeGroupEnvelope(g.send('partilha'))!;
    expect(env.n).toBe(RESHARE_EVERY);
    expect(Object.keys(env.d ?? {})).toHaveLength(2);
  });
});
