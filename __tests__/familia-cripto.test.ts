/// <reference types="jest" />
import crypto from 'crypto';
import nacl from 'tweetnacl';
import * as chatKdf from '@nothing/app-chat/kdf';
import * as chatCrypto from '@nothing/app-chat/crypto';
import {
  MAX_SALTO, REENVIAR_CADA, abrirLocal, cifrar, decifrar, fromBase64, fromBase64Url, hkdf, hmacSha512, novaCadeia, precisaRodar, selarLocal, toBase64,
  toBase64Url, utf8Decode, utf8Encode, type CadeiaAlheia, type CadeiaPropria, type ParChaves,
} from '@nothing/services/familia/cripto';

const FID = 'fam-1';
type P = { id: string; k: ParChaves; pk: string };
const mk = (id: string): P => { const k = nacl.box.keyPair(); return { id, k, pk: toBase64(k.publicKey) }; };

function grupo() {
  const mae = mk('mae'); const filho = mk('filho'); const pai = mk('pai');
  let cadeia: CadeiaPropria = novaCadeia(1000);
  const recebidas: Record<string, CadeiaAlheia | null> = { filho: null, pai: null, mae: null };
  const enviar = (texto: string, tipo = 'loc', para: P[] = [filho, pai], de = mae) => {
    const r = cifrar({ cadeia, texto, familia: FID, de: de.id, tipo, eu: de.k, destinatarios: para.map((m) => ({ userId: m.id, publicKey: m.pk })) });
    cadeia = r.cadeia;
    return r.envelope;
  };
  const receber = (quem: P, env: string, tipo = 'loc', de = mae) => {
    const r = decifrar({ raw: env, cadeia: recebidas[quem.id], eu: quem.k, euId: quem.id, familia: FID, de: de.id, tipo, chaveEsperada: de.pk });
    if (r.ok) recebidas[quem.id] = r.cadeia;
    return r;
  };
  return { mae, filho, pai, enviar, receber, recebidas, get cadeia() { return cadeia; }, set cadeia(v) { cadeia = v; } };
}

describe('Família: primitivas iguais às das Conversas e às do Node', () => {
  test('HMAC-SHA-512 e HKDF-SHA-512', () => {
    const key = crypto.randomBytes(40); const data = crypto.randomBytes(100);
    expect(Buffer.from(hmacSha512(key, data)).toString('hex')).toBe(crypto.createHmac('sha512', key).update(data).digest('hex'));
    const long = crypto.randomBytes(200);
    expect(Buffer.from(hmacSha512(long, data)).toString('hex')).toBe(crypto.createHmac('sha512', long).update(data).digest('hex'));
    const ikm = crypto.randomBytes(32); const salt = crypto.randomBytes(16);
    const node = Buffer.from(crypto.hkdfSync('sha512', ikm, salt, Buffer.from('info'), 100)).toString('hex');
    expect(Buffer.from(hkdf(ikm, salt, 'info', 100)).toString('hex')).toBe(node);
    expect(Buffer.from(hkdf(ikm, null, 'x', 56)).toString('hex')).toBe(Buffer.from(chatKdf.hkdf(ikm, null, 'x', 56)).toString('hex'));
  });

  test('Base64, Base64 para ligações e UTF-8', () => {
    for (let n = 0; n < 40; n++) {
      const b = crypto.randomBytes(n);
      expect(toBase64(b)).toBe(b.toString('base64'));
      expect(toBase64(b)).toBe(chatCrypto.toBase64(b));
      expect(Buffer.from(fromBase64(b.toString('base64'))!).equals(b)).toBe(true);
      expect(toBase64Url(b)).toBe(b.toString('base64url'));
      expect(Buffer.from(fromBase64Url(b.toString('base64url'))!).equals(b)).toBe(true);
    }
    expect(fromBase64('a=bc')).toBeNull();
    expect(fromBase64Url('a+b')).toBeNull();
    const s = 'Família 🙂 acção';
    expect(Buffer.from(utf8Encode(s)).toString('utf8')).toBe(s);
    expect(utf8Decode(utf8Encode(s))).toBe(s);
    expect(utf8Decode(Uint8Array.of(0xc0, 0x80))).toBeNull();
  });
});

