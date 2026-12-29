/// <reference types="jest" />
// Integração: escolha do esquema, sessões guardadas e cópia local, com o servidor simulado.
import { generateKeyPair, toBase64, type KeyPair } from '@nothing/app-chat/crypto';

const mockServer = {
  bundles: new Map<string, any>(),
  opks: new Map<string, { id: number; pub: string }[]>(),
  keys: new Map<string, string>(),
  prekeys: true,
};
let mockCaller = '';

jest.mock('@nothing/app-chat/backend', () => ({
  serverCaps: async () => ({ e2e: true, prekeys: mockServer.prekeys, media: false, estados: false }),
}));
jest.mock('@nothing/services/neon', () => ({
  ChatError: class extends Error {},
  api: jest.fn(),
  rpc: jest.fn(async (name: string, args: any) => {
    if (name === 'prekey_count') return mockServer.opks.get(mockCaller)?.length ?? 0;
    if (name === 'publish_prekeys') {
      mockServer.bundles.set(mockCaller, { sign_key: args.p_sign_key, spk_id: args.p_spk_id, spk: args.p_spk, spk_sig: args.p_spk_sig });
      mockServer.opks.set(mockCaller, [...(mockServer.opks.get(mockCaller) ?? []), ...args.p_opks]);
      return mockServer.opks.get(mockCaller)!.length;
    }
    if (name === 'claim_prekey_bundle') {
      const b = mockServer.bundles.get(args.p_user);
      if (!b) return [];
      const list = mockServer.opks.get(args.p_user) ?? [];
      const o = list.shift();
      return [{ identity_key: mockServer.keys.get(args.p_user), ...b, opk_id: o?.id ?? null, opk: o?.pub ?? null }];
    }
    if (name === 'has_prekeys') return (args.p_users as string[]).filter((u) => mockServer.bundles.has(u));
    throw new Error(`rpc ${name}`);
  }),
}));

import { ensurePrekeys, openIncoming, rememberSent, sealOutgoing, readCached, plainFor, clearPlainMemory } from '@nothing/app-chat/sessoes';
import type { Identity } from '@nothing/app-chat/keys';

const ident = (userId: string, keys: KeyPair): Identity => ({ userId, keys, publicKey: toBase64(keys.publicKey), protectedAtRest: false });
let seq = 0;
const msg = (cid: string, from: string, env: string, clientId?: string) => ({
  id: `m${++seq}`, conversation_id: cid, sender_id: from, body: '', client_id: clientId ?? null, created_at: new Date().toISOString(), edited_at: null, deleted_at: null, e2e: env,
});

