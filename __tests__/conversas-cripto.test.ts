/// <reference types="jest" />
import nacl from 'tweetnacl';
import {
  ENVELOPE_PREFIX, acceptKey, checkKey, cleanPins, envelopeSenderKey, fingerprintDigits, formatSafetyNumber, fromBase64, generateKeyPair,
  hasSecureRandom, isEnvelope, notificationText, openDirect, openMessage, parseKeyPair, planSend, safetyNumber, sameSafetyNumber, sealDirect,
  sealMessage, serializeKeyPair, setVerified, toBase64, utf8Decode, utf8Encode, validPublicKey, type KeyPair,
} from '@nothing/app-chat/crypto';

const pub = (k: KeyPair) => toBase64(k.publicKey);

describe('Conversas: Base64 e UTF-8', () => {
  test('Base64 igual ao do Node, ida e volta', () => {
    for (let n = 0; n < 70; n++) {
      const b = nacl.randomBytes(n);
      const s = toBase64(b);
      expect(s).toBe(Buffer.from(b).toString('base64'));
      expect(Array.from(fromBase64(s)!)).toEqual(Array.from(b));
    }
  });
  test('Base64 inválido devolve null', () => {
    expect(fromBase64('abc')).toBeNull();
    expect(fromBase64('ab=c')).toBeNull();
    expect(fromBase64('a$cd')).toBeNull();
    expect(fromBase64(12)).toBeNull();
  });
  test('UTF-8 com acentos, emojis e sequências inválidas', () => {
    const s = 'Olá, acção óptima 😀 Luanda';
    expect(Buffer.from(utf8Encode(s)).toString('utf8')).toBe(s);
    expect(utf8Decode(utf8Encode(s))).toBe(s);
    expect(utf8Decode(Uint8Array.from([0xc3]))).toBeNull();
    expect(utf8Decode(Uint8Array.from([0xff, 0x41]))).toBeNull();
    expect(utf8Decode(Uint8Array.from([0xed, 0xa0, 0x80]))).toBeNull();
  });
});

describe('Conversas: chaves', () => {
  test('o Node tem gerador seguro e as chaves são válidas', () => {
    expect(hasSecureRandom()).toBe(true);
    const k = generateKeyPair();
    expect(validPublicKey(pub(k))).toBe(true);
    expect(validPublicKey('curta')).toBe(false);
  });
  test('guardar e ler o par confere a chave pública com a privada', () => {
    const k = generateKeyPair();
    const stored = serializeKeyPair(k);
    const back = parseKeyPair(stored)!;
    expect(toBase64(back.secretKey)).toBe(stored.sk);
    const other = generateKeyPair();
    expect(parseKeyPair({ sk: stored.sk, pk: pub(other) })).toBeNull();
    expect(parseKeyPair({ sk: 'x', pk: 'y' })).toBeNull();
    expect(parseKeyPair(null)).toBeNull();
  });
});

