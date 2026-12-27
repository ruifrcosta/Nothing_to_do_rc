/// <reference types="jest" />
import { randomBytes as nodeRandom } from 'crypto';

jest.mock('@nothing/app-chat/backend', () => ({ serverCaps: jest.fn(async () => ({ e2e: false })) }));
jest.mock('@nothing/app-chat/keys', () => ({
  ensureIdentity: jest.fn(async () => null), initRandom: jest.fn(() => true), loadIdentity: jest.fn(async () => null), syncIdentity: jest.fn(async () => {}),
}));

import { acceptKey, generateKeyPair, hasSecureRandom, sealMessage, setRandomSource, toBase64 } from '@nothing/app-chat/crypto';
import { duplicateIds, prepareE2E, readMessage } from '@nothing/app-chat/e2e';

const conv = 'c1';
const ana = generateKeyPair();
const beto = generateKeyPair();
const idOf = (userId: string, k: typeof ana) => ({ userId, keys: k, publicKey: toBase64(k.publicKey), protectedAtRest: true });

describe('Conversas: leitura das mensagens', () => {
  test('mensagens antigas sem cifra aparecem marcadas como texto simples', () => {
    expect(readMessage({ id: 'm0', body: 'olá', e2e: null, conversation_id: conv, sender_id: 'ana' }, idOf('beto', beto), {})).toEqual({ kind: 'plain', text: 'olá' });
  });

  test('mensagem cifrada: texto, chave do remetente e estado da chave', () => {
    const e2e = sealMessage({ text: 'cifrada', conversationId: conv, senderId: 'ana', sender: ana, recipients: [{ userId: 'beto', publicKey: toBase64(beto.publicKey) }] });
    const m = { id: 'm1', body: '', e2e, conversation_id: conv, sender_id: 'ana' };
    const first = readMessage(m, idOf('beto', beto), {});
    expect(first).toMatchObject({ kind: 'e2e', text: 'cifrada', check: 'new' });
    const pins = { ana: acceptKey(undefined, toBase64(generateKeyPair().publicKey)) };
    expect(readMessage(m, idOf('beto', beto), pins)).toMatchObject({ kind: 'e2e', check: 'changed' });
    expect(readMessage({ ...m, id: 'm2' }, null, {})).toMatchObject({ kind: 'fail', reason: 'no-key' });
  });

  test('mensagem alterada não mostra texto', () => {
    const e2e = sealMessage({ text: 'x', conversationId: conv, senderId: 'ana', sender: ana, recipients: [{ userId: 'beto', publicKey: toBase64(beto.publicKey) }] });
    const r = readMessage({ id: 'm3', body: '', e2e, conversation_id: 'outra', sender_id: 'ana' }, idOf('beto', beto), {});
    expect(r).toMatchObject({ kind: 'fail', reason: 'mismatch' });
  });

  test('esconde o mesmo envelope repetido', () => {
    expect([...duplicateIds([{ id: 'a', innerId: 'x' }, { id: 'b', innerId: 'y' }, { id: 'c', innerId: 'x' }, { id: 'd' }])]).toEqual(['c']);
  });

  test('sem a migração 006 no servidor, a cifra fica desligada', async () => {
    await expect(prepareE2E('ana')).resolves.toMatchObject({ status: 'off-server' });
  });

  test('gerador aleatório externo (como o SecureRandom do Android)', () => {
    let calls = 0;
    setRandomSource((n) => { calls++; return new Uint8Array(nodeRandom(n)); });
    expect(hasSecureRandom()).toBe(true);
    generateKeyPair();
    expect(calls).toBeGreaterThan(0);
    setRandomSource(() => new Uint8Array(0));
    expect(hasSecureRandom()).toBe(false);
    setRandomSource((n) => new Uint8Array(nodeRandom(n)));
  });
});