describe('Conversas: sessões e esquemas', () => {
  const A = ident('ana', generateKeyPair());
  const B = ident('beto', generateKeyPair());
  const C = ident('carla', generateKeyPair());
  beforeAll(async () => {
    for (const p of [A, B, C]) mockServer.keys.set(p.userId, p.publicKey);
    for (const p of [B, C, A]) { mockCaller = p.userId; await ensurePrekeys(p, true); }
  });

  test('conversa a dois: e2e2 nos dois sentidos, e a cópia local evita decifrar duas vezes', async () => {
    const r1 = await sealOutgoing({ id: A, conversationId: 'c1', isGroup: false, recipients: [{ userId: 'beto', publicKey: B.publicKey }], text: 'olá', content: { k: 'texto', t: 'olá' }, innerId: 'i1', sentAt: Date.now() });
    expect(r1.scheme).toBe('e2e2');
    await rememberSent('ana', 'c1', 'k1', { i: 'i1', t: 'olá', ts: Date.now(), from: 'ana', s: 'e2e2' });
    const m1 = msg('c1', 'ana', r1.envelope, 'k1');
    const got = await openIncoming(m1 as any, B, {});
    expect(got).toMatchObject({ kind: 'e2e', text: 'olá', scheme: 'e2e2', innerId: 'i1' });
    // Segunda leitura vem da cópia local (a chave da mensagem já foi apagada).
    expect(await openIncoming(m1 as any, B, {})).toMatchObject({ kind: 'e2e', text: 'olá' });
    // Quem enviou lê a sua mensagem pela cópia local (client_id).
    expect(readCached(m1 as any, await plainFor('ana', 'c1'), 'ana', {}, A.publicKey)).toMatchObject({ kind: 'e2e', text: 'olá' });
    const r2 = await sealOutgoing({ id: B, conversationId: 'c1', isGroup: false, recipients: [{ userId: 'ana', publicKey: A.publicKey }], text: 'tudo bem', content: { k: 'reacao', alvo: 'i1', e: '👍' }, innerId: 'i2', sentAt: Date.now() });
    expect(r2.scheme).toBe('e2e2');
    const back = await openIncoming(msg('c1', 'beto', r2.envelope) as any, A, {});
    expect(back).toMatchObject({ kind: 'e2e', content: { k: 'reacao', alvo: 'i1', e: '👍' } });
  });

  test('sem a cópia local em memória, lê do armazenamento cifrado', async () => {
    clearPlainMemory();
    const c = await plainFor('beto', 'c1');
    expect(Object.values(c).some((p) => p.t === 'olá')).toBe(true);
  });

  test('chave fixada diferente da do pacote: recusa (possível troca de chave pelo servidor)', async () => {
    const other = generateKeyPair();
    await expect(sealOutgoing({ id: A, conversationId: 'c9', isGroup: false, recipients: [{ userId: 'carla', publicKey: toBase64(other.publicKey) }], text: 'x', innerId: 'i9', sentAt: Date.now() })).rejects.toThrow('key-changed');
  });

  test('grupo: e2g1 quando todos têm pré-chaves; senão, e2e1', async () => {
    const recipients = [{ userId: 'beto', publicKey: B.publicKey }, { userId: 'carla', publicKey: C.publicKey }];
    const g = await sealOutgoing({ id: A, conversationId: 'g1', isGroup: true, recipients, text: 'grupo', innerId: 'g-1', sentAt: Date.now() });
    expect(g.scheme).toBe('e2g1');
    expect(await openIncoming(msg('g1', 'ana', g.envelope) as any, B, { ana: { key: A.publicKey, verified: false, known: [] } })).toMatchObject({ kind: 'e2e', text: 'grupo', scheme: 'e2g1' });
    expect(await openIncoming(msg('g1', 'ana', g.envelope) as any, C, {})).toMatchObject({ kind: 'e2e', text: 'grupo' });
    const D = ident('dina', generateKeyPair());
    const g2 = await sealOutgoing({ id: A, conversationId: 'g2', isGroup: true, recipients: [...recipients, { userId: 'dina', publicKey: D.publicKey }], text: 'misto', innerId: 'g-2', sentAt: Date.now() });
    expect(g2.scheme).toBe('e2e1');
    expect(await openIncoming(msg('g2', 'ana', g2.envelope) as any, D, {})).toMatchObject({ kind: 'e2e', text: 'misto', scheme: 'e2e1' });
  });

  test('servidor sem a migração 008: volta ao e2e1', async () => {
    mockServer.prekeys = false;
    const r = await sealOutgoing({ id: A, conversationId: 'c2', isGroup: false, recipients: [{ userId: 'beto', publicKey: B.publicKey }], text: 'reserva', innerId: 'r1', sentAt: Date.now() });
    expect(r.scheme).toBe('e2e1');
    expect(await openIncoming(msg('c2', 'ana', r.envelope) as any, B, {})).toMatchObject({ kind: 'e2e', text: 'reserva', scheme: 'e2e1' });
    mockServer.prekeys = true;
  });

  test('mensagem própria de outro telefone não abre (catraca) e diz porquê', async () => {
    const r = await sealOutgoing({ id: A, conversationId: 'c1', isGroup: false, recipients: [{ userId: 'beto', publicKey: B.publicKey }], text: 'x', innerId: 'i7', sentAt: Date.now() });
    expect(await openIncoming(msg('c1', 'ana', r.envelope) as any, A, {})).toMatchObject({ kind: 'fail', reason: 'own-elsewhere' });
  });
});