describe('Conversas: envelope ponta a ponta', () => {
  const ana = generateKeyPair();
  const beto = generateKeyPair();
  const caio = generateKeyPair();
  const conv = '11111111-2222-3333-4444-555555555555';
  const seal = (text: string, extra: { userId: string; publicKey: string }[] = [{ userId: 'beto', publicKey: pub(beto) }]) =>
    sealMessage({ text, conversationId: conv, senderId: 'ana', sender: ana, recipients: extra, sentAt: 1000 });

  test('ida e volta para o destinatário e para o próprio remetente', () => {
    const env = seal('Olá Beto, acção às 18h 😀');
    expect(isEnvelope(env)).toBe(true);
    expect(env.startsWith(ENVELOPE_PREFIX)).toBe(true);
    expect(env).not.toContain('Beto, acção');
    const r = openMessage(env, { myUserId: 'beto', me: beto, conversationId: conv, senderId: 'ana' });
    expect(r).toMatchObject({ ok: true, text: 'Olá Beto, acção às 18h 😀', senderKey: pub(ana), sentAt: 1000 });
    const own = openMessage(env, { myUserId: 'ana', me: ana, conversationId: conv, senderId: 'ana' });
    expect(own.ok && own.text).toBe('Olá Beto, acção às 18h 😀');
    expect(envelopeSenderKey(env)).toBe(pub(ana));
  });

  test('grupo: cada membro abre com a sua chave; quem não está não abre', () => {
    const env = seal('Treino amanhã', [{ userId: 'beto', publicKey: pub(beto) }, { userId: 'caio', publicKey: pub(caio) }]);
    expect(openMessage(env, { myUserId: 'caio', me: caio, conversationId: conv, senderId: 'ana' }).ok).toBe(true);
    const dani = generateKeyPair();
    expect(openMessage(env, { myUserId: 'dani', me: dani, conversationId: conv, senderId: 'ana' })).toMatchObject({ ok: false, reason: 'not-for-me' });
  });

  test('nonce e chave novos em cada mensagem: o mesmo texto cifra de forma diferente', () => {
    const a = JSON.parse(seal('igual').slice(ENVELOPE_PREFIX.length));
    const b = JSON.parse(seal('igual').slice(ENVELOPE_PREFIX.length));
    expect(a.n).not.toBe(b.n);
    expect(a.c).not.toBe(b.c);
    expect(a.k.beto).not.toBe(b.k.beto);
  });

  test('o tamanho é preenchido em blocos de 64 bytes', () => {
    const len = (t: string) => fromBase64(JSON.parse(seal(t).slice(ENVELOPE_PREFIX.length)).c)!.length - 16;
    expect(len('a') % 64).toBe(0);
    expect(len('ab')).toBe(len('a'));
  });

  test('detecta alterações no conteúdo, na caixa da chave e na chave do remetente', () => {
    const env = JSON.parse(seal('segredo').slice(ENVELOPE_PREFIX.length));
    const ctx = { myUserId: 'beto', me: beto, conversationId: conv, senderId: 'ana' };
    const flip = (b64: string) => { const b = fromBase64(b64)!; b[b.length - 1] ^= 1; return toBase64(b); };
    expect(openMessage(ENVELOPE_PREFIX + JSON.stringify({ ...env, c: flip(env.c) }), ctx)).toMatchObject({ ok: false, reason: 'tampered' });
    const [n, box] = env.k.beto.split('.');
    expect(openMessage(ENVELOPE_PREFIX + JSON.stringify({ ...env, k: { beto: `${n}.${flip(box)}` } }), ctx)).toMatchObject({ ok: false, reason: 'tampered' });
    // O servidor troca a chave do remetente pela sua: a caixa deixa de abrir.
    const mallory = generateKeyPair();
    expect(openMessage(ENVELOPE_PREFIX + JSON.stringify({ ...env, s: pub(mallory) }), ctx)).toMatchObject({ ok: false, reason: 'tampered' });
  });

  test('recusa a mensagem noutra conversa ou atribuída a outro remetente', () => {
    const env = seal('só aqui');
    expect(openMessage(env, { myUserId: 'beto', me: beto, conversationId: 'outra', senderId: 'ana' })).toMatchObject({ ok: false, reason: 'mismatch' });
    expect(openMessage(env, { myUserId: 'beto', me: beto, conversationId: conv, senderId: 'caio' })).toMatchObject({ ok: false, reason: 'mismatch' });
  });

  test('formatos inválidos não lançam excepções', () => {
    const ctx = { myUserId: 'beto', me: beto, conversationId: conv, senderId: 'ana' };
    for (const raw of [null, '', 'texto', `${ENVELOPE_PREFIX}{`, `${ENVELOPE_PREFIX}{"v":2}`, `${ENVELOPE_PREFIX}{"v":1,"s":"x","n":"y","c":"z","k":{}}`]) {
      expect(openMessage(raw, ctx)).toMatchObject({ ok: false, reason: 'format' });
    }
  });

  test('cache de chaves partilhadas dá o mesmo resultado', () => {
    const shared = new Map<string, Uint8Array>();
    const ctx = { myUserId: 'beto', me: beto, conversationId: conv, senderId: 'ana', shared };
    expect(openMessage(seal('um'), ctx).ok).toBe(true);
    expect(shared.size).toBe(1);
    expect(openMessage(seal('dois'), ctx)).toMatchObject({ ok: true, text: 'dois' });
  });

  test('recusa chaves inválidas ao cifrar', () => {
    expect(() => seal('x', [{ userId: 'beto', publicKey: 'nada' }])).toThrow();
  });
});

