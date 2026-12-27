/// <reference types="jest" />
import { generateKeyPair, toBase64, utf8Encode } from '@nothing/app-chat/crypto';
import {
  FRAME_MAX_BYTES, decodeFrame, encodeFrame, helloFrame, messageFrame, nearbyPermissions, readMessageFrame, reducePeers, type Peer,
} from '@nothing/app-chat/nearbyProto';

const pub = (k: { publicKey: Uint8Array }) => toBase64(k.publicKey);

describe('Perto de mim: tramas', () => {
  const a = generateKeyPair();
  const b = generateKeyPair();

  test('apresentação vai e volta, com nome limitado', () => {
    const f = helloFrame(a, '  Ana  ', 'user-1');
    expect(decodeFrame(encodeFrame(f))).toEqual({ v: 1, t: 'ola', k: pub(a), n: 'Ana', u: 'user-1' });
    expect(helloFrame(a, '').n).toBe('Pessoa NOTHING');
    expect(helloFrame(a, 'x'.repeat(80)).n).toHaveLength(40);
    expect(helloFrame(a, 'Ana', null)).not.toHaveProperty('u');
  });

  test('mensagem cifrada vai e volta e confirma a recepção', () => {
    const f = messageFrame('Olá do lado 😀', pub(b), a, 42);
    const wire = encodeFrame(f);
    expect(Buffer.from(wire, 'base64').toString('utf8')).not.toContain('Olá do lado');
    const got = decodeFrame(wire);
    expect(got?.t).toBe('msg');
    const seen = new Set<string>();
    const m = readMessageFrame(got as any, pub(a), b, seen);
    expect(m).toEqual({ id: f.i, text: 'Olá do lado 😀', sentAt: 42 });
    expect(decodeFrame(encodeFrame({ v: 1, t: 'rec', i: f.i }))).toEqual({ v: 1, t: 'rec', i: f.i });
  });

  test('repetição, chave errada, alteração e troca de identificador são recusadas', () => {
    const f = messageFrame('uma vez', pub(b), a);
    const seen = new Set<string>();
    expect(readMessageFrame(f, pub(a), b, seen)).not.toBeNull();
    expect(readMessageFrame(f, pub(a), b, seen)).toBeNull();
    const other = generateKeyPair();
    expect(readMessageFrame(messageFrame('x', pub(b), a), pub(other), b, new Set())).toBeNull();
    const g = messageFrame('y', pub(b), a);
    const c = Buffer.from(g.c, 'base64'); c[3] ^= 1;
    expect(readMessageFrame({ ...g, c: c.toString('base64') }, pub(a), b, new Set())).toBeNull();
    const h = messageFrame('z', pub(b), a);
    const k = messageFrame('w', pub(b), a);
    expect(readMessageFrame({ ...h, i: k.i }, pub(a), b, new Set())).toBeNull();
  });

  test('mensagens vazias não são cifradas', () => {
    expect(() => messageFrame('   ', pub(b), a)).toThrow();
  });

  test('tramas inválidas ou grandes demais', () => {
    const bad = (o: unknown) => toBase64(utf8Encode(JSON.stringify(o)));
    expect(decodeFrame('%%%')).toBeNull();
    expect(decodeFrame(123)).toBeNull();
    expect(decodeFrame(bad({ v: 2, t: 'adeus' }))).toBeNull();
    expect(decodeFrame(bad({ v: 1, t: 'outra' }))).toBeNull();
    expect(decodeFrame(bad({ v: 1, t: 'ola', k: 'curta', n: 'Ana' }))).toBeNull();
    expect(decodeFrame(bad({ v: 1, t: 'ola', k: pub(a), n: '' }))).toBeNull();
    expect(decodeFrame(bad({ v: 1, t: 'rec', i: 'abc' }))).toBeNull();
    expect(decodeFrame(bad({ v: 1, t: 'adeus' }))).toEqual({ v: 1, t: 'adeus' });
    expect(decodeFrame(toBase64(new Uint8Array(FRAME_MAX_BYTES + 3)))).toBeNull();
    expect(() => encodeFrame({ v: 1, t: 'ola', k: pub(a), n: 'x'.repeat(FRAME_MAX_BYTES) })).toThrow();
  });
});

describe('Perto de mim: autorizações por versão do Android', () => {
  test('13 ou superior, 12 e 11 ou inferior', () => {
    expect(nearbyPermissions(34)).toEqual(['android.permission.BLUETOOTH_SCAN', 'android.permission.BLUETOOTH_ADVERTISE', 'android.permission.BLUETOOTH_CONNECT', 'android.permission.NEARBY_WIFI_DEVICES']);
    expect(nearbyPermissions(31)).toContain('android.permission.ACCESS_FINE_LOCATION');
    expect(nearbyPermissions(31)).toContain('android.permission.BLUETOOTH_SCAN');
    expect(nearbyPermissions(29)).toEqual(['android.permission.ACCESS_FINE_LOCATION']);
  });
});

describe('Perto de mim: lista de pessoas', () => {
  test('encontrar, pedir, ligar, apresentar, desligar', () => {
    let p: Peer[] = [];
    p = reducePeers(p, { type: 'found', endpointId: 'e1', name: 'Beto' });
    p = reducePeers(p, { type: 'found', endpointId: 'e1', name: 'Beto' });
    expect(p).toHaveLength(1);
    p = reducePeers(p, { type: 'request', endpointId: 'e1', name: 'Beto', digits: '1234', incoming: true });
    expect(p[0]).toMatchObject({ phase: 'incoming', digits: '1234' });
    p = reducePeers(p, { type: 'connected', endpointId: 'e1' });
    expect(p[0].phase).toBe('connected');
    p = reducePeers(p, { type: 'lost', endpointId: 'e1' });
    expect(p).toHaveLength(1);
    const k1 = toBase64(generateKeyPair().publicKey);
    const k2 = toBase64(generateKeyPair().publicKey);
    p = reducePeers(p, { type: 'hello', endpointId: 'e1', key: k1, name: 'Beto', userId: 'u2' });
    expect(p[0]).toMatchObject({ key: k1, userId: 'u2' });
    // Uma segunda apresentação com outra chave é ignorada.
    p = reducePeers(p, { type: 'hello', endpointId: 'e1', key: k2, name: 'Falso' });
    expect(p[0]).toMatchObject({ key: k1, name: 'Beto' });
    p = reducePeers(p, { type: 'disconnected', endpointId: 'e1' });
    expect(p).toEqual([]);
  });
  test('pedido de quem não estava na lista e recusa', () => {
    let p = reducePeers([], { type: 'request', endpointId: 'e9', name: 'Caio', digits: '9999', incoming: false });
    expect(p[0]).toMatchObject({ endpointId: 'e9', phase: 'asking' });
    p = reducePeers(p, { type: 'rejected', endpointId: 'e9' });
    expect(p).toEqual([]);
    expect(reducePeers([], { type: 'lost', endpointId: 'x' })).toEqual([]);
    expect(reducePeers([], { type: 'connected', endpointId: 'x' })).toEqual([]);
  });
});
