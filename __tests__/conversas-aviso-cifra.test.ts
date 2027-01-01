/// <reference types="jest" />
// Conversas: enquanto o servidor não tiver a migração 006, a app diz que o texto segue sem cifra ponta a ponta
// (auditoria H1) e os textos das lojas não prometem o que ainda não é verdade.
import fs from 'fs';
import path from 'path';

const mockCaps = { e2e: false };
jest.mock('@nothing/app-chat/backend', () => ({ serverCaps: jest.fn(async () => mockCaps) }));
const mockId = { userId: 'ana', keys: { publicKey: new Uint8Array(32), secretKey: new Uint8Array(32) }, publicKey: 'k', protectedAtRest: true };
jest.mock('@nothing/app-chat/keys', () => ({
  ensureIdentity: jest.fn(async () => mockId), initRandom: jest.fn(() => true), loadIdentity: jest.fn(async () => null), syncIdentity: jest.fn(async () => {}),
}));

import { AVISO_SEM_CIFRA, avisoSemCifra, prepareE2E, resetE2E } from '@nothing/app-chat/e2e';

const ROOT = path.join(__dirname, '..');
const ler = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8');

describe('Conversas: aviso de mensagens sem cifra', () => {
  test('o aviso existe só no estado off-server', () => {
    expect(AVISO_SEM_CIFRA()).toBe('As mensagens ainda não estão cifradas no servidor');
    expect(avisoSemCifra('off-server')).toBe(AVISO_SEM_CIFRA());
    for (const s of ['ready', 'unknown', 'no-random', 'error'] as const) expect(avisoSemCifra(s)).toBeNull();
  });

  test('sem a migração 006 no servidor o estado é off-server e o aviso aparece; com ela desaparece', async () => {
    resetE2E();
    mockCaps.e2e = false;
    const off = await prepareE2E('ana', true);
    expect(off.status).toBe('off-server');
    expect(avisoSemCifra(off.status)).toBe(AVISO_SEM_CIFRA());
    mockCaps.e2e = true;
    resetE2E();
    const on = await prepareE2E('ana', true);
    expect(on.status).toBe('ready');
    expect(avisoSemCifra(on.status)).toBeNull();
  });

  test('a lista, a conversa e a introdução mostram o aviso', () => {
    for (const f of ['apps/chat/lista.tsx', 'apps/chat/conversa.tsx', 'apps/chat/definicoesUi.tsx']) expect(ler(f)).toMatch(/<CifraNote texto=\{avisoSemCifra\(e2e\.status\)\}/);
  });

  test('os textos das lojas e o package.json não dizem que as mensagens já são cifradas', () => {
    const t = JSON.parse(ler('fastlane/textos/chat.json'));
    const pj = JSON.parse(ler('apps/chat/package.json'));
    const todos = [t['pt-PT'].curta, t['pt-PT'].completa, t['en-US'].curta, t['en-US'].completa, pj.description];
    for (const x of todos) expect(x).not.toMatch(/^(Mensagens cifradas|End-to-end encrypted messages)|trocam mensagens cifradas ponta a ponta|sends end-to-end encrypted messages|Conversas cifradas/);
    expect(t['pt-PT'].completa).toMatch(/ainda não foi actualizado/);
    expect(t['en-US'].completa).toMatch(/has not yet been updated/);
    expect(ler('fastlane/apps/chat/metadata/android/pt-PT/short_description.txt').trim()).toBe(t['pt-PT'].curta);
  });
});