describe('Conversas: caixa directa', () => {
  test('ida e volta e alteração detectada', () => {
    const a = generateKeyPair();
    const b = generateKeyPair();
    const box = sealDirect('perto 😀', pub(b), a);
    expect(openDirect(box, pub(a), b)).toBe('perto 😀');
    const c = fromBase64(box.c)!;
    c[0] ^= 1;
    expect(openDirect({ n: box.n, c: toBase64(c) }, pub(a), b)).toBeNull();
    expect(openDirect(box, pub(generateKeyPair()), b)).toBeNull();
  });
});

describe('Conversas: número de segurança', () => {
  const a = generateKeyPair();
  const b = generateKeyPair();
  test('30 algarismos por pessoa, 60 por par, igual nos dois lados', () => {
    const fa = fingerprintDigits('ana', pub(a));
    expect(fa).toMatch(/^\d{30}$/);
    expect(fingerprintDigits('ana', pub(a))).toBe(fa);
    const n1 = safetyNumber({ userId: 'ana', publicKey: pub(a) }, { userId: 'beto', publicKey: pub(b) });
    const n2 = safetyNumber({ userId: 'beto', publicKey: pub(b) }, { userId: 'ana', publicKey: pub(a) });
    expect(n1).toMatch(/^\d{60}$/);
    expect(n1).toBe(n2);
  });
  test('muda quando a chave muda', () => {
    const c = generateKeyPair();
    expect(safetyNumber({ userId: 'ana', publicKey: pub(a) }, { userId: 'beto', publicKey: pub(c) }))
      .not.toBe(safetyNumber({ userId: 'ana', publicKey: pub(a) }, { userId: 'beto', publicKey: pub(b) }));
  });
  test('formato em grupos e comparação sem espaços', () => {
    const n = '0'.repeat(55) + '12345';
    const lines = formatSafetyNumber(n);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toBe('00000 00000 00000 12345');
    expect(sameSafetyNumber(lines.join('\n'), n)).toBe(true);
    expect(sameSafetyNumber(n.replace(/5$/, '4'), n)).toBe(false);
  });
});

describe('Conversas: chaves conhecidas e mudança de chave', () => {
  const k1 = pub(generateKeyPair());
  const k2 = pub(generateKeyPair());
  test('primeiro uso, igual, verificada, mudada e antiga', () => {
    expect(checkKey(undefined, k1)).toBe('new');
    const p1 = acceptKey(undefined, k1);
    expect(checkKey(p1, k1)).toBe('same');
    const v = setVerified(p1, k1, true);
    expect(checkKey(v, k1)).toBe('verified');
    expect(checkKey(v, k2)).toBe('changed');
    const p2 = acceptKey(v, k2, 5);
    expect(p2).toMatchObject({ key: k2, verified: false, known: [k1], changedAt: 5 });
    expect(checkKey(p2, k1)).toBe('old');
  });
  test('limpa o que vem do armazenamento', () => {
    expect(cleanPins({ a: { key: k1, verified: true, known: ['x', k2] }, b: { key: 'má' }, c: null })).toEqual({ a: { key: k1, verified: true, known: [k2] } });
    expect(cleanPins('lixo')).toEqual({});
  });
  test('decisão antes de enviar', () => {
    const pins = { beto: acceptKey(undefined, k1) };
    expect(planSend(['beto'], { beto: k1 }, pins)).toEqual({ kind: 'e2e', recipients: [{ userId: 'beto', publicKey: k1 }] });
    expect(planSend(['beto', 'caio'], { beto: k1 }, pins)).toEqual({ kind: 'needs-plain', missing: ['caio'] });
    expect(planSend(['beto'], { beto: k2 }, pins)).toEqual({ kind: 'key-changed', changed: ['beto'] });
    expect(planSend(['caio'], { caio: k2 }, pins).kind).toBe('e2e');
  });
  test('notificações nunca levam o conteúdo', () => {
    expect(notificationText(1)).toEqual({ title: 'Conversas', body: 'Nova mensagem' });
    expect(notificationText(3).body).toBe('3 mensagens novas');
  });
});
