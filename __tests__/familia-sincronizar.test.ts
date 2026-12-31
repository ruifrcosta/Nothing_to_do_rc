/// <reference types="jest" />
/**
 * Família de ponta a ponta com um servidor simulado: dois telefones (a mãe, organizadora, e o filho) com estado
 * próprio, convite, pedido de partilha, aceitação no telefone do filho, posição cifrada, pausa com aviso, recusa do
 * servidor sem consentimento e saída. Confere também que o servidor só guarda envelopes cifrados.
 */
type Membro = { family_id: string; user_id: string; role: string; status: string; joined_at: number; public_key: string | null };
type Item = { id: number; family_id: string; sender_id: string; kind: string; ct: string; created_at: number };

const db = {
  familias: [] as { id: string; retencao: number }[],
  membros: [] as Membro[],
  convites: [] as { family_id: string; hash: string; role: string; ate: number }[],
  consent: [] as { family_id: string; user_id: string; feature: string; state: string; paused_until: number | null; updated_at: number }[],
  itens: [] as Item[],
  nomes: { mae: 'Ana', filho: 'Tomás' } as Record<string, string>,
};
let seq = 0;
let relogio = Date.now();
const activo = (fid: string, uid: string) => db.membros.find((m) => m.family_id === fid && m.user_id === uid && m.status === 'activo');

function servidor(uid: string) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const real = jest.requireActual('@nothing/services/familia/servidor');
  const { FamiliaErro } = real;
  const TEXTO: Record<string, string> = { no_consent: 'Esta partilha não está aceite neste telefone.', not_allowed: 'O seu papel na família não permite isto.', not_member: 'Já não pertence a esta família.', invite_invalid: 'Este convite já foi usado, expirou ou não é desta família.' };
  const proibido = (m: string) => { throw new FamiliaErro(TEXTO[m] ?? m, 'entrada', m); };
  const consentOk = (fid: string, f: string) => db.consent.some((c) => c.family_id === fid && c.user_id === uid && c.feature === f && (c.state === 'aceite' || (c.state === 'pausado' && c.paused_until !== null && c.paused_until <= relogio)));
  return {
    ...real,
    minhasFamilias: async () => db.membros.filter((m) => m.user_id === uid && m.status === 'activo').map((m) => ({ id: m.family_id, papel: m.role, entrouEm: m.joined_at, retencao: db.familias.find((f) => f.id === m.family_id)!.retencao })),
    membros: async (fid: string) => db.membros.filter((m) => m.family_id === fid).map((m) => ({ userId: m.user_id, nome: db.nomes[m.user_id], papel: m.role, activo: m.status === 'activo', entrouEm: m.joined_at, chave: m.public_key })),
    consentimentos: async (fid: string) => {
      const por: Record<string, any[]> = {};
      for (const c of db.consent.filter((x) => x.family_id === fid)) (por[c.user_id] ??= []).push({ funcao: c.feature, estado: c.state, em: c.updated_at, ate: c.paused_until });
      return por;
    },
    criarFamilia: async () => {
      const id = `6f1c2a54-1b2c-4d5e-8f90-${String(++seq).padStart(12, '0')}`;
      db.familias.push({ id, retencao: 7 });
      db.membros.push({ family_id: id, user_id: uid, role: 'organizador', status: 'activo', joined_at: relogio, public_key: null });
      return id;
    },
    guardarConvite: async (fid: string, hash: string, papel: string) => { if (activo(fid, uid)?.role !== 'organizador') proibido('not_allowed'); db.convites.push({ family_id: fid, hash, role: papel, ate: relogio + 3600_000 }); return ''; },
    entrar: async (fid: string, segredo: string) => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { sha512Hex } = require('@nothing/services/familia/cripto');
      const i = db.convites.findIndex((c) => c.family_id === fid && c.hash === sha512Hex(segredo) && c.ate > relogio);
      if (i < 0) proibido('invite_invalid');
      const [c] = db.convites.splice(i, 1);
      db.membros.push({ family_id: fid, user_id: uid, role: c.role, status: 'activo', joined_at: relogio, public_key: null });
      return c.role;
    },
    publicarChave: async (k: string) => { for (const m of db.membros) if (m.user_id === uid && m.status === 'activo') m.public_key = k; },
    definirConsentimento: async (fid: string, feature: string, state: string, ate: number | null) => {
      if (!activo(fid, uid)) proibido('not_member');
      const c = db.consent.find((x) => x.family_id === fid && x.user_id === uid && x.feature === feature);
      if (c) Object.assign(c, { state, paused_until: ate, updated_at: relogio }); else db.consent.push({ family_id: fid, user_id: uid, feature, state, paused_until: ate, updated_at: relogio });
    },
    enviarItem: async (fid: string, kind: string, ct: string) => {
      const m = activo(fid, uid);
      if (!m) proibido('not_member');
      const precisa: Record<string, string> = { loc: 'localizacao', bat: 'bateria', uso: 'uso', alerta: 'lugares' };
      if (precisa[kind] && !consentOk(fid, precisa[kind])) proibido('no_consent');
      if (['politica', 'proposta', 'familia', 'pedir_loc'].includes(kind) && m!.role === 'crianca') proibido('not_allowed');
      db.itens.push({ id: ++seq, family_id: fid, sender_id: uid, kind, ct, created_at: relogio });
    },
    itens: async (fid: string, depois: number) => {
      const m = activo(fid, uid);
      if (!m) return [];
      return db.itens.filter((i) => i.family_id === fid && i.id > depois && i.created_at >= m.joined_at).map((i) => ({ ...i, created_at: new Date(i.created_at).toISOString() }));
    },
    sair: async (fid: string) => {
      for (const c of db.consent) if (c.family_id === fid && c.user_id === uid) c.state = 'terminado';
      const m = activo(fid, uid); if (m) m.status = 'saiu';
      db.itens = db.itens.filter((i) => !(i.family_id === fid && i.sender_id === uid));
    },
    lerPerfil: async (id: string) => ({ id, display_name: db.nomes[id] }),
    garantirPerfil: async (nome: string) => ({ id: uid, display_name: nome }),
  };
}

