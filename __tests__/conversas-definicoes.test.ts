/// <reference types="jest" />
import crypto from 'crypto';
import { utf8Encode } from '@nothing/app-chat/crypto';
import {
  DEFAULT_SETTINGS, cleanChatPrefs, cleanSettings, effectivePrefs, filterList, formatBytes, isMuted, notificationFor, openBackup, passphraseProblem,
  pbkdf2Sha512, sealBackup, shouldAutoDownload, vaultStillOpen, VAULT_TIMEOUT_MS,
} from '@nothing/app-chat/definicoes';

describe('Definições', () => {
  test('limpeza com valores por omissão', () => {
    expect(cleanSettings(null)).toEqual(DEFAULT_SETTINGS);
    const s = cleanSettings({ privacidade: { leitura: false }, armazenamento: { foto: 'sempre', video: 'x' }, notificacoes: { segundoPlano: true } });
    expect(s.privacidade.leitura).toBe(false);
    expect(s.armazenamento.foto).toBe('sempre');
    expect(s.armazenamento.video).toBe('nunca');
    expect(s.notificacoes.segundoPlano).toBe(true);
    expect(cleanChatPrefs({ a: { cofre: true, silenciadaAte: 'x' }, b: 3 })).toEqual({ a: expect.objectContaining({ cofre: true, silenciadaAte: null }) });
  });
  test('conversas do Cofre têm sempre ecrã protegido e teclado incógnito', () => {
    const p = effectivePrefs({ ...cleanChatPrefs({ a: { cofre: true } }).a });
    expect(p).toMatchObject({ ecraProtegido: true, tecladoIncognito: true });
    expect(isMuted({ ...p, silenciadaAte: 10 }, 5)).toBe(true);
    expect(isMuted({ ...p, silenciadaAte: 10 }, 15)).toBe(false);
  });
  test('filtros da lista: Cofre escondido até abrir; fixadas primeiro', () => {
    const rows = [
      { conversation_id: 'a', is_group: false, unread: 0, last_at: '2026-12-01' },
      { conversation_id: 'b', is_group: true, unread: 2, last_at: '2026-12-03' },
      { conversation_id: 'c', is_group: false, unread: 1, last_at: '2026-12-02' },
      { conversation_id: 'd', is_group: false, unread: 0, last_at: '2026-12-04', blocked: true },
    ];
    const prefs = cleanChatPrefs({ c: { cofre: true }, a: { fixada: true } });
    expect(filterList(rows, 'todas', prefs, false).map((r) => r.conversation_id)).toEqual(['a', 'b']);
    expect(filterList(rows, 'porLer', prefs, false).map((r) => r.conversation_id)).toEqual(['b']);
    expect(filterList(rows, 'grupos', prefs, false).map((r) => r.conversation_id)).toEqual(['b']);
    expect(filterList(rows, 'cofre', prefs, false)).toEqual([]);
    expect(filterList(rows, 'cofre', prefs, true).map((r) => r.conversation_id)).toEqual(['c']);
    expect(vaultStillOpen(0, VAULT_TIMEOUT_MS - 1)).toBe(true);
    expect(vaultStillOpen(0, VAULT_TIMEOUT_MS)).toBe(false);
    expect(vaultStillOpen(null)).toBe(false);
  });
  test('notificações nunca mostram texto; nome só se a pessoa quiser, fora do Cofre e desbloqueado', () => {
    const s = { ...DEFAULT_SETTINGS, notificacoes: { ...DEFAULT_SETTINGS.notificacoes, mostrarNome: true } };
    expect(notificationFor({ settings: s, title: 'Ana', count: 1, vault: false, muted: false, locked: false })).toEqual({ title: 'Ana', body: 'Nova mensagem' });
    expect(notificationFor({ settings: s, title: 'Ana', count: 3, vault: false, muted: false, locked: true })).toEqual({ title: 'Conversas', body: '3 mensagens novas' });
    expect(notificationFor({ settings: s, title: 'Ana', count: 1, vault: true, muted: false, locked: false })?.title).toBe('Conversas');
    expect(notificationFor({ settings: s, title: 'Ana', count: 1, vault: false, muted: true, locked: false })).toBeNull();
  });
  test('transferência automática e tamanhos', () => {
    expect(shouldAutoDownload(DEFAULT_SETTINGS, 'foto', false)).toBe(false);
    expect(shouldAutoDownload(DEFAULT_SETTINGS, 'foto', true)).toBe(true);
    expect(shouldAutoDownload(DEFAULT_SETTINGS, 'voz', false)).toBe(true);
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536 * 1024)).toBe('1,5 MB');
  });
});

describe('Cópia de segurança', () => {
  test('PBKDF2-HMAC-SHA-512 igual ao do Node', () => {
    const ref = crypto.pbkdf2Sync('palavra-passe longa', 'sal-salgado', 50, 64, 'sha512').toString('hex');
    expect(Buffer.from(pbkdf2Sha512(utf8Encode('palavra-passe longa'), utf8Encode('sal-salgado'), 50, 64)).toString('hex')).toBe(ref);
    const ref2 = crypto.pbkdf2Sync('p', 's', 3, 100, 'sha512').toString('hex');
    expect(Buffer.from(pbkdf2Sha512(utf8Encode('p'), utf8Encode('s'), 3, 100)).toString('hex')).toBe(ref2);
  });
  test('ida e volta; frase errada e ficheiro alterado falham', () => {
    const data = { conversas: [{ id: 'c', mensagens: ['olá'] }] };
    const f = sealBackup(data, 'cavalo bateria agrafo correcto', 10);
    expect(openBackup(f, 'cavalo bateria agrafo correcto')).toMatchObject({ ok: true, data });
    expect(openBackup(f, 'outra frase qualquer')).toEqual({ ok: false, reason: 'frase' });
    const o = JSON.parse(f); o.c = o.c.replace(/^./, o.c[0] === 'A' ? 'B' : 'A');
    expect(openBackup(JSON.stringify(o), 'cavalo bateria agrafo correcto').ok).toBe(false);
    expect(openBackup('{}', 'x')).toEqual({ ok: false, reason: 'formato' });
    expect(passphraseProblem('curta')).toBeTruthy();
    expect(passphraseProblem('aaaaaaaaaaaaaaa')).toBeTruthy();
    expect(passphraseProblem('uma frase longa e boa')).toBeNull();
  });
});