describe('Família: chaves de remetente', () => {
  test('a cadeia vai na primeira vez para cada membro; todos lêem; o servidor não muda o tipo', () => {
    const g = grupo();
    const e1 = g.enviar('{"k":"loc"}');
    expect(JSON.parse(e1.slice(5)).d).toHaveProperty('filho');
    expect(g.receber(g.filho, e1)).toMatchObject({ ok: true, texto: '{"k":"loc"}' });
    expect(g.receber(g.pai, e1)).toMatchObject({ ok: true });
    const e2 = g.enviar('dois');
    expect(JSON.parse(e2.slice(5)).d).toBeUndefined();
    expect(g.receber(g.filho, e2, 'sos')).toMatchObject({ ok: false, motivo: 'assinatura' });
    expect(g.receber(g.filho, e2)).toMatchObject({ ok: true, texto: 'dois' });
  });

  test('fora de ordem, repetição e salto máximo', () => {
    const g = grupo();
    const a = g.enviar('a'); const b = g.enviar('b'); const c = g.enviar('c');
    expect(g.receber(g.filho, a).ok).toBe(true);
    expect(g.receber(g.filho, c)).toMatchObject({ ok: true, texto: 'c' });
    expect(g.receber(g.filho, b)).toMatchObject({ ok: true, texto: 'b' });
    expect(g.receber(g.filho, b)).toMatchObject({ ok: false, motivo: 'antiga' });
    g.cadeia = { ...g.cadeia, n: g.cadeia.n + MAX_SALTO + 5 };
    expect(g.receber(g.filho, g.enviar('longe'))).toMatchObject({ ok: false, motivo: 'longe' });
  });

  test('recusa outra chave, outra família e envelopes alterados', () => {
    const g = grupo();
    const e = g.enviar('x');
    const r1 = decifrar({ raw: e, cadeia: null, eu: g.filho.k, euId: 'filho', familia: FID, de: 'mae', tipo: 'loc', chaveEsperada: g.pai.pk });
    expect(r1).toMatchObject({ ok: false, motivo: 'chave' });
    const r2 = decifrar({ raw: e, cadeia: null, eu: g.filho.k, euId: 'filho', familia: 'outra', de: 'mae', tipo: 'loc', chaveEsperada: g.mae.pk });
    expect(r2).toMatchObject({ ok: false, motivo: 'sem-cadeia' });
    const o = JSON.parse(e.slice(5));
    const c = Buffer.from(o.c, 'base64'); c[3] ^= 1;
    o.c = c.toString('base64');
    expect(g.receber(g.filho, 'fam1:' + JSON.stringify(o))).toMatchObject({ ok: false, motivo: 'assinatura' });
    expect(g.receber(g.filho, 'lixo')).toMatchObject({ ok: false, motivo: 'formato' });
  });

  test('o tamanho cifrado não revela o comprimento exacto', () => {
    const g = grupo();
    const len = (t: string) => Buffer.from(JSON.parse(g.enviar(t).slice(5)).c, 'base64').length;
    expect(len('a')).toBe(len('a'.repeat(50)));
  });

  test('rotação quando alguém sai; quem saiu deixa de ler', () => {
    const g = grupo();
    g.receber(g.filho, g.enviar('1'));
    expect(precisaRodar(g.cadeia, ['filho', 'pai'], 2000)).toBe(false);
    expect(precisaRodar(g.cadeia, ['filho'], 2000)).toBe(true);
    expect(precisaRodar(null, [], 0)).toBe(true);
    g.cadeia = novaCadeia(3000);
    const e = g.enviar('depois', 'loc', [g.filho]);
    expect(g.receber(g.filho, e)).toMatchObject({ ok: true });
    expect(g.receber(g.pai, e)).toMatchObject({ ok: false, motivo: 'sem-cadeia' });
  });

  test('a cadeia volta a ir para todos de tempos a tempos', () => {
    const g = grupo();
    g.cadeia = { ...g.cadeia, n: REENVIAR_CADA, enviadaA: ['filho', 'pai'] };
    expect(Object.keys(JSON.parse(g.enviar('x').slice(5)).d ?? {})).toEqual(['filho', 'pai']);
  });

  test('cópia local cifrada', () => {
    const k = nacl.randomBytes(32);
    const s = selarLocal('{"a":1}', k);
    expect(s).not.toContain('"a"');
    expect(abrirLocal(s, k)).toBe('{"a":1}');
    expect(abrirLocal(s, nacl.randomBytes(32))).toBeNull();
    expect(abrirLocal('l0.x', k)).toBeNull();
  });
});