type Cliente = { f: typeof import('@nothing/services/familia/familia'); avisos: jest.Mock; pendentes: any[]; regras: jest.Mock };

function cliente(uid: string): Cliente {
  const store = new Map<string, string>();
  const avisos = jest.fn(async () => {});
  const regras = jest.fn(() => true);
  const pendentes: any[] = [];
  let f: any;
  jest.isolateModules(() => {
    jest.doMock('@nothing/core/storage', () => ({
      load: async (k: string, fb: unknown) => (store.has(k) ? JSON.parse(store.get(k)!) : fb),
      save: async (k: string, v: unknown) => { store.set(k, JSON.stringify(v)); },
    }));
    jest.doMock('@nothing/services/neon', () => ({
      ChatError: class extends Error {}, currentUser: () => ({ id: uid, email: `${uid}@exemplo.ao`, name: db.nomes[uid] }), refreshSession: async () => ({ id: uid, email: `${uid}@exemplo.ao`, name: db.nomes[uid] }), accessToken: async () => 't',
    }));
    jest.doMock('@nothing/services/familia/servidor', () => servidor(uid));
    jest.doMock('@nothing/services/familia/avisos', () => ({ avisar: avisos, pedirAvisos: async () => true }));
    jest.doMock('@nothing/services/familia/nativo', () => ({
      lerPendentes: () => pendentes.splice(0), aoPendente: () => () => {}, iniciarServico: jest.fn(() => true), pararServico: jest.fn(() => true),
      aplicarRegras: regras, posicaoAgora: async () => ({ lat: -8.81, lon: 13.23, precisao: 10, t: relogio }), eventosUso: async () => [], infoApps: () => [],
    }));
    f = require('@nothing/services/familia/familia');
  });
  return { f, avisos, pendentes, regras };
}

describe('Família: sincronização entre dois telefones', () => {
  beforeAll(() => { jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'Date'] }); });
  afterAll(() => { jest.clearAllTimers(); jest.useRealTimers(); });

  const mae = cliente('mae');
  const filho = cliente('filho');
  let fid = '';

  test('a mãe cria a família e convida; o filho entra com o código e fixa a chave da mãe', async () => {
    await mae.f.arrancar();
    await mae.f.aposEntrar();
    fid = await mae.f.criarFamilia('Costa');
    const { convite, ligacao } = await mae.f.convidar(fid, 'crianca');
    expect(ligacao).toContain('nothingapp://m/family/join');
    await filho.f.arrancar();
    await filho.f.aposEntrar();
    await filho.f.aceitarConvite(convite);
    expect(filho.f.lerEstado().dados[fid].nome).toBe('Costa');
    await mae.f.sincronizar();
    await filho.f.sincronizar();
    expect(mae.f.lerEstado().familias[0].membros.map((m) => m.userId).sort()).toEqual(['filho', 'mae']);
    expect(filho.f.lerEstado().dados[fid].nome).toBe('Costa');
    // Os dois vêem o mesmo código de verificação.
    expect(mae.f.codigoCom('filho')).toBe(filho.f.codigoCom('mae'));
    expect(mae.f.codigoCom('filho')).toMatch(/^\d{6}$/);
  });

  test('sem consentimento, o servidor recusa a posição; nada é partilhado ao entrar', async () => {
    expect(filho.f.meusConsentimentos(fid).every((c) => c.estado === 'nao_pedido')).toBe(true);
    await expect(filho.f.enviar(fid, { k: 'loc', lat: 1, lon: 2, prec: 5, t: relogio })).rejects.toThrow(/não está aceite/);
  });

  test('a mãe pede a localização; o filho vê o pedido e aceita no telefone dele', async () => {
    await mae.f.pedirPartilha(fid, 'filho', ['localizacao']);
    await filho.f.sincronizar();
    expect(filho.f.meusConsentimentos(fid).find((c) => c.funcao === 'localizacao')).toMatchObject({ estado: 'pedido', pedidoPor: 'mae' });
    expect(filho.avisos).toHaveBeenCalledWith('Família', expect.stringContaining('pediu-lhe para partilhar'), expect.anything());
    await filho.f.mudarConsentimento(fid, 'localizacao', { tipo: 'aceitar' });
    expect(db.consent.find((c) => c.user_id === 'filho' && c.feature === 'localizacao')?.state).toBe('aceite');
  });

  test('a posição vai cifrada; a mãe recebe-a e o servidor não a vê', async () => {
    relogio += 60_000;
    filho.pendentes.push({ tipo: 'loc', lat: -8.8147, lon: 13.2302, prec: 12, t: relogio });
    await filho.f.processarPendentes();
    const it = db.itens.filter((i) => i.kind === 'loc').pop()!;
    expect(it.ct.startsWith('fam1:')).toBe(true);
    expect(it.ct).not.toContain('8.8147');
    await mae.f.sincronizar();
    expect(mae.f.lerEstado().dados[fid].ultimas.filho).toMatchObject({ lat: -8.8147, lon: 13.2302 });
    expect(mae.avisos).toHaveBeenCalledWith('Família', 'Tomás aceitou partilhar: localização.', expect.anything());
  });

  test('quando o filho pausa, a mãe é avisada e o servidor deixa de aceitar posições', async () => {
    await filho.f.mudarConsentimento(fid, 'localizacao', { tipo: 'pausar', ate: relogio + 3600_000 });
    await mae.f.sincronizar();
    expect(mae.avisos).toHaveBeenCalledWith('Família', 'Tomás pôs em pausa: localização.', expect.anything());
    await expect(filho.f.enviar(fid, { k: 'loc', lat: 1, lon: 2, prec: 5, t: relogio })).rejects.toThrow();
  });

  test('as regras definidas pela mãe só valem com a função aceite pelo filho', async () => {
    const { politicaVazia } = jest.requireActual('@nothing/services/familia/tempo');
    await mae.f.guardarPolitica(fid, { ...politicaVazia('filho'), total: 60 });
    await filho.f.sincronizar();
    expect(filho.regras).toHaveBeenLastCalledWith(null);
    await mae.f.pedirPartilha(fid, 'filho', ['limites']);
    await filho.f.sincronizar();
    await filho.f.mudarConsentimento(fid, 'limites', { tipo: 'aceitar' });
    expect(filho.regras).toHaveBeenLastCalledWith(expect.objectContaining({ total: 60, crianca: 'filho' }));
  });

  test('a mãe deixa de pedir: o telefone do filho deixa de aplicar as regras', async () => {
    await mae.f.pedirPartilha(fid, 'filho', [], ['limites']);
    await filho.f.sincronizar();
    await filho.f.sincronizar();
    expect(db.consent.find((c) => c.user_id === 'filho' && c.feature === 'limites')?.state).toBe('nao_pedido');
    expect(filho.regras).toHaveBeenLastCalledWith(null);
  });

  test('o filho sai: a mãe é avisada e a cópia local dele é apagada', async () => {
    await filho.f.sairDaFamilia(fid);
    expect(db.itens.some((i) => i.sender_id === 'filho')).toBe(false);
    await mae.f.sincronizar();
    expect(mae.avisos).toHaveBeenCalledWith('Família', 'Tomás saiu da família.', expect.anything());
    expect(mae.f.lerEstado().dados[fid].ultimas.filho).toBeUndefined();
    expect(filho.f.lerEstado().familias).toEqual([]);
  });
});
